import { Logger } from '@nestjs/common';

import {
  RetentionPolicy,
  type JetStreamManager,
  type StreamConfig,
  type StreamInfo,
  type StreamSource,
  type StreamState,
} from '@nats-io/jetstream';
import { nuid } from '@nats-io/nuid';
import { headers as natsHeaders, type MsgHdrs } from '@nats-io/transport-node';

import { JetstreamMigrationError, MigrationErrorReason } from '../../errors';
import { MigrationConsumerPause } from './migration-consumer-pause';
import { isNatsError, NatsErrorCode } from './nats-error-codes';
import { compareStreamConfig } from './stream-config-diff';
import { MigrationPhase, type MigrationTiming } from './stream-migration.types';

export const MIGRATION_BACKUP_SUFFIX = '__migration_backup';

export const MIGRATION_HEARTBEAT_KEY = 'nestjs-jetstream-migration-heartbeat';

export const MIGRATION_PHASE_KEY = 'nestjs-jetstream-migration-phase';

/** Durable consumers of the original the migration paused, as a JSON array of names. */
export const MIGRATION_PAUSED_CONSUMERS_KEY = 'nestjs-jetstream-migration-paused-consumers';

const MIGRATION_OWNER_KEY = 'nestjs-jetstream-migration-owner';
const MIGRATION_STARTED_AT_KEY = 'nestjs-jetstream-migration-started-at';

export const DEFAULT_MIGRATION_TIMING: MigrationTiming = {
  heartbeatIntervalMs: 5_000,
  abandonedAfterMs: 30_000,
  stallTimeoutMs: 30_000,
};
const SOURCING_POLL_INTERVAL_MS = 100;
/** Subjects named in a per-subject capacity error. */
const OVERFULL_SUBJECTS_SHOWN = 3;
/**
 * Headers a republished message must not carry: the server refuses or
 * re-checks them, and a reused message id would drop a distinct message.
 */
const REPUBLISH_DROPPED_HEADER = /^Nats-(Expected-|Stream-Source$|Msg-Id$)/i;

/** Backups written before the heartbeat existed: younger ones belong to a live migration. */
export const LEGACY_ACTIVE_GRACE_MS = 90_000;

/** Desired stream configuration shape accepted by migration entry points. */
type MigrationStreamConfig = Partial<StreamConfig> & { name: string; subjects: string[] };

type StreamMetadata = Record<string, string>;

/** Why a migration lease stopped being held. */
enum LeaseLoss {
  /** Another instance's id is on the backup. */
  Superseded = 'superseded',
  /** No write landed for long enough that another instance may take over. */
  Silent = 'silent',
}

const ROLLBACK_LEFT_TO: Readonly<Record<LeaseLoss, string>> = {
  [LeaseLoss.Superseded]: 'left to the instance that took the migration over',
  [LeaseLoss.Silent]:
    'skipped: this instance lost its lock by going silent; the stream stays quiesced with its ' +
    'backup until another instance takes the migration over',
};

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const backupNameOf = (streamName: string): string => `${streamName}${MIGRATION_BACKUP_SUFFIX}`;

/** Why a stream that allows message schedules and holds messages is not migrated. */
export const schedulesRefusal = (streamName: string, messages: number): string =>
  `Stream ${streamName} allows message schedules and holds ${messages} messages: NATS refuses ` +
  'sourcing into such a stream, so a migration could not restore them. Revert the immutable ' +
  'change, or let consumers drain the stream before migrating.';

/**
 * Sourcing out of a stream that is not `Limits` acknowledges what it copies, so
 * every message no consumer filter covers moves into the backup instead.
 */
const sourcingMoves = (config: Partial<StreamConfig>): boolean =>
  config.retention !== RetentionPolicy.Limits;

const withoutSource = (sources: StreamSource[] | undefined, name: string): StreamSource[] =>
  (sources ?? []).filter((s) => s.name !== name);

/** NATS refuses to source into a stream that allows message schedules. */
const allowsSchedules = (config: Partial<StreamConfig>): boolean =>
  config.allow_msg_schedules === true;

const pausedConsumersOf = (metadata: StreamMetadata | undefined): string[] => {
  const raw = metadata?.[MIGRATION_PAUSED_CONSUMERS_KEY];

  if (raw === undefined) return [];

  try {
    const names: unknown = JSON.parse(raw);

    return Array.isArray(names) ? names.filter((n): n is string => typeof n === 'string') : [];
  } catch {
    return [];
  }
};

