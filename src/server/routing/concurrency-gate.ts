import type { JsMsg } from '@nats-io/jetstream';

import { MAX_TIMER_DELAY_MS } from '../../jetstream.constants';
import type { ConcurrencyGateOptions } from './routing.types';

/** A message parked in the backlog with its ack-extension timer. */
interface QueuedMessage {
  readonly msg: JsMsg;
  readonly stopAckExtension: (() => void) | null;
}

const BACKLOG_WARN_THRESHOLD = 1_000;

/**
 * Concurrency limiter for the routing pipeline: up to `maxActive` messages
 * are routed in parallel, anything beyond queues FIFO and drains as each
 * in-flight message completes. Ordered streams pin the limit to 1 so
 * delivery stays strictly sequential.
 *
 * Handing a message back costs it a delivery attempt, so a final delivery is
 * never handed back: it waits for a slot here. Parked messages are kept alive
 * only while handlers make progress. Once no slot has freed for the stall
 * limit, every slot is held by a hung handler: the rest of the backlog goes
 * back to the server, paced, and so does every message arriving until a slot
 * frees, so other pods can take them.
 */
export class ConcurrencyGate {
  private active = 0;
  private backlogWarned = false;
  private backlog: QueuedMessage[] = [];
  /** When a handler last started or finished. */
  private lastProgressAt = Date.now();
  private stallTimer: ReturnType<typeof setTimeout> | null = null;
  private stalled = false;
  private drained: PromiseWithResolvers<void> | null = null;
  private readonly stallLimitMs: number;

  public constructor(private readonly options: ConcurrencyGateOptions) {
    this.stallLimitMs = options.stallLimitMs ?? Number.POSITIVE_INFINITY;
  }

  /** Entry point for each incoming message. */
  public push(msg: JsMsg): void {
    if (this.active < this.options.maxActive) {
      this.start(msg);

      return;
    }

    if (this.stalled || Date.now() - this.lastProgressAt >= this.stallLimitMs) {
      this.enterStall();

      if (!this.options.isFinalDelivery(msg)) {
        this.handBack(msg, this.options.stallHandBackDelayMs);

        return;
      }
    }

    this.park(msg);
  }

  /**
   * Stop taking part in the stall check and hand back what another pod can
   * take now, before it waits out ack_wait. Parked final deliveries stay and
   * run here as slots free; {@link whenDrained} resolves once they started.
   */
  public dispose(): void {
    this.clearStallTimer();
    this.releaseBacklog(undefined);
  }

  /**
   * Give up every parked message: the shutdown budget ran out before a slot
   * freed. Nothing is nak'd on a draining connection; the server redelivers
   * them once ack_wait runs out, and a final delivery ends in the dead-letter path.
   */
  public abandon(): void {
    this.clearStallTimer();
    for (const queued of this.backlog) queued.stopAckExtension?.();
    this.backlog = [];
    this.backlogWarned = false;
    this.resolveDrainedIfEmpty();
  }

  /** Resolves once nothing is parked. */
  public whenDrained(): Promise<void> {
    if (this.backlog.length === 0) return Promise.resolve();

    this.drained ??= Promise.withResolvers<void>();

    return this.drained.promise;
  }

  private readonly onAsyncDone = (): void => {
    this.active--;
    this.markProgress();
    this.drainBacklog();
  };

  private readonly onStallCheck = (): void => {
    this.stallTimer = null;

    if (this.backlog.length === 0) return;

    if (Date.now() - this.lastProgressAt < this.stallLimitMs) {
      this.armStallTimer();

      return;
    }

    this.enterStall();
    this.releaseBacklog(this.options.stallHandBackDelayMs);
  };

  /** Logged once per stall, not per message that arrives during it. */
  private enterStall(): void {
    if (this.stalled) return;

    this.stalled = true;
    this.options.logger.warn(
      `${this.options.label}: no handler started or finished in ${this.stallLimitMs}ms; handing queued messages back to the server, except final deliveries`,
    );
  }

