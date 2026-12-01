import { Logger } from '@nestjs/common';

import type { ConsumeOptions, ConsumerInfo } from '@nats-io/jetstream';

import { StreamKind } from '../interfaces';
import type {
  Codec,
  DeadLetterConfig,
  EventProcessingConfig,
  ResolvedConnectionOptions,
  RpcRouterOptions,
} from '../interfaces';
import { deriveOtelAttrs, withSelfHealingSpan } from '../otel';
import { ScheduleReconciler } from '../schedule/schedule-reconciler';
import { ScheduleStore } from '../schedule/schedule-store';
import { ScheduleWriter } from '../schedule/schedule-writer';
import {
  ConsumerProvider,
  CoreRpcServer,
  EventRouter,
  JetstreamStrategy,
  MessageProvider,
  MetadataProvider,
  PatternRegistry,
  RpcRouter,
  StreamProvider,
  type ConsumerRecoveryFn,
} from '../server';
import { isDlqEnabled } from '../server/infrastructure/dlq-options';
import { InfrastructureBinder } from '../server/infrastructure/infrastructure-binder';
import { NameResolver } from '../server/infrastructure/name-resolver';
import { warnIfManualWithDestructive } from '../server/infrastructure/provisioning-warnings';
import { ConnectionProvider } from './connection.provider';
import type {
  ConnectionBinding,
  ConnectionScope,
  ConnectionSharedContext,
} from './connection.types';

const buildConsumeOptions = (
  options: ResolvedConnectionOptions,
): Map<StreamKind, Partial<ConsumeOptions>> => {
  const map = new Map<StreamKind, Partial<ConsumeOptions>>();

  if (options.events?.consume) map.set(StreamKind.Event, options.events.consume);
  if (options.broadcast?.consume) map.set(StreamKind.Broadcast, options.broadcast.consume);
  if (options.schedule?.consume) map.set(StreamKind.Schedule, options.schedule.consume);
  if (options.rpc?.mode === 'jetstream' && options.rpc.consume) {
    map.set(StreamKind.Command, options.rpc.consume);
  }

  return map;
};

const buildProcessingConfig = (options: ResolvedConnectionOptions): EventProcessingConfig => ({
  events: {
    concurrency: options.events?.concurrency,
    ackExtension: options.events?.ackExtension,
    retry: options.events?.retry,
  },
  broadcast: {
    concurrency: options.broadcast?.concurrency,
    ackExtension: options.broadcast?.ackExtension,
    retry: options.broadcast?.retry,
  },
  schedule: {
    concurrency: options.schedule?.concurrency,
    ackExtension: options.schedule?.ackExtension,
    retry: options.schedule?.retry,
  },
});

const buildRpcRouterOptions = (
  options: ResolvedConnectionOptions,
): RpcRouterOptions | undefined => {
  if (options.rpc?.mode !== 'jetstream') return undefined;

  return {
    timeout: options.rpc.timeout,
    concurrency: options.rpc.concurrency,
    ackExtension: options.rpc.ackExtension,
  };
};

/**
 * Build every component one named connection owns.
 *
 * @param options Options for this connection after the root merge.
 * @param shared Application-wide components (event bus, root codec).
 * @param binding Handler-routing context; omitted for single-connection setups.
 */