/** Copy a stored message's headers, minus those a publish may not carry. */
const republishHeaders = (stored: MsgHdrs | undefined): MsgHdrs => {
  const hdrs = natsHeaders();

  for (const key of stored?.keys() ?? []) {
    if (REPUBLISH_DROPPED_HEADER.test(key)) continue;

    for (const value of stored?.values(key) ?? []) hdrs.append(key, value);
  }

  return hdrs;
};

/**
 * The migration lock: whoever holds the backup stream owns the migration. A
 * heartbeat in its metadata tells other instances the owner is alive. Every
 * change to the backup's config goes through this lease, so a heartbeat never
 * writes back a config read before another change.
 */
class MigrationLease {
  public readonly owner = nuid.next();
  private queue: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setInterval> | undefined;
  private beats = 0;
  private lastWriteAt = Date.now();
  private loss: LeaseLoss | undefined;

  public constructor(
    private readonly jsm: JetStreamManager,
    private readonly backupName: string,
    private readonly timing: MigrationTiming,
    private readonly logger: Logger,
  ) {}

  public start(): void {
    this.timer = setInterval(() => {
      this.update({}).catch((err: unknown) => {
        this.logger.debug(`Migration heartbeat on ${this.backupName} failed`, err);
      });
    }, this.timing.heartbeatIntervalMs);
    this.timer.unref();
  }

  /**
   * Write this owner over whoever holds the backup; only a takeover does this.
   * Sends the metadata alone, so nats.js merges it into the config it reads
   * right before the update and sources are never rolled back. The phase is
   * as fresh as the read just before: stream updates have no compare-and-set.
   */
  public claim(): Promise<void> {
    return this.enqueue(async () => {
      const { config } = await this.jsm.streams.info(this.backupName);

      this.beats += 1;
      await this.jsm.streams.update(this.backupName, {
        metadata: {
          ...config.metadata,
          [MIGRATION_OWNER_KEY]: this.owner,
          [MIGRATION_HEARTBEAT_KEY]: String(this.beats),
        },
      });
      this.lastWriteAt = Date.now();
    });
  }

  /**
   * Change the backup's config, stamping a fresh heartbeat. Refuses, and
   * loses the lease for good, once another owner's id is on the backup or
   * this lease has been silent long enough for another instance to take over.
   */
  public update(patch: Partial<StreamConfig>, phase?: MigrationPhase): Promise<void> {
    return this.enqueue(async () => {
      this.throwIfLost();

      const { config } = await this.jsm.streams.info(this.backupName);

      this.checkHeld(config.metadata);

      // Stream updates have no compare-and-set: the silence check leaves a heartbeat's margin before a claim, not a guarantee.
      this.beats += 1;
      await this.jsm.streams.update(this.backupName, {
        ...config,
        ...patch,
        metadata: {
          ...config.metadata,
          ...patch.metadata,
          ...(phase === undefined ? {} : { [MIGRATION_PHASE_KEY]: phase }),
          [MIGRATION_OWNER_KEY]: this.owner,
          [MIGRATION_HEARTBEAT_KEY]: String(this.beats),
        },
      });
      this.lastWriteAt = Date.now();
    });
  }

  /**
   * Fail unless the lock is still ours. A heartbeat that has not landed for
   * nearly the abandonment window means another instance may already have
   * taken over, so a destructive step must not run.
   */
  public async assertHeld(): Promise<void> {
    await this.queue;
    this.throwIfLost();

    const { config } = await this.jsm.streams.info(this.backupName);

    this.checkHeld(config.metadata);
  }

  /** Why the lease was lost, or `undefined` while it is held. */
  public get lossReason(): LeaseLoss | undefined {
    return this.loss;
  }

  /** Local check, no round trip: for loops that must not outlive the lease. */
  public throwIfLost(): void {
    if (this.loss === undefined) return;

    throw new JetstreamMigrationError(
      MigrationErrorReason.LockLost,
      `Migration lock on ${this.backupName} is no longer held by this instance; stopping before ` +
        'a destructive step. The instance that holds it finishes the migration.',
    );
  }

  public async stop(): Promise<void> {
    clearInterval(this.timer);
    await this.queue;
  }

  private enqueue(step: () => Promise<void>): Promise<void> {
    const next = this.queue.then(step);

    this.queue = next.catch(() => undefined);

    return next;
  }