  private park(msg: JsMsg): void {
    // A parked message's ack_wait clock is already running on the server.
    this.backlog.push({
      msg,
      stopAckExtension: this.options.parkTimer ? this.options.parkTimer(msg) : null,
    });

    if (!this.backlogWarned && this.backlog.length >= BACKLOG_WARN_THRESHOLD) {
      this.backlogWarned = true;
      this.options.logger.warn(
        `${this.options.label} backlog reached ${this.backlog.length} messages; consumer may be falling behind`,
      );
    }

    // A stalled gate already handed back what it could; final deliveries just wait.
    if (!this.stalled) this.armStallTimer();
  }

  private start(msg: JsMsg): void {
    this.active++;
    this.markProgress();
    const result = this.routeSafely(msg);

    if (result !== undefined) {
      this.trackAsync(result, msg);
    } else {
      this.active--;
      if (this.backlog.length > 0) this.drainBacklog();
    }
  }

  private markProgress(): void {
    this.lastProgressAt = Date.now();
    this.stalled = false;
  }

  private armStallTimer(): void {
    if (this.stallTimer !== null || !Number.isFinite(this.stallLimitMs)) return;

    // A delay past the platform limit fires at once; the check re-arms instead.
    const delay = Math.min(
      Math.max(0, this.lastProgressAt + this.stallLimitMs - Date.now()),
      MAX_TIMER_DELAY_MS,
    );
    const timer = setTimeout(this.onStallCheck, delay);

    if (typeof timer.unref === 'function') timer.unref();
    this.stallTimer = timer;
  }

  private clearStallTimer(): void {
    if (this.stallTimer === null) return;
    clearTimeout(this.stallTimer);
    this.stallTimer = null;
  }

  /** Hand back every parked message but final deliveries, which keep waiting for a slot. */
  private releaseBacklog(delayMs: number | undefined): void {
    const kept: QueuedMessage[] = [];

    for (const queued of this.backlog) {
      if (this.options.isFinalDelivery(queued.msg)) {
        kept.push(queued);
        continue;
      }

      queued.stopAckExtension?.();
      this.handBack(queued.msg, delayMs);
    }

    this.backlog = kept;
    if (this.backlog.length < BACKLOG_WARN_THRESHOLD) this.backlogWarned = false;
    this.resolveDrainedIfEmpty();
  }

  private handBack(msg: JsMsg, delayMs: number | undefined): void {
    try {
      if (delayMs === undefined) {
        msg.nak();
      } else {
        msg.nak(delayMs);
      }
    } catch {
      // A closing connection cannot carry the nak; the server redelivers
      // once ack_wait expires either way.
    }
  }

  private resolveDrainedIfEmpty(): void {
    if (this.backlog.length > 0 || this.drained === null) return;

    this.drained.resolve();
    this.drained = null;
  }

  /** A throw here must not leak the concurrency slot or kill the subscription. */
  private routeSafely(msg: JsMsg): Promise<void> | undefined {
    try {
      return this.options.route(msg);
    } catch (err) {
      this.options.logger.error(`Unexpected routing failure for ${msg.subject}:`, err);

      return undefined;
    }
  }

  private trackAsync(result: Promise<void>, msg: JsMsg): void {
    void result
      .catch((err: unknown) => {
        this.options.logger.error(`Unexpected routing failure for ${msg.subject}:`, err);
      })
      .finally(this.onAsyncDone);
  }

  private drainBacklog(): void {
    while (this.active < this.options.maxActive) {
      const next = this.backlog.shift();

      if (next === undefined) break;

      next.stopAckExtension?.();
      this.active++;
      this.markProgress();
      const result = this.routeSafely(next.msg);

      if (result !== undefined) {
        this.trackAsync(result, next.msg);
      } else {
        this.active--;
      }
    }

    if (this.backlog.length < BACKLOG_WARN_THRESHOLD) this.backlogWarned = false;
    this.resolveDrainedIfEmpty();
  }
}
