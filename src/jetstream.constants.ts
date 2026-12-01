import {
  AckPolicy,
  DeliverPolicy,
  DiscardPolicy,
  ReplayPolicy,
  RetentionPolicy,
  StorageType,
  StoreCompression,
} from '@nats-io/jetstream';
import type { ConsumerConfig, StreamConfig } from '@nats-io/jetstream';

import { StreamKind } from './interfaces';
import type { JetStreamRpcConfig, RpcConfig, SubjectKind } from './interfaces';

/** Token for the resolved JetstreamModuleOptions. */
export const JETSTREAM_OPTIONS: unique symbol = Symbol('JETSTREAM_OPTIONS');

/** Token for the shared ConnectionProvider instance (the default connection). */
export const JETSTREAM_CONNECTION: unique symbol = Symbol('JETSTREAM_CONNECTION');

/** Token for the ConnectionRegistry holding every named connection. */
export const JETSTREAM_CONNECTIONS: unique symbol = Symbol('JETSTREAM_CONNECTIONS');

/**
 * Stream metadata key recording which service and connection provisioned a stream.
 *
 * Value format is `{service}:{connection}`. Two connections of one service that
 * resolve the same stream name are pointing at the same cluster, which would
 * silently overwrite each other's configuration.
 */
export const STREAM_OWNER_METADATA_KEY = 'nestjs-jetstream-owner';

/** Token for the global Codec instance. */
export const JETSTREAM_CODEC: unique symbol = Symbol('JETSTREAM_CODEC');

/**
 * Token for the EventBus instance.
 *
 * @internal Reserved for the library's own DI wiring. Not part of the
 * public API; user code should register hooks via `forRoot({ hooks })`
 * instead of injecting the bus directly.
 */
export const JETSTREAM_EVENT_BUS: unique symbol = Symbol('JETSTREAM_EVENT_BUS');

/**
 * Generate the injection token for a `forFeature()` client.
 *
 * Use with `@Inject()` to inject the client created by `JetstreamModule.forFeature()`.
 * Omitting `connection` yields the bare service name, the token shape used before
 * named connections existed.
 *
 * @param name - The service name passed to `forFeature({ name })`.
 * @param connection - The connection passed to `forFeature({ connection })`; omit for the default.
 * @returns The DI token string.
 *
 * @example
 * ```typescript
 * @Inject(getClientToken('orders'))
 * private readonly ordersClient: JetstreamClient;
 *
 * @Inject(getClientToken('orders', 'analytics'))
 * private readonly analyticsOrdersClient: JetstreamClient;
 * ```
 */
export const getClientToken = (name: string, connection?: string): string =>
  connection === undefined ? name : `${connection}::${name}`;

const KB = 1024;
const MB = 1024 * KB;
const GB = 1024 * MB;

/** Supported time units for {@link toNanos}. */
type TimeUnit = 'ms' | 'seconds' | 'minutes' | 'hours' | 'days';

const NANOS_PER: Record<TimeUnit, number> = {
  ms: 1_000_000,
  seconds: 1_000_000_000,
  minutes: 60_000_000_000,
  hours: 3_600_000_000_000,
  days: 86_400_000_000_000,
};

/**
 * Convert a human-readable duration to nanoseconds (NATS JetStream format).
 *
 * @param value - Numeric duration value.
 * @param unit - Time unit to convert from.
 * @returns Duration in nanoseconds.
 *
 * @example
 * ```typescript
 * { ack_wait: toNanos(30, 'seconds') }
 * { max_age: toNanos(7, 'days') }
 * { duplicate_window: toNanos(2, 'minutes') }
 * ```
 */
export const toNanos = (value: number, unit: TimeUnit): number => value * NANOS_PER[unit];

/**
 * Base stream config. `discard: New` makes a full stream reject the publish
 * instead of evicting the oldest message, which for a workqueue is one nobody
 * consumed yet; rolling-window and schedule streams override it.
 */