  /**
   * Lose the lease for good unless the backup still names this owner and the
   * last write is recent enough that no other instance can have taken over.
   */
  private checkHeld(metadata: StreamMetadata | undefined): void {
    const safeFor = this.timing.abandonedAfterMs - this.timing.heartbeatIntervalMs;

    if (metadata?.[MIGRATION_OWNER_KEY] !== this.owner) {
      this.markLost(LeaseLoss.Superseded);
    } else if (Date.now() - this.lastWriteAt >= safeFor) {
      this.markLost(LeaseLoss.Silent);
    }

    this.throwIfLost();
  }

  private markLost(reason: LeaseLoss): void {
    if (this.loss !== undefined) return;

    this.loss = reason;
    clearInterval(this.timer);
    this.logger.warn(
      reason === LeaseLoss.Superseded
        ? `Migration lock on ${this.backupName} was taken over by another instance`
        : `Migration lock on ${this.backupName} went silent long enough for another instance ` +
            'to take it over; this instance no longer writes to it',
    );
  }
}

/**
 * Orchestrates blue-green stream recreation for immutable property changes.
 *
 * Uses NATS stream sourcing (server-side copy) to preserve messages:
 *   0. Lock: create the backup stream; only one instance can, the rest wait
 *   1. Quiesce: drop the original's subjects, so publishes reject loudly instead
 *      of being acked into a stream that is about to be deleted
 *   2. Backup: the backup sources the original; drain tracked via source lag
 *   3. Delete the original, mark the backup as the only copy, recreate the stream
 *   4. Restore: source the backup back, drain, delete the backup BEFORE
 *      detaching the source, so "backup without an attached source" can only
 *      mean the restore never started, which makes recovery re-runnable
 *
 * Sourcing out of a work-queue stream moves the messages no consumer covers,
 * so once Phase 2 has started the backup, not the original, is the copy that
 * counts. An instance that dies mid-migration stops its heartbeat;
 * {@link settle} takes the migration over once the heartbeat has been silent
 * long enough.
 *
 * Ref: https://docs.nats.io/nats-concepts/jetstream/streams#sources
 */
export class StreamMigration {
  private readonly logger = new Logger('Jetstream:Stream');
  private readonly timing: MigrationTiming;

  public constructor(timing: Partial<MigrationTiming> = {}) {
    this.timing = { ...DEFAULT_MIGRATION_TIMING, ...timing };
  }

  public async migrate(
    jsm: JetStreamManager,
    streamName: string,
    newConfig: MigrationStreamConfig,
  ): Promise<void> {
    const backupName = backupNameOf(streamName);
    const startTime = Date.now();
    const lease = await this.acquire(jsm, streamName, newConfig);
    let drainedCount = 0;

    try {
      const currentInfo = await jsm.streams.info(streamName);

      if (!compareStreamConfig(currentInfo.config, newConfig).hasImmutableChanges) {
        await this.dropBackup(jsm, backupName, lease);
        this.logger.log(`Stream ${streamName}: migration completed by another instance`);
        await jsm.streams.update(streamName, newConfig);

        return;
      }

      drainedCount = await this.runPhases(jsm, streamName, newConfig, currentInfo, lease);
    } finally {
      await lease.stop();
    }

    const durationMs = Date.now() - startTime;

    this.logger.log(
      `Stream ${streamName}: migration complete (${drainedCount} messages preserved, took ${(durationMs / 1000).toFixed(1)}s)`,
    );
  }

  /**
   * Wait until no migration of the stream is in flight: a live one is waited
   * out, an abandoned one is taken over and finished.
   *
   * @returns Whether this instance finished an abandoned migration.
   */
  public async settle(
    jsm: JetStreamManager,
    streamName: string,
    desiredConfig: MigrationStreamConfig,
  ): Promise<boolean> {
    const backupName = backupNameOf(streamName);
    const pollMs = Math.min(1_000, this.timing.heartbeatIntervalMs);
    let observed: string | undefined;
    let observedAt = Date.now();
    let announced = false;

    for (;;) {
      const backup = await this.tryInfo(jsm, backupName);

      if (backup === null) {
        await this.detachDanglingSource(jsm, streamName);

        return false;
      }

      const metadata = backup.config.metadata ?? {};
      const heartbeat = metadata[MIGRATION_HEARTBEAT_KEY];
      let abandoned: boolean;

      if (heartbeat === undefined) {
        abandoned = !this.isLegacyMigrationActive(backup);
      } else {
        const pulse = `${metadata[MIGRATION_OWNER_KEY]}:${heartbeat}`;

        if (pulse !== observed) {
          observed = pulse;
          observedAt = Date.now();
        }

        abandoned = Date.now() - observedAt >= this.timing.abandonedAfterMs;
      }

      if (abandoned) {
        const lease = await this.takeOver(jsm, backupName);

        if (lease !== null) {
          try {
            await this.finishAbandoned(jsm, streamName, desiredConfig, lease);
          } finally {
            await lease.stop();
          }

          return true;
        }

        observed = undefined;
      } else if (!announced) {
        this.logger.warn(`Stream ${streamName}: another instance is migrating it; waiting`);
        announced = true;
      }

      await sleep(pollMs);
    }
  }

