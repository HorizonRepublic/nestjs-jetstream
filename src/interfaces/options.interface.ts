import { FactoryProvider, ModuleMetadata, Type } from '@nestjs/common';

import type {
  ConsumerConfig,
  ConsumeOptions,
  OrderedConsumerOptions,
  StreamConfig,
} from '@nats-io/jetstream';
import type { ConnectionOptions } from '@nats-io/transport-node';

import type { MetricsOption } from '../metrics/metrics.config';
import type { OtelOptions } from '../otel';
import { Codec } from './codec.interface';
import type { JetstreamConnectionOptions } from './connection.interface';
import type { DeadLetterInfo } from './hooks.interface';
import { TransportHooks } from './hooks.interface';

/** How the library provisions a JetStream entity. */
export enum ManagementMode {
  /** Library creates/updates the entity (current behavior). Default. */
  Auto = 'auto',
  /** Bind to an externally-provisioned entity; never create or update. */
  Manual = 'manual',
}

/** Per-entity provisioning control for one stream kind. */
export interface EntityManagement {
  stream?: ManagementMode;
  consumer?: ManagementMode;
}

/**
 * Stream config overrides exposed to users.
 *
 * Three fields are owned by the transport and excluded here, because setting
 * them would be accepted and then overwritten:
 *
 * - `retention` follows the kind (Workqueue for events and commands, Limits
 *   for broadcast and ordered), and a mismatch is an error rather than a
 *   preference.
 * - `subjects` and `description` are derived from the service name and the
 *   kind, or from `subjectPrefix` when one is set.
 *
 * `name` stays settable: it is how a service binds to an externally
 * provisioned stream.
 */
export type StreamConfigOverrides = Partial<
  Omit<StreamConfig, 'retention' | 'subjects' | 'description'>
>;

/** Ack extension with its interval and limit spelled out. */
export interface AckExtensionOptions {
  /** Extension interval in milliseconds. Omit to extend at half of the consumer's `ack_wait`. */
  interval?: number;

  /**
   * How long one message may be kept alive, in milliseconds. Default: 5 minutes.
   *
   * Past it the transport stops extending and logs a warning; the handler keeps
   * running and the server redelivers the message once `ack_wait` runs out.
   * On the last delivery, a handler past this limit counts as hung and its
   * message is dead-lettered while it runs. `Infinity` removes the limit.
   */
  maxDuration?: number;
}

/**
 * Ack-deadline auto-extension setting.
 *
 * `false` disables extension, `true` extends at half of `ack_wait`, a number
 * sets an explicit extension interval in milliseconds, and the object form
 * also sets how long a single message may be extended.
 */
export type AckExtensionConfig = boolean | number | AckExtensionOptions;

/**
 * RPC transport configuration.
 *
 * Discriminated union on `mode`:
 * - `'core'`: NATS native request/reply. Lowest latency.
 * - `'jetstream'`: Commands persisted in JetStream. Responses via Core NATS inbox.
 *
 * When `mode` is `'core'`, only `timeout` is available.
 * When `mode` is `'jetstream'`, additional stream/consumer overrides are exposed.
 */
export type RpcConfig =
  | {
      mode: 'core';
      /** Request timeout in ms. Default: 30_000. */
      timeout?: number;
    }
  | ({
      mode: 'jetstream';
      /** Handler timeout in ms. Default: 180_000 (3 min). */
      timeout?: number;
    } & Omit<StreamConsumerOverrides, 'retry'>);

/** The JetStream variant of {@link RpcConfig}. */
export type JetStreamRpcConfig = Extract<RpcConfig, { mode: 'jetstream' }>;

/**
 * Redelivery pacing for a stream kind.
 *
 * An array sets the delay in milliseconds before each retry, index 0 being the
 * first one, and the last entry repeats once the curve runs out. `false` naks
 * immediately, which burns every attempt as fast as the handler can fail.
 *
 * @default {@link DEFAULT_RETRY_DELAYS_MS}
 */
export type RetryConfig = readonly number[] | false;

/** Built-in dead-letter stream. `true` takes the defaults, `false` leaves exhausted messages in place. */
export interface DlqOptions {
  /** Raw NATS StreamConfig overrides for the DLQ stream, `name` included. */
  stream?: StreamConfigOverrides;

  /**
   * Provisioning control for the DLQ stream. Falls back to
   * `provisioning.management`.
   *
   * A scalar rather than {@link EntityManagement}: the transport creates no
   * consumer on the dead-letter stream, so there is no consumer slot to
   * control.
   */
  management?: ManagementMode;
}

/** Overrides for JetStream stream and consumer configuration. */
export interface StreamConsumerOverrides {
  stream?: StreamConfigOverrides;
  consumer?: Partial<ConsumerConfig>;

