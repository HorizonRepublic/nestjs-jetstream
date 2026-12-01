import { Logger } from '@nestjs/common';

import type { JsMsg } from '@nats-io/jetstream';
import type { NatsConnection } from '@nats-io/transport-node';

import { Subscription } from 'rxjs';

import { ConnectionProvider } from '../../connection';
import { EventBus } from '../../hooks';
import { StreamKind } from '../../interfaces';
import type { Codec, JetstreamModuleOptions, RpcRouterOptions } from '../../interfaces';
import { DEFAULT_JETSTREAM_RPC_TIMEOUT, STALL_HAND_BACK_DELAY_MS } from '../../jetstream.constants';
import {
  deriveOtelAttrs,
  resolveOtelOptions,
  type ResolvedOtelOptions,
  type ServerEndpoint,
} from '../../otel';
import {
  handlerRunLimit,
  resolveCommandExtension,
  resolveParkExtension,
  startAckExtensionTimer,
  type AckExtension,
} from '../../utils';
import { MessageProvider } from '../infrastructure';
import { ConcurrencyGate } from './concurrency-gate';
import type { FinalDeliveries } from './final-deliveries';
import { InFlightTracker } from './in-flight-tracker';
import { PatternRegistry } from './pattern-registry';
import type { FinalDeliveryCheck, ParkTimerFn, RouteFn } from './routing.types';
import { createRpcPipeline } from './rpc-pipeline';

/**
 * Routes RPC command messages in JetStream mode.
 *
 * Delivery semantics:
 * - Handler must complete within timeout (default: 3 min)
 * - Success -> ack -> publish response to ReplyTo (publish failure does not affect ack)
 * - Handler error -> publish error to ReplyTo -> term (no redelivery)
 * - Timeout -> no response -> term
 * - No handler / decode error -> term immediately
 *
 * Nak is never used for RPC; it would risk duplicate side effects.
 */
export class RpcRouter {
  private readonly logger = new Logger('Jetstream:RpcRouter');
  private readonly timeout: number;
  private readonly concurrency: number | undefined;
  private resolvedAckExtension: AckExtension | undefined;
  private resolvedForAckWait: number | undefined;
  private subscription: Subscription | null = null;
  /** Live gate, and disposed ones until their parked final deliveries started. */
  private readonly gates = new Set<ConcurrencyGate>();
  private cachedNc: NatsConnection | null = null;
  private readonly inFlight = new InFlightTracker();

  private readonly otel: ResolvedOtelOptions;
  private readonly serviceName: string;
  private readonly serverEndpoint: ServerEndpoint | null;

  public constructor(
    private readonly messageProvider: MessageProvider,
    private readonly patternRegistry: PatternRegistry,
    private readonly connection: ConnectionProvider,
    private readonly codec: Codec,
    private readonly eventBus: EventBus,
    private readonly rpcOptions?: RpcRouterOptions | undefined,
    private readonly ackWaitMap?: Map<StreamKind, number> | undefined,
    options?: JetstreamModuleOptions,
    private readonly finalDeliveries?: FinalDeliveries | null | undefined,
    private readonly isFinalDelivery: FinalDeliveryCheck = (): boolean => false,
  ) {
    this.timeout = rpcOptions?.timeout ?? DEFAULT_JETSTREAM_RPC_TIMEOUT;
    this.concurrency = rpcOptions?.concurrency;
    if (options) {
      const derived = deriveOtelAttrs(options);

      this.otel = derived.otel;
      this.serviceName = derived.serviceName;
      this.serverEndpoint = derived.serverEndpoint;
    } else {
      // Unit-test instantiation without options: disable OTel entirely
      // so span helpers short-circuit on `config.enabled` before touching
      // the placeholder values. See EventRouter for the same pattern.
      this.otel = resolveOtelOptions({ enabled: false });
      this.serviceName = '';
      this.serverEndpoint = null;
    }
  }

  /**
   * Resolved lazily, since ackWaitMap is populated at runtime, and again once
   * a recreated consumer comes back with another ack_wait.
   */
  private get ackExtension(): AckExtension {
    const ackWait = this.ackWaitMap?.get(StreamKind.Command);

    if (this.resolvedAckExtension !== undefined && this.resolvedForAckWait === ackWait) {
      return this.resolvedAckExtension;
    }

    this.resolvedAckExtension = resolveCommandExtension(
      this.rpcOptions?.ackExtension,
      ackWait,
      this.timeout,
    );
    this.resolvedForAckWait = ackWait;

    return this.resolvedAckExtension;
  }

  /** Start routing command messages to handlers. */
  public async start(): Promise<void> {
    this.cachedNc = await this.connection.getConnection();
    // A second start replaces the subscription instead of leaking the first one.
    this.destroy();

    const logger = this.logger;

    const ackExtension = this.ackExtension;
    const currentAckExtension = (): AckExtension => this.ackExtension;
    const maxActive = this.concurrency ?? Number.POSITIVE_INFINITY;

    const pipeline = createRpcPipeline({
      nc: this.cachedNc,
      codec: this.codec,
      logger,
      eventBus: this.eventBus,
      patternRegistry: this.patternRegistry,
      otel: this.otel,
      serviceName: this.serviceName,
      serverEndpoint: this.serverEndpoint,
      get ackExtension(): AckExtension {
        return currentAckExtension();
      },
      timeout: this.timeout,
    });
    const runLimit = handlerRunLimit(ackExtension);
    const handleSafe: RouteFn = (msg) => {
      const pending = pipeline(msg);

      if (pending !== undefined) {
        this.inFlight.track(pending);
        this.finalDeliveries?.track(msg, pending, runLimit);
      }

      return pending;
    };

    const parkTimer: ParkTimerFn = (msg) =>
      startAckExtensionTimer(
        msg,
        resolveParkExtension(this.ackExtension, this.ackWaitMap?.get(StreamKind.Command)),
      );
    const gate = new ConcurrencyGate({
      maxActive,
      route: handleSafe,
      parkTimer,
      logger,
      label: 'RPC',
      stallLimitMs: runLimit,
      isFinalDelivery: this.isFinalDelivery,
      stallHandBackDelayMs: STALL_HAND_BACK_DELAY_MS,
    });

    this.gates.add(gate);

    this.subscription = this.messageProvider.commands$.subscribe({
      next: (msg: JsMsg): void => {
        gate.push(msg);
      },
      error: (err: unknown): void => {
        logger.error('Stream error in RPC router', err);
      },
    });

    this.subscription.add(() => {
      gate.dispose();
      void gate.whenDrained().then(() => this.gates.delete(gate));
    });
  }

  /**
   * Resolve once every command already routed has been settled and answered,
   * or abandoned at its deadline.
   */
  public async whenIdle(): Promise<void> {
    // Parked final deliveries start only as slots free; wait for them to start first.
    await Promise.all([...this.gates].map(async (gate) => gate.whenDrained()));
    await this.inFlight.whenIdle();
  }

  /** Give up commands still waiting for a handler slot: the shutdown budget ran out. */
  public abandonParked(): void {
    for (const gate of this.gates) gate.abandon();
  }

  /** Stop routing and unsubscribe; commands already running still settle and reply. */
  public destroy(): void {
    this.subscription?.unsubscribe();
    this.subscription = null;
  }
}