  /** Whether another instance currently holds the migration lock of the stream. */
  public async isLocked(jsm: JetStreamManager, streamName: string): Promise<boolean> {
    return (await this.tryInfo(jsm, backupNameOf(streamName))) !== null;
  }

  /** Phases 1-4 with the lock held. Returns how many messages were carried over. */
  private async runPhases(
    jsm: JetStreamManager,
    streamName: string,
    newConfig: MigrationStreamConfig,
    currentInfo: StreamInfo,
    lease: MigrationLease,
  ): Promise<number> {
    const backupName = backupNameOf(streamName);
    // The stream may still be quiesced by an earlier attempt; reopen with the
    // subjects it is meant to have, never with none.
    const openConfig = {
      ...currentInfo.config,
      subjects:
        currentInfo.config.subjects.length > 0 ? currentInfo.config.subjects : newConfig.subjects,
      sources: withoutSource(currentInfo.config.sources, backupName),
    };
    let originalDeleted = false;
    // Consumers acking out of a work queue would race the copy, and a message
    // copied before it was processed would be delivered again after the restore.
    const pause = sourcingMoves(currentInfo.config)
      ? new MigrationConsumerPause(jsm, streamName, this.timing, this.logger)
      : null;

    this.logger.log(`Stream ${streamName}: destructive migration started`);

    try {
      if (pause !== null) await this.pauseConsumers(pause, lease);

      // Phase 1: Quiesce; an acked publish after this point cannot be lost.
      this.logger.log(`  Phase 1/4: Quiescing ${streamName} (publishes rejected during migration)`);
      await jsm.streams.update(streamName, { ...openConfig, subjects: [] });

      const quiesced = await jsm.streams.info(streamName);
      const drainedCount = quiesced.state.messages;

      this.assertRestorable(streamName, newConfig, drainedCount);
      await this.assertFits(jsm, streamName, currentInfo.config, newConfig, quiesced.state);

      if (drainedCount > 0) {
        // Phase 2: Backup via sourcing
        this.logger.log(`  Phase 2/4: Backing up ${drainedCount} messages -> ${backupName}`);
        await lease.update({ sources: [{ name: streamName }] });
        await this.waitForBackupDrained(jsm, streamName, lease);
      }

      // Phase 3: Delete + recreate. The backup's source names the stream about
      // to be recreated, so it is detached before the new stream exists.
      this.logger.log(`  Phase 3/4: Recreating ${streamName} with the new config`);
      await lease.assertHeld();
      await jsm.streams.delete(streamName);
      originalDeleted = true;
      pause?.stop();
      await lease.update({ sources: [] }, MigrationPhase.Restore);
      await jsm.streams.add(newConfig as StreamConfig);

      if (drainedCount > 0) {
        // Phase 4: Restore from backup
        this.logger.log(`  Phase 4/4: Restoring ${drainedCount} messages from backup`);
        await this.restoreFromBackup(jsm, streamName, newConfig, lease);
      } else {
        await this.dropBackup(jsm, backupName, lease);
      }

      return drainedCount;
    } catch (err) {
      if (originalDeleted) {
        // The backup is the only copy now; another instance or the next startup resumes.
        this.logger.error(
          `Migration of ${streamName} failed after the original was deleted. ` +
            `Backup ${backupName} preserved; restoration resumes on the next startup.`,
        );
      } else {
        await this.rollbackBeforeDelete(jsm, streamName, openConfig, lease);
        // A lost lock leaves them to the new owner, which may have paused them again.
        if (lease.lossReason === undefined) await pause?.resume();
      }

      throw err;
    } finally {
      pause?.stop();
    }
  }