  /**
   * Options passed to the nats.js `consumer.consume()` call.
   * Controls prefetch buffer size, idle heartbeat interval, and auto-refill thresholds.
   *
   * nats.js supports two consumption modes (message-based and byte-based).
   * Do not mix `max_bytes`/`threshold_bytes` with `threshold_messages`;
   * use one mode or the other.
   *
   * @see https://github.com/nats-io/nats.js ConsumeOptions
   */
  consume?: Partial<ConsumeOptions>;

  /**
   * Maximum number of handler executions in flight at once. Messages beyond
   * the limit queue FIFO and drain as handlers settle.
   *
   * Default: `undefined` (unlimited, naturally bounded by `max_ack_pending`).
   * Set this to protect downstream systems from overload.
   *
   * A queued message is kept alive with `msg.working()` until a slot frees,
   * whatever `ackExtension` says, so the wait never triggers a redelivery.
   * When no handler starts or finishes for `ackExtension.maxDuration`
   * (5 minutes by default), the queue is handed back to the server, except
   * messages on their final delivery, which wait here for a slot.
   *
   * Must be a positive integer.
   */
  concurrency?: number;

  /**
   * Auto-extend the NATS ack deadline via `msg.working()` during handler execution.
   *
   * - `false` (default): disabled; NATS redelivers after `ack_wait` if not acked.
   *   On `rpc`, commands are still kept alive up to the RPC timeout.
   * - `true`: auto-extend at `ack_wait / 2` interval (calculated from consumer config).
   * - `number`: explicit extension interval in milliseconds.
   * - `{ interval?, maxDuration? }`: the same, plus how long one message may be extended.
   *
   * A message stops being extended after 5 minutes unless `maxDuration` says otherwise.
   */
  ackExtension?: AckExtensionConfig;

  /**
   * Delay before each redelivery after a handler throws or calls `ctx.retry()`.
   * See {@link RetryConfig}.
   */
  retry?: RetryConfig;

  /** Provisioning control for this kind's stream/consumer. Falls back to provisioning.management. */
  management?: EntityManagement;

  /** Custom subject prefix (trailing dot normalized), e.g. 'company.orders.'. */
  subjectPrefix?: string;
}

/**
 * Ordered-consumer options a user may set.
 *
 * `filter_subjects` is owned by the transport, which builds it from the
 * registered handlers.
 */
export type OrderedConsumerOverrides = Partial<Omit<OrderedConsumerOptions, 'filter_subjects'>>;

/**
 * Configuration for ordered event consumers.
 *
 * Ordered consumers use Limits retention and deliver messages in strict
 * sequential order with at-most-once delivery. No ack/nak/DLQ.
 *
 * Only a subset of consumer options applies; ordered consumers are
 * ephemeral and auto-managed by nats.js.
 */
export interface OrderedEventOverrides {
  /** Stream overrides (e.g. `max_age`, `max_bytes`). */
  stream?: StreamConfigOverrides;

  /**
   * Raw nats.js ordered-consumer options, in the same place and the same
   * spelling the other kinds use for their consumer block.
   *
   * `filter_subjects` is derived from the registered handlers and is not
   * settable. Leaving `deliver_policy` unset reads from the beginning, which
   * is what {@link DeliverPolicy.All} means.
   */
  consumer?: OrderedConsumerOverrides;

  /**
   * Provisioning control for the ordered stream. Falls back to
   * `provisioning.management`.
   *
   * A scalar rather than {@link EntityManagement}: ordered consumers are
   * ephemeral and owned by the nats.js client, so only the stream has a
   * provisioning decision to make.
   */
  management?: ManagementMode;

  /** Custom subject prefix (trailing dot normalized), e.g. 'company.orders.'. */
  subjectPrefix?: string;
}

/**
 * Configuration for the handler metadata KV registry.
 *
 * When any handler has `meta` in its extras, the transport writes metadata
 * entries to a NATS KV bucket at startup. External services (API gateways,
 * dashboards) can watch the bucket for service discovery.
 *
 * All fields are optional; sensible defaults are applied.
 */
export interface MetadataRegistryOptions {
  /**
   * KV bucket name.
   * @default {@link DEFAULT_METADATA_BUCKET}
   */
  bucket?: string;

  /**
   * Number of KV bucket replicas. Must be an odd number (1, 3, 5, 7, ...).
   * Requires a NATS cluster with at least this many nodes.
   * @default {@link DEFAULT_METADATA_REPLICAS}
   */
  replicas?: number;

  /**
   * KV bucket TTL in milliseconds.
   *
   * Entries expire automatically unless refreshed by a heartbeat.
   * The transport refreshes entries every `ttl / 2` while the pod is alive.
   * When the pod stops (graceful or crash), entries expire after this duration.
   *
   * @default {@link DEFAULT_METADATA_TTL}
   */
  ttl?: number;
}