const baseStreamConfig: Partial<StreamConfig> = {
  retention: RetentionPolicy.Workqueue,
  storage: StorageType.File,
  num_replicas: 1,
  discard: DiscardPolicy.New,
  allow_direct: true,
  compression: StoreCompression.S2,
};

/** Default config for workqueue event streams. */
export const DEFAULT_EVENT_STREAM_CONFIG: Partial<StreamConfig> = {
  ...baseStreamConfig,
  allow_rollup_hdrs: true,
  max_consumers: 100,
  max_msg_size: MB,
  max_msgs_per_subject: 100_000,
  discard_new_per_subject: true,
  max_msgs: 1_000_000,
  max_bytes: 512 * MB,
  max_age: toNanos(7, 'days'),
  duplicate_window: toNanos(2, 'minutes'),
};

/**
 * Default config for the schedule stream, which holds recurring schedule holders
 * and their ticks.
 *
 * `max_age: 0` because an aged-out holder silently stops its schedule. Ticks
 * expire through their own TTL instead, so the stream stays small. `discard`
 * stays `Old`: NATS refuses `discard: New` on a stream with message schedules.
 */
export const DEFAULT_SCHEDULE_STREAM_CONFIG: Partial<StreamConfig> = {
  ...baseStreamConfig,
  discard: DiscardPolicy.Old,
  allow_rollup_hdrs: true,
  allow_msg_schedules: true,
  allow_msg_ttl: true,
  max_consumers: 100,
  max_msg_size: MB,
  max_bytes: 64 * MB,
  max_age: 0,
  duplicate_window: toNanos(2, 'minutes'),
};

/** Default config for RPC command streams (jetstream mode only). */
export const DEFAULT_COMMAND_STREAM_CONFIG: Partial<StreamConfig> = {
  ...baseStreamConfig,
  allow_rollup_hdrs: false,
  max_consumers: 50,
  max_msg_size: MB,
  max_msgs_per_subject: 10_000,
  discard_new_per_subject: true,
  max_msgs: 100_000,
  max_bytes: 64 * MB,
  max_age: toNanos(3, 'minutes'),
  duplicate_window: toNanos(30, 'seconds'),
};

/** Default config for broadcast event streams: a rolling window, so the oldest message goes first. */
export const DEFAULT_BROADCAST_STREAM_CONFIG: Partial<StreamConfig> = {
  ...baseStreamConfig,
  retention: RetentionPolicy.Limits,
  discard: DiscardPolicy.Old,
  allow_rollup_hdrs: true,
  max_consumers: 200,
  max_msg_size: MB,
  max_msgs_per_subject: 50_000,
  max_msgs: 500_000,
  max_bytes: 256 * MB,
  max_age: toNanos(1, 'hours'),
  duplicate_window: toNanos(2, 'minutes'),
};

/** Default config for ordered event streams: a rolling window, so the oldest message goes first. */
export const DEFAULT_ORDERED_STREAM_CONFIG: Partial<StreamConfig> = {
  ...baseStreamConfig,
  retention: RetentionPolicy.Limits,
  discard: DiscardPolicy.Old,
  allow_rollup_hdrs: false,
  max_consumers: 100,
  max_msg_size: MB,
  max_msgs_per_subject: 500_000,
  max_msgs: 5_000_000,
  max_bytes: GB,
  max_age: toNanos(1, 'days'),
  duplicate_window: toNanos(2, 'minutes'),
};

/**
 * Default config for dead-letter queue (DLQ) streams. Every dead letter shares
 * one subject, so a per-subject limit would cap the whole stream below `max_msgs`.
 */
export const DEFAULT_DLQ_STREAM_CONFIG: Partial<StreamConfig> = {
  ...baseStreamConfig,
  retention: RetentionPolicy.Limits,
  allow_rollup_hdrs: false,
  max_consumers: 100,
  max_msg_size: MB,
  max_msgs_per_subject: -1,
  max_msgs: 500_000,
  max_bytes: 256 * MB,
  max_age: toNanos(30, 'days'),
  duplicate_window: toNanos(2, 'minutes'),
};