  /** Record which consumers get paused, pause them, and let their in-flight messages settle. */
  private async pauseConsumers(
    pause: MigrationConsumerPause,
    lease: MigrationLease,
  ): Promise<void> {
    const names = await pause.listDurables();

    if (names.length === 0) return;

    // Recorded first, so an instance that takes the migration over resumes them.
    await lease.update({ metadata: { [MIGRATION_PAUSED_CONSUMERS_KEY]: JSON.stringify(names) } });
    await pause.pause(names, () => lease.lossReason === undefined);
    await pause.waitIdle(() => {
      lease.throwIfLost();
    });
  }

  /** Take the lock by creating the backup; wait for any other holder first. */
  private async acquire(
    jsm: JetStreamManager,
    streamName: string,
    desiredConfig: MigrationStreamConfig,
  ): Promise<MigrationLease> {
    const backupName = backupNameOf(streamName);

    for (;;) {
      const { config } = await jsm.streams.info(streamName);
      const lease = new MigrationLease(jsm, backupName, this.timing, this.logger);

      try {
        // The owner id keeps two configs from ever matching, so a second
        // create fails instead of succeeding as an idempotent no-op.
        // NATS refuses to source into a backup that allows message schedules.
        await jsm.streams.add({
          ...config,
          name: backupName,
          subjects: [],
          sources: [],
          allow_msg_schedules: false,
          metadata: {
            [MIGRATION_STARTED_AT_KEY]: new Date().toISOString(),
            [MIGRATION_OWNER_KEY]: lease.owner,
            [MIGRATION_PHASE_KEY]: MigrationPhase.Backup,
            [MIGRATION_HEARTBEAT_KEY]: '0',
          },
        } as StreamConfig);
      } catch (err) {
        if (!isNatsError(err, NatsErrorCode.StreamAlreadyExists)) throw err;

        await this.settle(jsm, streamName, desiredConfig);
        continue;
      }

      lease.start();

      return lease;
    }
  }

  /**
   * Claim an abandoned backup. Two instances may decide at once, so each
   * writes its owner id, waits a heartbeat, and only the one whose id stuck
   * proceeds; the write also restarts every other observer's silence timer.
   */
  private async takeOver(
    jsm: JetStreamManager,
    backupName: string,
  ): Promise<MigrationLease | null> {
    const lease = new MigrationLease(jsm, backupName, this.timing, this.logger);

    try {
      await lease.claim();
    } catch (err) {
      if (isNatsError(err, NatsErrorCode.StreamNotFound)) return null;

      throw err;
    }

    await sleep(this.timing.heartbeatIntervalMs);

    const backup = await this.tryInfo(jsm, backupName);

    if (backup?.config.metadata?.[MIGRATION_OWNER_KEY] !== lease.owner) return null;

    lease.start();

    return lease;
  }

  private async finishAbandoned(
    jsm: JetStreamManager,
    streamName: string,
    desiredConfig: MigrationStreamConfig,
    lease: MigrationLease,
  ): Promise<void> {
    const backupName = backupNameOf(streamName);
    const backupInfo = await jsm.streams.info(backupName);
    const phase = backupInfo.config.metadata?.[MIGRATION_PHASE_KEY];
    const streamInfo = await this.tryInfo(jsm, streamName);

    if (streamInfo !== null && phase === MigrationPhase.Backup) {
      // Died before deleting the original. Under a work queue the backup may
      // already hold messages the original no longer has.
      this.logger.warn(`Stream ${streamName}: undoing an abandoned migration`);
      await jsm.streams.update(streamName, {
        ...streamInfo.config,
        subjects: [],
        sources: withoutSource(streamInfo.config.sources, backupName),
      });
      await this.returnBackup(jsm, streamName, streamInfo.config, lease);
      await MigrationConsumerPause.resumeAll(
        jsm,
        streamName,
        pausedConsumersOf(backupInfo.config.metadata),
        this.logger,
      );

      return;
    }

    if (streamInfo === null) {
      // Died between delete and create: the backup holds the only copy. Mark
      // it so before the stream exists, and detach its source, which would
      // otherwise attach to the recreated stream.
      this.logger.warn(`Stream ${streamName}: resuming interrupted migration from ${backupName}`);
      await lease.update({ sources: [] }, MigrationPhase.Restore);
      await jsm.streams.add(desiredConfig as StreamConfig);

      if (backupInfo.state.messages > 0) {
        await this.restoreFromBackup(jsm, streamName, desiredConfig, lease);
      } else {
        await this.dropBackup(jsm, backupName, lease);
      }

      return;
    }

    const hasBackupSource = (streamInfo.config.sources ?? []).some((s) => s.name === backupName);

    if (hasBackupSource) {
      // Died mid-restore: the source keeps its position, let it finish.
      this.logger.warn(`Stream ${streamName}: finishing interrupted restore from ${backupName}`);
      await this.waitForRestoreDrained(jsm, streamName, backupInfo.state.messages, lease);
      await this.dropBackup(jsm, backupName, lease);
      await jsm.streams.update(streamName, {
        ...streamInfo.config,
        sources: withoutSource(streamInfo.config.sources, backupName),
      });

      return;
    }

    if (backupInfo.state.messages === 0) {
      this.logger.warn(`Removing empty migration backup ${backupName}`);
      await this.dropBackup(jsm, backupName, lease);

      return;
    }

    // Died before the restore was wired up: nothing sourced yet, so
    // re-running it cannot duplicate messages.
    this.logger.warn(
      `Stream ${streamName}: restoring ${backupInfo.state.messages} messages from stale ${backupName}`,
    );
    await this.restoreFromBackup(
      jsm,
      streamName,
      { ...streamInfo.config, name: streamName, subjects: streamInfo.config.subjects },
      lease,
    );
  }