/** Provisioning behavior. Stream reservations are always logged at boot (INFO). */
export interface ProvisioningOptions {
  /**
   * Opt-in storage budget check via `getAccountInfo()` before provisioning.
   * Warn-only; never blocks boot. Off by default.
   */
  preflightStorageCheck?: boolean;

  /** Default management mode for every stream and consumer. @default ManagementMode.Auto */
  management?: ManagementMode;

  /**
   * Allow destructive stream migration when immutable config changes are detected.
   *
   * When `true`, the transport recreates streams via blue-green sourcing if an
   * immutable property such as `storage` differs from the running stream.
   * Messages are preserved during migration.
   *
   * `retention` is NOT migratable: it is controlled by the transport
   * (Workqueue for events, Limits for broadcast/ordered) and a mismatch is
   * always an error regardless of this flag.
   *
   * When `false` (default), immutable conflicts are logged as warnings and the
   * stream keeps its existing configuration.
   *
   * @default false
   */
  allowDestructiveMigration?: boolean;
}

/**
 * Root module configuration for `JetstreamModule.forRoot()`.
 *
 * Minimal usage requires only `name` and `servers`.
 * All other fields have production-ready defaults.
 */
export interface JetstreamModuleOptions {
  /** Service name. Used for stream/consumer/subject naming. */
  name: string;

  /**
   * NATS server URLs. Single-connection form.
   *
   * Mutually exclusive with {@link JetstreamModuleOptions.connections}.
   */
  servers?: string[];

  /**
   * Named connections. Multi-connection form.
   *
   * Mutually exclusive with {@link JetstreamModuleOptions.servers}. Each entry
   * inherits every root-level field it does not set.
   */
  connections?: Record<string, JetstreamConnectionOptions>;

  /**
   * Which connection unqualified handlers and clients bind to.
   *
   * Optional when the `connections` map has a `default` key; required otherwise.
   */
  defaultConnection?: string;

  /**
   * Global message codec.
   * @default JsonCodec
   */
  codec?: Codec;

  /**
   * RPC transport mode and configuration.
   * @default { mode: 'core' }
   */
  rpc?: RpcConfig;

  /**
   * Skip all consumer infrastructure: no streams, no consumers, no message
   * routing. For services that only publish, such as an API gateway.
   *
   * Named apart from the `consumer` block inside `events` and friends, which
   * carries a raw NATS ConsumerConfig and means something else entirely.
   *
   * @default false
   */
  publisherOnly?: boolean;

  /** Workqueue event stream/consumer overrides. */
  events?: StreamConsumerOverrides;

  /** Broadcast event stream/consumer overrides. */
  broadcast?: StreamConsumerOverrides;

  /**
   * Schedule stream/consumer overrides. The stream exists only when a handler
   * declares `schedule` in its `@EventPattern` extras.
   */
  schedule?: StreamConsumerOverrides;

  /**
   * Ordered event consumer configuration.
   *
   * Ordered events use a separate stream with Limits retention and deliver
   * messages in strict sequential order. Use `ordered:` prefix when publishing.
   *
   * @see OrderedEventOverrides
   */
  ordered?: OrderedEventOverrides;

  /**
   * Transport lifecycle hook handlers.
   * Unset hooks are silently ignored; no default logging.
   */
  hooks?: Partial<TransportHooks>;

  /**
   * Async callback invoked when an event message exhausts all delivery attempts.
   * Called before msg.term(). If it throws, the message is nak'd for retry.
   *
   * Use this to persist dead letters to an external store (DB, S3, another queue).
   * The NATS connection is available via `JETSTREAM_CONNECTION` token in forRootAsync.
   *
   * @example
   * ```typescript
   * JetstreamModule.forRootAsync({
   *   name: 'my-service',
   *   imports: [DlqModule],
   *   inject: [DlqService, JETSTREAM_CONNECTION],
   *   useFactory: (dlqService, connection) => ({
   *     servers: ['nats://localhost:4222'],
   *     onDeadLetter: async (info) => {
   *       await dlqService.persist(info);
   *     },
   *   }),
   * })
   * ```
   */
  onDeadLetter?(info: DeadLetterInfo): Promise<void>;

  /**
   * Dead-letter queue (DLQ) configuration.
   * DLQ is a separate stream used to store messages that have exhausted all delivery attempts.
   * @example
   * ```typescript
   * JetstreamModule.forRootAsync({
   *   name: 'my-service',
   *   servers: ['nats://localhost:4222'],
   *   dlq: {
   *     stream: {
   *       max_age: toNanos(30, 'days'),
   *     },
   *   },
   * })
   * ```
   */
  dlq?: DlqOptions | boolean;

  /**
   * Graceful shutdown timeout in ms.
   * Handlers exceeding this are abandoned.
   * @default {@link DEFAULT_SHUTDOWN_TIMEOUT}
   */
  shutdownTimeout?: number;