/**
 * Delay before each redelivery, in milliseconds. Index 0 is the first retry.
 * Together they span about 100s, enough for a database failover or a restarting
 * dependency to clear before the message is dead-lettered. A delayed message
 * keeps its `max_ack_pending` slot until it is redelivered.
 *
 * Applied client-side through `nak(delay)`. Never mirror this into a consumer's
 * `backoff`: JetStream overwrites `ack_wait` with the first backoff entry, which
 * would cut the ack deadline to 2s and redeliver while the handler still runs.
 */
export const DEFAULT_RETRY_DELAYS_MS: readonly number[] = [2_000, 10_000, 30_000, 60_000];

/** Default config for workqueue event consumers. */
export const DEFAULT_EVENT_CONSUMER_CONFIG: Partial<ConsumerConfig> = {
  ack_wait: toNanos(10, 'seconds'),
  max_deliver: 5,
  max_ack_pending: 100,
  ack_policy: AckPolicy.Explicit,
  deliver_policy: DeliverPolicy.All,
  replay_policy: ReplayPolicy.Instant,
};

/** Default config for RPC command consumers (jetstream mode only). */
export const DEFAULT_COMMAND_CONSUMER_CONFIG: Partial<ConsumerConfig> = {
  ack_wait: toNanos(5, 'minutes'),
  max_deliver: 1,
  max_ack_pending: 100,
  ack_policy: AckPolicy.Explicit,
  deliver_policy: DeliverPolicy.All,
  replay_policy: ReplayPolicy.Instant,
};

/** Default config for schedule tick consumers. */
export const DEFAULT_SCHEDULE_CONSUMER_CONFIG: Partial<ConsumerConfig> = {
  ack_wait: toNanos(10, 'seconds'),
  max_deliver: 5,
  max_ack_pending: 100,
  ack_policy: AckPolicy.Explicit,
  deliver_policy: DeliverPolicy.All,
  replay_policy: ReplayPolicy.Instant,
};

/** Default config for broadcast event consumers. */
export const DEFAULT_BROADCAST_CONSUMER_CONFIG: Partial<ConsumerConfig> = {
  ack_wait: toNanos(10, 'seconds'),
  max_deliver: 5,
  max_ack_pending: 100,
  ack_policy: AckPolicy.Explicit,
  deliver_policy: DeliverPolicy.All,
  replay_policy: ReplayPolicy.Instant,
};

/** Default RPC timeout for Core mode (30 seconds). */
export const DEFAULT_RPC_TIMEOUT = 30_000;

/** Default RPC timeout for JetStream mode (3 minutes). */
export const DEFAULT_JETSTREAM_RPC_TIMEOUT = 180_000;

/** Default graceful shutdown timeout (10 seconds). */
export const DEFAULT_SHUTDOWN_TIMEOUT = 10_000;

/** Delay of the nak that hands a message back while every handler slot is hung. */
export const STALL_HAND_BACK_DELAY_MS = 2_000;

/** Longest delay `setTimeout` holds; a longer one overflows and fires at once. */
export const MAX_TIMER_DELAY_MS = 2_147_483_647;

/** Default KV bucket name for handler metadata. */
export const DEFAULT_METADATA_BUCKET = 'handler_registry';

/** Default number of KV bucket replicas. */
export const DEFAULT_METADATA_REPLICAS = 1;

/** Default KV bucket history depth (latest value only). */
export const DEFAULT_METADATA_HISTORY = 1;

/** Default KV bucket TTL in milliseconds (entries expire unless refreshed). */
export const DEFAULT_METADATA_TTL = 30_000;

/** Minimum allowed metadata TTL in milliseconds. Prevents tight heartbeat loops. */
export const MIN_METADATA_TTL = 5_000;