  /**
   * Put a backup taken in Phase 2 back into the original, which is quiesced.
   * Under `Limits` sourcing only copied, so the original is whole and the
   * backup goes. Otherwise the backup holds whatever sourcing moved out:
   * finish the copy so it holds everything, empty the original, restore.
   */
  private async returnBackup(
    jsm: JetStreamManager,
    streamName: string,
    streamConfig: Partial<StreamConfig>,
    lease: MigrationLease,
  ): Promise<void> {
    const backupName = backupNameOf(streamName);
    const backupInfo = await jsm.streams.info(backupName);

    if (!sourcingMoves(streamConfig) || backupInfo.state.messages === 0) {
      await this.dropBackup(jsm, backupName, lease);

      return;
    }

    await lease.update({ sources: [{ name: streamName }] });
    await this.waitForBackupDrained(jsm, streamName, lease);
    await lease.assertHeld();
    await lease.update({ sources: [] }, MigrationPhase.Restore);
    await jsm.streams.purge(streamName);

    const { config } = await jsm.streams.info(streamName);

    await this.restoreFromBackup(jsm, streamName, { ...config, name: streamName }, lease);
  }

  /** Attach the backup as a source, drain it fully, then clean up. */
  private async restoreFromBackup(
    jsm: JetStreamManager,
    streamName: string,
    streamConfig: MigrationStreamConfig,
    lease: MigrationLease,
  ): Promise<void> {
    const backupName = backupNameOf(streamName);
    const backupInfo = await jsm.streams.info(backupName);
    const otherSources = withoutSource(streamConfig.sources, backupName);

    // A stale source ref on the backup would form a sourcing cycle.
    if ((backupInfo.config.sources ?? []).length > 0) {
      await lease.update({ sources: [] }, MigrationPhase.Restore);
    }

    if (allowsSchedules(streamConfig)) {
      // Left by an older release: sourcing into this stream is refused.
      await this.republishBackup(jsm, streamName, backupInfo, lease);
      await this.dropBackup(jsm, backupName, lease);

      return;
    }

    await jsm.streams.update(streamName, {
      ...streamConfig,
      sources: [...otherSources, { name: backupName }],
    });
    await this.waitForRestoreDrained(jsm, streamName, backupInfo.state.messages, lease);

    // Backup deleted before the source detaches: the order recovery relies on.
    await this.dropBackup(jsm, backupName, lease);
    await jsm.streams.update(streamName, { ...streamConfig, sources: otherSources });
  }

  /**
   * Publish every message of the backup into the stream, oldest first, and
   * delete it from the backup once published, so a resumed run continues
   * where a crashed one stopped. Only the message in flight at the crash can
   * be published twice, and its id makes the stream drop the second copy.
   */
  private async republishBackup(
    jsm: JetStreamManager,
    streamName: string,
    backupInfo: StreamInfo,
    lease: MigrationLease,
  ): Promise<void> {
    const backupName = backupInfo.config.name;
    const { first_seq: first, last_seq: last, messages } = backupInfo.state;
    const js = jsm.jetstream();

    if (messages === 0) return;

    this.logger.warn(
      `Stream ${streamName} allows message schedules, which NATS refuses to source into; ` +
        `republishing ${messages} messages from ${backupName}`,
    );

    for (let seq = first; seq <= last; seq++) {
      lease.throwIfLost();

      const stored = await jsm.streams.getMessage(backupName, { seq });

      if (stored === null) continue;

      await js.publish(stored.subject, stored.data, {
        headers: republishHeaders(stored.header),
        msgID: `${backupName}:${seq}`,
        expect: { streamName },
      });
      await jsm.streams.deleteMessage(backupName, seq, false);
    }
  }