  /**
   * Handler metadata KV registry configuration.
   *
   * When any handler has `meta` in its `@EventPattern` / `@MessagePattern` extras,
   * the transport writes metadata to a NATS KV bucket at startup.
   * External services (API gateways, dashboards, CLI tools) can read or watch
   * the bucket to discover services at runtime.
   *
   * Auto-enabled when any handler has `meta`. Set to customize bucket name,
   * replicas, or TTL.
   *
   * @see MetadataRegistryOptions
   */
  metadata?: MetadataRegistryOptions;

  /**
   * Raw NATS ConnectionOptions pass-through for advanced connection config.
   * Allows setting tls, auth, reconnect behavior, maxReconnectAttempts, etc.
   * Merged with `name` and `servers`; those take precedence.
   */
  connectionOptions?: Partial<ConnectionOptions>;

  /**
   * Built-in Prometheus metrics.
   *
   * Pass `true` to enable with defaults, or a {@link MetricsConfig} object for
   * full control (custom registry, prefix, labels, polling, buckets).
   * When omitted or `false`, the metrics module is not registered and no
   * Prometheus client is imported, so there is zero overhead.
   *
   * Requires `@prometheus-io/client` or `prom-client` to be installed when
   * enabled. The service writes to that package's global `register` by
   * default, so `@willsoto/nestjs-prometheus` and other `/metrics` exporters
   * work without coordination. With both installed, `register` is required.
   *
   * @see MetricsConfig
   * @example
   * ```typescript
   * JetstreamModule.forRoot({
   *   name: 'orders',
   *   servers: ['nats://localhost:4222'],
   *   metrics: true,
   * })
   * ```
   */
  metrics?: MetricsOption;

  /**
   * OpenTelemetry integration. When omitted, sensible defaults are applied:
   * tracing is enabled, default trace kinds are emitted, only standard
   * correlation headers are captured. If no OTel SDK is registered in the
   * consuming application, all tracer calls are no-ops with no
   * runtime cost.
   *
   * Accepts a full {@link OtelOptions} object, or the boolean shorthand
   * `true` (== defaults) / `false` (== `{ enabled: false }`).
   *
   * @see OtelOptions
   */
  otel?: OtelOptions | boolean;

  /** Provisioning behavior. */
  provisioning?: ProvisioningOptions;
}

/**
 * Custom subject prefixes a target service consumes on, so a `forFeature()`
 * client publishes where that service listens.
 *
 * Mirror the `subjectPrefix` values from the target's own `forRoot()`. Kinds
 * left out use the naming convention. Broadcast is absent: it is one shared
 * stream and follows the caller's own `broadcast.subjectPrefix`.
 */
export interface TargetSubjectPrefixes {
  /** The target's `events.subjectPrefix`. */
  events?: string;

  /** The target's `ordered.subjectPrefix`. */
  ordered?: string;

  /** The target's `rpc.subjectPrefix`. */
  rpc?: string;

  /** The target's `schedule.subjectPrefix`. */
  schedule?: string;
}

/** Options for `JetstreamModule.forFeature()`. */
export interface JetstreamFeatureOptions {
  /** Target service name for subject construction. */
  name: string;

  /**
   * Connection this client publishes on.
   *
   * Defaults to the module's default connection. Inject the resulting client
   * with `getClientToken(name, connection)`.
   */
  connection?: string;

  /**
   * Override the global codec for this client.
   * Falls back to the root codec from `forRoot()` when omitted.
   */
  codec?: Codec;

  /**
   * Subject prefixes the target service consumes on, when it sets custom ones.
   *
   * Not allowed when the target is this service itself: its prefixes already
   * come from `forRoot()`.
   */
  subjectPrefix?: TargetSubjectPrefixes;
}

/**
 * Async configuration for `JetstreamModule.forRootAsync()`.
 *
 * Supports three patterns: `useFactory`, `useExisting`, `useClass`.
 */
export type JetstreamModuleAsyncOptions = {
  /** Service name, required upfront for DI token generation. */
  name: string;

  /** Additional module imports (e.g., ConfigModule). */
  imports?: ModuleMetadata['imports'];
} & (
  | {
      useFactory(
        ...args: unknown[]
      ): Promise<Omit<JetstreamModuleOptions, 'name'>> | Omit<JetstreamModuleOptions, 'name'>;
      inject?: FactoryProvider['inject'];
      useExisting?: never;
      useClass?: never;
    }
  | {
      useExisting: Type<Omit<JetstreamModuleOptions, 'name'>>;
      useFactory?: never;
      inject?: never;
      useClass?: never;
    }
  | {
      useClass: Type<Omit<JetstreamModuleOptions, 'name'>>;
      useFactory?: never;
      inject?: never;
      useExisting?: never;
    }
);