export const createConnectionScope = (
  options: ResolvedConnectionOptions,
  shared: ConnectionSharedContext,
  binding?: ConnectionBinding | undefined,
): ConnectionScope => {
  const logger = new Logger('Jetstream:Module');
  const { rootCodec } = shared;
  // Single-connection applications keep the untagged bus, so their hook
  // payloads stay byte-for-byte what they were.
  const eventBus =
    binding && binding.known.size > 1
      ? shared.eventBus.forConnection(options.connectionName)
      : shared.eventBus;

  const codec: Codec = options.codec ?? rootCodec;
  const connection = new ConnectionProvider(options, eventBus);

  warnIfManualWithDestructive(options, logger);

  const names = new NameResolver(options);
  const ackWaitMap = new Map<StreamKind, number>();

  if (options.publisherOnly === true) {
    return {
      name: options.connectionName,
      critical: options.critical,
      options,
      connection,
      codec,
      names,
      patterns: null,
      binder: null,
      streams: null,
      consumers: null,
      messages: null,
      eventRouter: null,
      rpcRouter: null,
      coreRpc: null,
      metadata: null,
      strategy: null,
      ackWaitMap,
    };
  }

  const patterns = new PatternRegistry(options, names);
  const binder = new InfrastructureBinder(options, names, patterns);
  const streams = new StreamProvider(options, connection, names, binder);
  const consumers = new ConsumerProvider(options, connection, streams, patterns, names, binder);

  const {
    otel,
    serverEndpoint: otelEndpoint,
    serviceName: otelServiceName,
  } = deriveOtelAttrs(options);

  // Recreates the consumer when self-healing hits "consumer not found".
  const consumerRecoveryFn: ConsumerRecoveryFn = async (
    kind: StreamKind,
    lastKnown?: ConsumerInfo | undefined,
  ): Promise<ConsumerInfo> => {
    const info = await withSelfHealingSpan(
      otel,
      {
        serviceName: otelServiceName,
        endpoint: otelEndpoint,
        consumer: consumers.getConsumerName(kind),
        stream: streams.getStreamName(kind),
        reason: 'consumer not found',
      },
      async () => {
        const jsm = await connection.getJetStreamManager();

        return consumers.recoverConsumer(jsm, kind, lastKnown);
      },
    );

    // Another replica may have recreated it with a different config.
    if (info.config.ack_wait) ackWaitMap.set(kind, info.config.ack_wait);
    eventRouter.refreshMaxDeliver(info);

    return info;
  };

  const messages = new MessageProvider(
    connection,
    eventBus,
    buildConsumeOptions(options),
    consumerRecoveryFn,
  );

  // Dead-letter detection is needed for both capture mechanisms:
  // the DLQ stream (options.dlq) and the onDeadLetter callback.
  const deadLetterConfig: DeadLetterConfig | undefined =
    options.onDeadLetter || isDlqEnabled(options)
      ? { maxDeliverByStream: new Map(), onDeadLetter: options.onDeadLetter }
      : undefined;

  const scheduleStore = new ScheduleStore(
    connection,
    names.streamName(StreamKind.Schedule),
    names.schedulePrefix(StreamKind.Schedule),
  );

  const eventRouter = new EventRouter(
    messages,
    patterns,
    codec,
    eventBus,
    deadLetterConfig,
    buildProcessingConfig(options),
    ackWaitMap,
    connection,
    options,
    names,
    scheduleStore,
  );

  const rpcRouter = new RpcRouter(
    messages,
    patterns,
    connection,
    codec,
    eventBus,
    buildRpcRouterOptions(options),
    ackWaitMap,
    options,
    eventRouter.finalDeliveries,
    (msg) => eventRouter.isFinalDelivery(msg),
  );

  const coreRpc = new CoreRpcServer(options, connection, patterns, codec, eventBus, names);
  const metadata = new MetadataProvider(options, connection);

  const scheduleReconciler = new ScheduleReconciler(
    new ScheduleWriter(scheduleStore, codec),
    scheduleStore,
    names.subjects,
    async () => connection.getCapabilities(),
    eventBus,
  );

  const strategy = new JetstreamStrategy(
    options,
    connection,
    patterns,
    streams,
    consumers,
    messages,
    eventRouter,
    rpcRouter,
    coreRpc,
    ackWaitMap,
    metadata,
    binding,
    scheduleReconciler,
  );

  return {
    name: options.connectionName,
    critical: options.critical,
    options,
    connection,
    codec,
    names,
    patterns,
    binder,
    streams,
    consumers,
    messages,
    eventRouter,
    rpcRouter,
    coreRpc,
    metadata,
    strategy,
    ackWaitMap,
  };
};