/**
 * Build a KV key for a handler's metadata entry.
 *
 * @param serviceName - Service name from `forRoot({ name })`.
 * @param kind - Handler's stream kind ({@link StreamKind}).
 * @param pattern - The message pattern (e.g. `'order.created'`).
 * Escapes `=`, `*`, and `>` as `=3d`, `=2a`, and `=3e` for literal KV writes.
 * @returns KV key (e.g. `orders.ev.order.created`).
 */
export const metadataKey = (serviceName: string, kind: StreamKind, pattern: string): string =>
  `${serviceName}.${kind}.${pattern.replace(/[=*>]/g, (char) => `=${char.charCodeAt(0).toString(16)}`)}`;

/**
 * NATS headers managed by the transport.
 *
 * These headers are set automatically on outbound messages.
 * Some are reserved ({@link RESERVED_HEADERS}) and cannot be overwritten
 * via `JetstreamRecordBuilder.setHeader()`.
 */
export enum JetstreamHeader {
  /** Unique ID linking an RPC request to its response. */
  CorrelationId = 'x-correlation-id',
  /** Inbox subject where the RPC response should be published. */
  ReplyTo = 'x-reply-to',
  /** Original subject the message was published to. */
  Subject = 'x-subject',
  /** Internal name of the service that sent the message. */
  CallerName = 'x-caller-name',
  /** Set to `'true'` on error responses so the client can distinguish success from failure. */
  Error = 'x-error',
  /** Hash of a schedule definition, stored on its holder to skip unchanged rewrites. */
  ScheduleHash = 'x-schedule-hash',
  /** Handler pattern a schedule's ticks are delivered to, stored on its holder. */
  SchedulePattern = 'x-schedule-pattern',
}

/** Headers the transport attaches to a message when it is routed to the DLQ. */
export enum JetstreamDlqHeader {
  /** Reason the message was sent to the DLQ: the last handler error message. */
  DeadLetterReason = 'x-dead-letter-reason',
  /** Original NATS subject the message was originally published to */
  OriginalSubject = 'x-original-subject',
  /** Source stream name */
  OriginalStream = 'x-original-stream',
  /** ISO timestamp of when the message was moved to DLQ */
  FailedAt = 'x-failed-at',
  /** Number of times the message has been delivered */
  DeliveryCount = 'x-delivery-count',
  /** How many times the message was redriven from the DLQ; carried over when it fails again */
  RedriveCount = 'x-redrive-count',
}

/** Set of header names that are reserved and cannot be set by users. */
export const RESERVED_HEADERS: ReadonlySet<string> = new Set<string>([
  JetstreamHeader.CorrelationId,
  JetstreamHeader.ReplyTo,
  JetstreamHeader.Error,
  JetstreamHeader.ScheduleHash,
  JetstreamHeader.SchedulePattern,
  JetstreamDlqHeader.RedriveCount,
]);

/**
 * Lowercase prefix of NATS server control headers (Nats-Msg-Id, Nats-TTL,
 * Nats-Rollup, Nats-Schedule-*, Nats-Batch-*). These drive server-side
 * behavior (a stray Nats-Rollup purges every pending message on the
 * subject), so they are managed exclusively through builder APIs.
 */
export const NATS_CONTROL_HEADER_PREFIX = 'nats-';

/**
 * Lowercase prefix of the optimistic concurrency headers (Nats-Expected-Stream,
 * Nats-Expected-Last-Sequence, Nats-Expected-Last-Subject-Sequence,
 * Nats-Expected-Last-Msg-Id). They only make the server refuse a publish
 * whose precondition fails, so a caller may set them.
 */
export const NATS_EXPECTED_HEADER_PREFIX = 'nats-expected-';

/**
 * Build the internal service name with microservice suffix.
 *
 * @param name - Service name from `forRoot({ name })`.
 * @returns `{name}__microservice`
 */
