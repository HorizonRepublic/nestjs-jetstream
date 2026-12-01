// Module
export { JetstreamModule } from './jetstream.module';

// Bootstrap
export { connectJetstreamMicroservices } from './bootstrap';

export type { JetstreamBootstrapOptions } from './bootstrap';

// Interfaces
export { ManagementMode, MessageKind, StreamKind, TransportEvent } from './interfaces';

export type { SubjectKind } from './interfaces';

export type {
  AckExtensionConfig,
  AckExtensionOptions,
  Codec,
  DeadLetterInfo,
  EntityManagement,
  JetstreamConnectionHealth,
  JetstreamConnectionOptions,
  JetstreamConsumerHealth,
  JetstreamConsumerState,
  JetstreamFeatureOptions,
  JetstreamHealthCheckOptions,
  JetstreamHealthIndicatorResult,
  JetstreamHealthStatus,
  JetstreamModuleAsyncOptions,
  JetstreamModuleOptions,
  MetadataRegistryOptions,
  OrderedEventOverrides,
  ProvisioningOptions,
  RpcConfig,
  ScheduleRecordOptions,
  StreamConfigOverrides,
  StreamConsumerOverrides,
  TargetSubjectPrefixes,
  TransportHooks,
} from './interfaces';

// Schedules
export { ScheduleChange, ScheduleOrigin } from './interfaces';

export type {
  CronAlias,
  CronExpression,
  AtSchedule,
  CronSchedule,
  IntervalSchedule,
  RecurringScheduleSpec,
  ScheduleReconcileReport,
  ScheduleHandlerOption,
  ScheduleInfo,
  ScheduleSpec,
  ClientScheduleSpec,
} from './interfaces';

export { JetstreamScheduleError, ScheduleErrorReason } from './schedule';

// Server capabilities
export { JetstreamCapabilityError } from './connection/server-capabilities';

export { CapabilityErrorReason, NatsCapability } from './connection/server-capabilities.types';

// Client
export { JetstreamClient } from './client';

export { JetstreamRecord, JetstreamRecordBuilder } from './client';

// Codec
export { JsonCodec, MsgpackCodec } from './codec';

// Context
export { RpcContext } from './context';

// Health
export { JetstreamHealthIndicator } from './health';

export {
  DeadLetterOrigin,
  JetstreamDlq,
  DlqRedriveSkipReason,
  type DeadLetterFilter,
  type DeadLetterHeaders,
  type DeadLetterRecord,
  type DlqInspectOptions,
  type DlqPurgeAllOptions,
  type DlqPurgeOptions,
  type DlqPurgeReport,
  type DlqRedriveOptions,
  type DlqScopeOptions,
  type DlqRedriveReport,
  type DlqRedriveSkip,
} from './dlq';

// Constants (selective: only what users need)
export {
  streamName,
  buildSubject,
  buildBroadcastSubject,
  consumerName,
  internalName,
  getClientToken,
  isCoreRpcMode,
  isJetStreamRpcMode,
  JetstreamHeader,
  JetstreamDlqHeader,
  dlqStreamName,
  STREAM_OWNER_METADATA_KEY,
  JETSTREAM_CODEC,
  JETSTREAM_CONNECTION,
  JETSTREAM_CONNECTIONS,
  JETSTREAM_OPTIONS,
  PatternPrefix,
  toNanos,
  metadataKey,
  RESERVED_HEADERS,
  // Default configs: composable building blocks for custom overrides
  DEFAULT_EVENT_STREAM_CONFIG,
  DEFAULT_COMMAND_STREAM_CONFIG,
  DEFAULT_BROADCAST_STREAM_CONFIG,
  DEFAULT_SCHEDULE_STREAM_CONFIG,
  DEFAULT_ORDERED_STREAM_CONFIG,
  DEFAULT_DLQ_STREAM_CONFIG,
  DEFAULT_EVENT_CONSUMER_CONFIG,
  DEFAULT_COMMAND_CONSUMER_CONFIG,
  DEFAULT_BROADCAST_CONSUMER_CONFIG,
  DEFAULT_SCHEDULE_CONSUMER_CONFIG,
  DEFAULT_RETRY_DELAYS_MS,
  DEFAULT_CONNECTION_OPTIONS,
  // Default timeouts and metadata-registry settings
  DEFAULT_RPC_TIMEOUT,
  DEFAULT_JETSTREAM_RPC_TIMEOUT,
  DEFAULT_SHUTDOWN_TIMEOUT,
  DEFAULT_METADATA_BUCKET,
  DEFAULT_METADATA_REPLICAS,
  DEFAULT_METADATA_HISTORY,
  DEFAULT_METADATA_TTL,
  MIN_METADATA_TTL,
} from './jetstream.constants';

export { DEFAULT_MAX_ACK_EXTENSION_MS } from './utils/ack-extension';

// Error codes
export { NatsErrorCode } from './server/infrastructure/nats-error-codes';

export { JetstreamProvisioningError } from './server/infrastructure/provisioning-error';

export { ProvisioningErrorReason } from './server/infrastructure/provisioning-error.types';

// Typed errors
export {
  BindingErrorReason,
  ConfigErrorReason,
  ConnectionErrorReason,
  DeliveryErrorReason,
  isJetstreamError,
  JetstreamBindingError,
  JetstreamConfigError,
  JetstreamConnectionError,
  JetstreamDeliveryError,
  JetstreamBaseError,
  JetstreamMigrationError,
  JetstreamPublishError,
  JetstreamRecordError,
  JetstreamRpcError,
  MigrationErrorReason,
  PublishErrorReason,
  RecordErrorReason,
  RpcErrorReason,
} from './errors';

export type { JetstreamErrorLike, JetstreamErrorReason } from './errors';

// Server (for advanced use cases)
export { JetstreamConnection, JetstreamStrategy } from './server';

// Prometheus metrics
export type { HistogramBuckets, MetricsConfig, MetricsOption } from './metrics/metrics.config';

// OpenTelemetry integration
export {
  ConsumeKind,
  DEFAULT_CAPTURE_BODY_MAX_BYTES,
  DEFAULT_CAPTURE_HEADERS,
  DEFAULT_TRACES,
  JetstreamTrace,
  PublishKind,
  TRACER_NAME,
} from './otel';

export type {
  CaptureBodyOptions,
  ConsumeSourceMsg,
  ErrorClassification,
  HandlerMetadata,
  JetstreamConsumeContext,
  JetstreamPublishContext,
  JetstreamResponseContext,
  OtelOptions,
  ServerEndpoint,
} from './otel';