  private async dropBackup(
    jsm: JetStreamManager,
    backupName: string,
    lease: MigrationLease,
  ): Promise<void> {
    await lease.assertHeld();
    await lease.stop();
    await jsm.streams.delete(backupName);
  }

  /** A crash between dropping the backup and detaching it leaves a source that would attach to the next backup. */
  private async detachDanglingSource(jsm: JetStreamManager, streamName: string): Promise<void> {
    const backupName = backupNameOf(streamName);
    const streamInfo = await this.tryInfo(jsm, streamName);

    if (!streamInfo?.config.sources?.some((s) => s.name === backupName)) return;

    this.logger.warn(`Stream ${streamName}: detaching leftover source ${backupName}`);
    await jsm.streams.update(streamName, {
      ...streamInfo.config,
      sources: withoutSource(streamInfo.config.sources, backupName),
    });
  }

  /**
   * Refuse to recreate a stream whose new limits would evict or reject what
   * it holds: an evicted message is lost, a rejected one stalls the restore.
   */
  private async assertFits(
    jsm: JetStreamManager,
    streamName: string,
    current: StreamConfig,
    config: MigrationStreamConfig,
    state: StreamState,
  ): Promise<void> {
    const maxMsgs = config.max_msgs ?? -1;
    const maxBytes = config.max_bytes ?? -1;
    const tooMany = maxMsgs > 0 && state.messages > maxMsgs;
    const tooBig = maxBytes > 0 && state.bytes > maxBytes;

    if (tooMany || tooBig) {
      throw new JetstreamMigrationError(
        MigrationErrorReason.InsufficientCapacity,
        `Stream ${streamName} holds ${state.messages} messages (${state.bytes} bytes), more than the ` +
          `new config allows (max_msgs ${maxMsgs}, max_bytes ${maxBytes}). Raise the limits, or let ` +
          'consumers drain the stream, before migrating.',
      );
    }

    await this.assertSubjectsFit(jsm, streamName, current, config, state);
  }

  /** Per-subject counts are listed only when the limit goes down: listing them is costly. */
  private async assertSubjectsFit(
    jsm: JetStreamManager,
    streamName: string,
    current: StreamConfig,
    config: MigrationStreamConfig,
    state: StreamState,
  ): Promise<void> {
    const limit = config.max_msgs_per_subject ?? -1;
    const currentLimit = current.max_msgs_per_subject;
    const lowered = limit > 0 && (currentLimit <= 0 || limit < currentLimit);

    if (!lowered || state.messages <= limit) return;

    const { state: detailed } = await jsm.streams.info(streamName, { subjects_filter: '>' });
    const overfull = Object.entries(detailed.subjects ?? {})
      .filter(([, count]) => count > limit)
      .toSorted(([, a], [, b]) => b - a);

    if (overfull.length === 0) return;

    const shown = overfull
      .slice(0, OVERFULL_SUBJECTS_SHOWN)
      .map(([subject, count]) => `${subject} (${count})`)
      .join(', ');

    throw new JetstreamMigrationError(
      MigrationErrorReason.InsufficientCapacity,
      `Stream ${streamName} holds more messages on ${overfull.length} subject(s) than the new ` +
        `max_msgs_per_subject ${limit} allows: ${shown}. Raise the limit, or let consumers drain ` +
        'those subjects, before migrating.',
    );
  }

  /** NATS refuses to source the backup back into a stream that allows message schedules. */
  private assertRestorable(
    streamName: string,
    config: MigrationStreamConfig,
    messages: number,
  ): void {
    if (messages === 0 || !allowsSchedules(config)) return;

    throw new JetstreamMigrationError(
      MigrationErrorReason.MessageSchedules,
      schedulesRefusal(streamName, messages),
    );
  }

