import { CustomTransportStrategy, Server } from '@nestjs/microservices';
import type { MessageHandler, MsPattern } from '@nestjs/microservices';

import type { ConsumerInfo } from '@nats-io/jetstream';

import type { ConnectionProvider } from '../connection/connection.provider';
import type { ConnectionBinding } from '../connection/connection.types';
import {
  ConfigErrorReason,
  ConnectionErrorReason,
  JetstreamConfigError,
  JetstreamConnectionError,
} from '../errors';
import { StreamKind } from '../interfaces';
import type { JetstreamModuleOptions } from '../interfaces';
import { isCoreRpcMode, isJetStreamRpcMode } from '../jetstream.constants';
import type { ScheduleReconciler } from '../schedule/schedule-reconciler';
import type { Stoppable } from '../shutdown/shutdown.types';
import { errorMessage } from '../utils';
import { CoreRpcServer } from './core-rpc.server';
import {
  ConsumerProvider,
  MessageProvider,
  MetadataProvider,
  StreamProvider,
} from './infrastructure';
import { EventRouter, PatternRegistry, RpcRouter } from './routing';

const RETRY_BASE_DELAY_MS = 1_000;

export const RETRY_MAX_DELAY_MS = 30_000;

/**
 * NestJS custom transport strategy for NATS JetStream.
 *
 * Registers handlers, provisions streams and consumers, then starts message
 * consumption and routing (Core or JetStream RPC based on configuration).
 */
export class JetstreamStrategy extends Server implements CustomTransportStrategy, Stoppable {
  public readonly transportId: symbol = Symbol('jetstream-transport');
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  private readonly listeners = new Map<string, Function[]>();
  private started = false;
  private listening = false;
  private attached = false;
  private closed = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempt = 0;

  public constructor(
    private readonly options: JetstreamModuleOptions,
    private readonly connection: ConnectionProvider,
    private readonly patternRegistry: PatternRegistry,
    private readonly streamProvider: StreamProvider,
    private readonly consumerProvider: ConsumerProvider,
    private readonly messageProvider: MessageProvider,
    private readonly eventRouter: EventRouter,
    private readonly rpcRouter: RpcRouter,
    private readonly coreRpcServer: CoreRpcServer,
    private readonly ackWaitMap: Map<StreamKind, number> = new Map(),
    private readonly metadataProvider?: MetadataProvider | undefined,
    private readonly binding?: ConnectionBinding | undefined,
    private readonly scheduleReconciler?: ScheduleReconciler | undefined,
  ) {
    super();
  }

  /**
   * Start the transport: register handlers, create infrastructure, begin consumption.
   *
   * A critical connection blocks startup and reports failures through the
   * callback. A non-critical one returns immediately and retries in the
   * background, so a dead secondary cluster cannot stop the pod from serving
   * its primary one.
   */
  public async listen(callback: (...args: unknown[]) => void): Promise<void> {
    // Recorded before any awaiting: this marks that the bootstrap attached this
    // connection, which is what the startup guard checks. Completion is tracked
    // separately by `started`, because a non-critical connection may still be
    // retrying long after it was attached.
    this.attached = true;

    if (this.isCritical()) {
      try {
        await this.doListen(callback);
      } catch (err) {
        // NestJS bridges listen() via a callback; forward errors there so
        // startAllMicroservices() rejects instead of leaving an unhandled rejection.
        callback(err);
      }

      return;
    }

    void this.attemptBackgroundStart();
    callback();
  }

  /**
   * Stop all consumers, routers, subscriptions, and metadata heartbeat. Called
   * during shutdown. Handlers already running are not cut off; see {@link whenIdle}.
   */
  public close(): void {
    this.closed = true;

    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }

    this.teardown();
  }

  /**
   * Resolve once every handler already running has settled its message and
   * sent its reply. Call after {@link close}, before the connection drains:
   * acks and replies cannot go out on a drained connection.
   */
  public async whenIdle(): Promise<void> {
    await Promise.all([
      this.eventRouter.whenIdle(),
      this.rpcRouter.whenIdle(),
      this.coreRpcServer.whenIdle(),
    ]);
  }

  /** Give up messages still waiting for a handler slot once the shutdown budget runs out. */
  public abandonParked(): void {
    this.eventRouter.abandonParked();
    this.rpcRouter.abandonParked();
  }

  /**
   * Override NestJS `Server.addHandler` to route by connection and fail fast on
   * duplicate pattern registration.
   *
   * Every strategy in a hybrid application sees all handlers; each keeps only
   * the ones bound to its own connection. The base class silently overwrites
   * duplicate RPC handlers and chains duplicate event handlers, which would
   * double-ack the same JetStream message, so a collision within one connection
   * is treated as a fatal misconfiguration and surfaces at bootstrap.
   */
  public override addHandler(
    pattern: unknown,
    callback: MessageHandler,
    isEventHandler = false,
    extras: Record<string, unknown> = {},
  ): void {
    if (!this.acceptsConnection(extras)) return;

    const normalizedPattern = this.normalizePattern(pattern as MsPattern);

    if (this.messageHandlers.has(normalizedPattern)) {
      throw new JetstreamConfigError(
        ConfigErrorReason.DuplicateHandler,
        `Duplicate handler registered for pattern "${normalizedPattern}". ` +
          `Each @EventPattern() / @MessagePattern() value must be unique within a microservice; ` +
          `find and remove the second declaration.`,
      );
    }

    super.addHandler(pattern, callback, isEventHandler, extras);
  }

  /** Register event listener (required by Server base class); lifecycle events use EventBus. */
  // oxlint-disable-next-line typescript/no-unsafe-function-type
  public on(event: string, callback: Function): void {
    const existing = this.listeners.get(event) ?? [];

    existing.push(callback);
    this.listeners.set(event, existing);
  }

  /**
   * Unwrap the underlying NATS connection.
   *
   * @throws Error if the transport has not started.
   */
  public unwrap<T>(): T {
    const nc = this.connection.unwrap;

    if (!nc) {
      throw new JetstreamConnectionError(
        ConnectionErrorReason.NotConnected,
        'Not connected; transport has not started',
      );
    }

    return nc as T;
  }

  /** Access the pattern registry (for module-level introspection). */
  public getPatternRegistry(): PatternRegistry {
    return this.patternRegistry;
  }

  /** The connection this strategy serves; `default` when only one is configured. */
  public get connectionName(): string {
    return this.binding?.name ?? 'default';
  }

  /** Whether the boot chain completed and this connection is consuming. */
  public get isStarted(): boolean {
    return this.started;
  }

  /** Whether the boot chain finished, so every consumer it needs was started. */
  public get isListening(): boolean {
    return this.listening;
  }

  /** Whether the bootstrap called `listen()` on this connection at all. */
  public get isAttached(): boolean {
    return this.attached;
  }

  /** Bail out of a boot chain the strategy was closed out from under. */
  private abortIfClosed(): void {
    if (this.closed) {
      throw new JetstreamConnectionError(
        ConnectionErrorReason.ClosedWhileConnecting,
        'Transport closed while the connection was starting',
      );
    }
  }

  private isCritical(): boolean {
    return (this.options as { critical?: boolean }).critical !== false;
  }

  /** Run the boot chain off the startup path, retrying with exponential backoff. */
  private async attemptBackgroundStart(): Promise<void> {
    if (this.closed) return;

    try {
      await this.doListen(() => undefined);
      this.retryAttempt = 0;
      this.logger.log(`Connection "${this.connectionName}" started`);
    } catch (err) {
      // A step after the routers subscribed may have failed; a retry on top of
      // their live subscriptions would route every message twice.
      this.teardown();

      const delay = Math.min(RETRY_BASE_DELAY_MS * 2 ** this.retryAttempt, RETRY_MAX_DELAY_MS);

      this.retryAttempt += 1;
      this.logger.warn(
        `Non-critical connection "${this.connectionName}" failed to start ` +
          `(${errorMessage(err)}); retrying in ${delay}ms`,
      );

      this.scheduleRetry(delay);
    }
  }

  /** Stop everything a boot chain may have started, leaving the strategy restartable. */
  private teardown(): void {
    this.metadataProvider?.destroy();
    this.eventRouter.destroy();
    this.rpcRouter.destroy();
    this.coreRpcServer.stop();
    this.messageProvider.destroy();
    this.started = false;
    this.listening = false;
  }

  private scheduleRetry(delay: number): void {
    if (this.closed) return;

    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.attemptBackgroundStart();
    }, delay);

    // A pending retry must not hold the event loop open.
    this.retryTimer.unref();
  }

  /** Whether this strategy's connection owns the handler described by `extras`. */
  private acceptsConnection(extras: Record<string, unknown>): boolean {
    if (!this.binding) return true;

    const requested = typeof extras.connection === 'string' ? extras.connection : null;

    if (requested === null) return this.binding.name === this.binding.defaultName;

    if (!this.binding.known.has(requested)) {
      throw new JetstreamConfigError(
        ConfigErrorReason.UnknownConnection,
        `Unknown connection "${requested}" in handler extras. ` +
          `Configured connections: ${[...this.binding.known].join(', ')}.`,
      );
    }

    if (this.binding.publisherOnly.has(requested)) {
      throw new JetstreamConfigError(
        ConfigErrorReason.PublisherOnlyConnection,
        `Connection "${requested}" is publisher-only (publisherOnly: true) and cannot host handlers. ` +
          `Remove publisherOnly: true from that connection or bind the handler elsewhere.`,
      );
    }

    return requested === this.binding.name;
  }

  private async doListen(callback: (...args: unknown[]) => void): Promise<void> {
    if (this.started) {
      this.logger.warn('listen() called more than once; ignoring');

      return;
    }

    this.started = true;
    this.connection.bindServer();

    try {
      this.patternRegistry.registerHandlers(this.getHandlers());

      const { streams: streamKinds, durableConsumers: durableKinds } = this.resolveRequiredKinds();

      if (streamKinds.length > 0) {
        await this.streamProvider.ensureStreams(streamKinds);

        let consumers: Map<StreamKind, ConsumerInfo> | null = null;

        if (durableKinds.length > 0) {
          consumers = await this.consumerProvider.ensureConsumers(durableKinds);

          this.populateAckWaitMap(consumers);
          this.eventRouter.updateMaxDeliverMap(this.buildMaxDeliverMap(consumers));
        }

        await this.reconcileSchedules();

        // close() can land while provisioning is awaiting. Starting routers and
        // consumers now would leave live consumers behind a torn-down pipeline,
        // with no further close() coming to clean them up.
        this.abortIfClosed();

        // Routers must subscribe before consumption starts: consumers flush their
        // backlog immediately, and a subject with no observers drops messages.
        await this.startRouters();

        if (consumers !== null) await this.eventRouter.watchDeadLetters(consumers);

        // close() already ran to completion, so nothing else will tear these
        // down: the routers subscribed after it swept through.
        if (this.closed) {
          this.eventRouter.destroy();
          this.rpcRouter.destroy();
        }

        this.abortIfClosed();

        await this.startConsumption(consumers);
      }

      if (isCoreRpcMode(this.options.rpc) && this.patternRegistry.hasRpcHandlers()) {
        await this.coreRpcServer.start();
      }

      if (this.metadataProvider && this.patternRegistry.hasMetadata()) {
        await this.metadataProvider.publish(this.patternRegistry.getMetadataEntries());
      }
    } catch (err) {
      // Leave the strategy restartable: a non-critical connection retries this
      // whole chain, and `started` guards re-entry.
      this.started = false;
      throw err;
    }

    this.listening = true;
    callback();
  }

  /** Write the declared schedules before ticks start flowing; a failure fails the boot. */
  private async reconcileSchedules(): Promise<void> {
    if (!this.scheduleReconciler || !this.patternRegistry.hasScheduleHandlers()) return;

    const report = await this.scheduleReconciler.reconcile(
      this.patternRegistry.getDeclaredSchedules(),
    );
    const total = report.created.length + report.updated.length + report.unchanged.length;

    if (total > 0) {
      this.logger.log(
        `Schedules: ${report.created.length} created, ${report.updated.length} updated, ` +
          `${report.unchanged.length} unchanged`,
      );
    }
  }

  /** Determine which streams and durable consumers are needed. */
  private resolveRequiredKinds(): { streams: StreamKind[]; durableConsumers: StreamKind[] } {
    const streams: StreamKind[] = [];
    const durableConsumers: StreamKind[] = [];

    if (this.patternRegistry.hasEventHandlers()) {
      streams.push(StreamKind.Event);
      durableConsumers.push(StreamKind.Event);
    }

    if (isJetStreamRpcMode(this.options.rpc) && this.patternRegistry.hasRpcHandlers()) {
      streams.push(StreamKind.Command);
      durableConsumers.push(StreamKind.Command);
    }

    if (this.patternRegistry.hasBroadcastHandlers()) {
      streams.push(StreamKind.Broadcast);
      durableConsumers.push(StreamKind.Broadcast);
    }

    // Ordered consumers are ephemeral: stream only, no durable consumer
    if (this.patternRegistry.hasOrderedHandlers()) {
      streams.push(StreamKind.Ordered);
    }

    if (this.patternRegistry.hasScheduleHandlers()) {
      streams.push(StreamKind.Schedule);
      durableConsumers.push(StreamKind.Schedule);
    }

    return { streams, durableConsumers };
  }

  /** Subscribe the event and RPC routers to the message subjects. */
  private async startRouters(): Promise<void> {
    if (
      this.patternRegistry.hasEventHandlers() ||
      this.patternRegistry.hasBroadcastHandlers() ||
      this.patternRegistry.hasOrderedHandlers() ||
      this.patternRegistry.hasScheduleHandlers()
    ) {
      this.eventRouter.start();
    }

    if (isJetStreamRpcMode(this.options.rpc) && this.patternRegistry.hasRpcHandlers()) {
      await this.rpcRouter.start();
    }
  }

  /** Begin durable and ordered consumption; routers must already be subscribed. */
  private async startConsumption(consumers: Map<StreamKind, ConsumerInfo> | null): Promise<void> {
    if (consumers !== null) {
      this.messageProvider.start(consumers);
    }

    if (this.patternRegistry.hasOrderedHandlers()) {
      const orderedStreamName = this.streamProvider.getStreamName(StreamKind.Ordered);

      await this.messageProvider.startOrdered(
        orderedStreamName,
        this.patternRegistry.getOrderedSubjects(),
        this.options.ordered,
      );
    }
  }

  private populateAckWaitMap(consumers: Map<StreamKind, ConsumerInfo>): void {
    for (const [kind, info] of consumers) {
      if (info.config.ack_wait) {
        this.ackWaitMap.set(kind, info.config.ack_wait);
      }
    }
  }

  /** Build max_deliver map from actual NATS consumer configs (not options). */
  private buildMaxDeliverMap(consumers: Map<StreamKind, ConsumerInfo>): Map<string, number> {
    const map = new Map<string, number>();

    for (const [, info] of consumers) {
      const stream = info.stream_name;
      const maxDeliver = info.config.max_deliver;

      if (stream && maxDeliver !== undefined && maxDeliver > 0) {
        map.set(stream, maxDeliver);
      }
    }

    return map;
  }
}