export const internalName = (name: string): string => `${name}__microservice`;

/**
 * Build the subject prefix for a service-scoped subject kind.
 *
 * @param serviceName - Target service name.
 * @param kind - Subject kind (see {@link SubjectKind}).
 * @returns `{serviceName}__microservice.{kind}.`
 */
export const subjectPrefix = (serviceName: string, kind: SubjectKind): string =>
  `${internalName(serviceName)}.${kind}.`;

/**
 * Build a fully-qualified NATS subject by appending the pattern to the subject prefix.
 *
 * @param serviceName - Target service name.
 * @param kind - Subject kind (see {@link SubjectKind}).
 * @param pattern - The message pattern (e.g. `'user.created'`).
 * @returns `{serviceName}__microservice.{kind}.{pattern}`
 */
export const buildSubject = (serviceName: string, kind: SubjectKind, pattern: string): string =>
  `${subjectPrefix(serviceName, kind)}${pattern}`;

/** Broadcast subjects are not scoped to a service and always share this prefix. */
export const BROADCAST_SUBJECT_PREFIX = 'broadcast.';

/** Subject segment that namespaces schedule-holder messages away from consumer filters. */
export const SCHEDULE_SEGMENT = '_sch.';

/** Namespace of the recurring schedule holders inside a schedule stream. */
export const SCHEDULE_HOLDER_SEGMENT = '_cron.';

/**
 * Build a broadcast subject.
 *
 * @param pattern - The message pattern (e.g. `'config.updated'`).
 * @returns `broadcast.{pattern}`
 */
export const buildBroadcastSubject = (pattern: string): string =>
  `${BROADCAST_SUBJECT_PREFIX}${pattern}`;

/**
 * Build the JetStream stream name for a given service and kind.
 *
 * @param serviceName - Service name from `forRoot({ name })`.
 * @param kind - Stream kind ({@link StreamKind}).
 * @returns Stream name (e.g. `orders__microservice_ev-stream` or `broadcast-stream`).
 */
export const streamName = (serviceName: string, kind: StreamKind): string => {
  if (kind === StreamKind.Broadcast) return 'broadcast-stream';
  return `${internalName(serviceName)}_${kind}-stream`;
};

/**
 * Build the JetStream dead-letter queue stream name for a given service.
 *
 * @param serviceName - Service name from `forRoot({ name })`.
 * @returns DLQ Stream name (e.g. `orders__microservice_dlq-stream`).
 */
export const dlqStreamName = (serviceName: string): string => {
  return `${internalName(serviceName)}_dlq-stream`;
};

/**
 * Build the JetStream consumer name for a given service and kind.
 *
 * @param serviceName - Service name from `forRoot({ name })`.
 * @param kind - Stream kind ({@link StreamKind}).
 * @returns Consumer name (e.g. `orders__microservice_ev-consumer`).
 */
export const consumerName = (serviceName: string, kind: StreamKind): string => {
  if (kind === StreamKind.Broadcast) return `${internalName(serviceName)}_broadcast-consumer`;
  return `${internalName(serviceName)}_${kind}-consumer`;
};

/**
 * Prefixes used in event patterns to route to specific stream types.
 * Applied by the user when emitting events (e.g. `client.emit('broadcast:config.updated', data)`).
 */
export enum PatternPrefix {
  /** Route to the shared broadcast stream. */
  Broadcast = 'broadcast:',
  /** Route to the ordered stream. */
  Ordered = 'ordered:',
}

/** Check if the RPC config specifies JetStream mode. */
export const isJetStreamRpcMode = (rpc: RpcConfig | undefined): rpc is JetStreamRpcConfig =>
  rpc?.mode === 'jetstream';

/** Check if the RPC config specifies Core mode (default). */
export const isCoreRpcMode = (rpc: RpcConfig | undefined): boolean => !rpc || rpc.mode === 'core';