  /**
   * Into the backup, which must hold at least what the original still has.
   * A consumer acking out of a work queue shrinks that count instead of
   * stalling the drain on a snapshot taken before it did.
   */
  private waitForBackupDrained(
    jsm: JetStreamManager,
    streamName: string,
    lease: MigrationLease,
  ): Promise<void> {
    const floor = async (): Promise<number> => (await jsm.streams.info(streamName)).state.messages;

    return this.waitForSourceDrained(jsm, backupNameOf(streamName), streamName, floor, true, lease);
  }

  /** Into the recreated stream: nothing consumes it yet, so it ends up with all the backup held. */
  private waitForRestoreDrained(
    jsm: JetStreamManager,
    streamName: string,
    backupMessages: number,
    lease: MigrationLease,
  ): Promise<void> {
    const floor = async (): Promise<number> => backupMessages;

    return this.waitForSourceDrained(
      jsm,
      streamName,
      backupNameOf(streamName),
      floor,
      false,
      lease,
    );
  }

  /**
   * Lag-based drain check: live publishes cannot fake completion. A fresh
   * source reports lag 0 / active -1 before its first sync (NATS 2.12.6), so
   * the active guard covers that window. It fails only once sourcing stops
   * making progress, so a large stream gets as long as it needs. A growing
   * message count counts as progress only into a stream nobody publishes to.
   */
  private async waitForSourceDrained(
    jsm: JetStreamManager,
    streamName: string,
    sourceName: string,
    minimumMessages: () => Promise<number>,
    countsMessages: boolean,
    lease: MigrationLease,
  ): Promise<void> {
    let mostMessages = -1;
    let leastLag = Number.POSITIVE_INFINITY;
    let progressAt = Date.now();

    for (;;) {
      lease.throwIfLost();

      const info = await jsm.streams.info(streamName);
      const source = (info.sources ?? []).find((s) => s.name === sourceName);

      if (
        source !== undefined &&
        source.active >= 0 &&
        source.lag === 0 &&
        info.state.messages >= (await minimumMessages())
      ) {
        return;
      }

      const lag = source?.lag ?? Number.POSITIVE_INFINITY;
      const grew = countsMessages && info.state.messages > mostMessages;

      if (grew || lag < leastLag) {
        mostMessages = Math.max(mostMessages, info.state.messages);
        leastLag = Math.min(leastLag, lag);
        progressAt = Date.now();
      } else if (Date.now() - progressAt >= this.timing.stallTimeoutMs) {
        throw new JetstreamMigrationError(
          MigrationErrorReason.SourcingTimeout,
          `Stream sourcing stalled: ${sourceName} made no progress into ${streamName} for ` +
            `${this.timing.stallTimeoutMs / 1000}s.`,
        );
      }

      await sleep(SOURCING_POLL_INTERVAL_MS);
    }
  }

  /**
   * Failure before the original was deleted: give back whatever the backup
   * took, then reopen the stream. If that fails too, the stream stays
   * quiesced and the backup stays, so nothing is lost; the next instance
   * to take the lock over finishes the job.
   */
  private async rollbackBeforeDelete(
    jsm: JetStreamManager,
    streamName: string,
    openConfig: Partial<StreamConfig>,
    lease: MigrationLease,
  ): Promise<void> {
    try {
      // A lost lock leaves the stream and its backup to whoever takes the migration over.
      await lease.assertHeld();
      await this.returnBackup(jsm, streamName, openConfig, lease);
      await jsm.streams.update(streamName, openConfig);
    } catch (rollbackErr) {
      const loss = lease.lossReason;

      if (loss !== undefined) {
        this.logger.warn(`Rollback of ${streamName} ${ROLLBACK_LEFT_TO[loss]}`);

        return;
      }

      this.logger.error(
        `Rollback of ${streamName} after a failed migration also failed; the stream stays ` +
          'quiesced with its backup until another instance takes the migration over:',
        rollbackErr,
      );
    }
  }

  private isLegacyMigrationActive(backupInfo: StreamInfo): boolean {
    const startedAt = backupInfo.config.metadata?.[MIGRATION_STARTED_AT_KEY];

    if (!startedAt) return false;

    const startedMs = Date.parse(startedAt);

    if (Number.isNaN(startedMs)) return false;

    return Date.now() - startedMs < LEGACY_ACTIVE_GRACE_MS;
  }

  private async tryInfo(jsm: JetStreamManager, name: string): Promise<StreamInfo | null> {
    try {
      return await jsm.streams.info(name);
    } catch (err) {
      if (isNatsError(err, NatsErrorCode.StreamNotFound)) {
        return null;
      }

      throw err;
    }
  }
}
