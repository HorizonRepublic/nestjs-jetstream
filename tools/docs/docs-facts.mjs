import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { tsImport } from 'tsx/esm/api';
import { parse as parseYaml } from 'yaml';

import { projectLinks } from './project-links.mjs';

/** `{{namespace.key}}`, never a GitHub `${{ expression }}`, with or without spaces. */
const TOKEN = /(?<!\$)\{\{([a-z]\w*(?:\.\w+)+)\}\}/g;

/** Oldest NATS server the transport supports; no code path encodes it. */
const NATS_MIN = '2.10';

const UNITS_MS = [
  [86_400_000, 'day', 'days'],
  [3_600_000, 'hour', 'hours'],
  [60_000, 'minute', 'minutes'],
  [1_000, 'second', 'seconds'],
  [1, 'ms', 'ms'],
];

const UNITS_BYTES = [
  [1_073_741_824, 'GB'],
  [1_048_576, 'MB'],
  [1_024, 'KB'],
];

/** Peer dependencies the docs name, by fact key. */
const PEERS = {
  msgpackr: 'msgpackr',
  promClient: 'prom-client',
  prometheusClient: '@prometheus-io/client',
  otelApi: '@opentelemetry/api',
  reflectMetadata: 'reflect-metadata',
  rxjs: 'rxjs',
};

/**
 * Facts the docs state, each read from its single source, and the renderer
 * that puts them into `{{namespace.key}}` tokens.
 */
export class DocsFacts {
  /** @param {ReadonlyMap<string, string>} facts */
  constructor(facts) {
    this.facts = facts;
  }

  /** @param {string} rootDir repository root */
  static async load(rootDir) {
    const pkg = DocsFacts.readJson(rootDir, 'package.json');
    const links = projectLinks(pkg);
    const ci = DocsFacts.readYaml(rootDir, '.github/workflows/coverage.yml');
    const compose = DocsFacts.readYaml(rootDir, 'docker-compose.yaml');
    const image = String(compose.services.nats.image);
    const version = image.slice(image.indexOf(':') + 1);
    const facts = new Map([
      ['node.min', DocsFacts.leadingVersion(pkg.engines.node, 1)],
      ['node.dev', DocsFacts.leadingVersion(pkg.devEngines.runtime.version, 2)],
      ['node.ci', DocsFacts.leadingVersion(DocsFacts.readText(rootDir, '.nvmrc'), 1)],
      ['node.compat', DocsFacts.list(ci.jobs['node-compat'].strategy.matrix.node.map(String))],
      ['pnpm.version', pkg.packageManager.slice(pkg.packageManager.indexOf('@') + 1)],
      ['package.name', links.packageName],
      ['site.url', links.siteUrl],
      ['repo.url', links.repoUrl],
      ['npm.url', links.npmUrl],
      ['nestjs.peer', pkg.peerDependencies['@nestjs/core']],
      [
        'nestjs.majors',
        DocsFacts.list(
          [...pkg.peerDependencies['@nestjs/core'].matchAll(/\^(\d+)/g)].map(([, major]) => major),
        ),
      ],
      ['nestjs.dev', DocsFacts.leadingVersion(pkg.devDependencies['@nestjs/core'], 2)],
      [
        'nestjs.compat',
        DocsFacts.list(ci.jobs['nestjs-compat'].strategy.matrix.nestjs.map(String)),
      ],
      ...Object.entries(PEERS).map(([key, name]) => [`peer.${key}`, pkg.peerDependencies[name]]),
      ['nats.min', NATS_MIN],
      ['nats.image', image],
      ['nats.version', version],
      ['nats.minor', DocsFacts.leadingVersion(version, 2)],
      ...(await DocsFacts.capabilityFacts(rootDir)),
      ...(await DocsFacts.defaultFacts(rootDir)),
    ]);

    return new DocsFacts(facts);
  }

  /** A whole retry curve: exact when short, rounded to tens of seconds otherwise. @param {number} ms */
  static span(ms) {
    return ms < 10_000 ? DocsFacts.duration(ms) : `about ${Math.round(ms / 10_000) * 10} seconds`;
  }

  /** @param {number} ms */
  static duration(ms) {
    if (ms === 0) return '0 seconds';

    const [unit, one, many] = UNITS_MS.find(([size]) => ms % size === 0) ?? UNITS_MS.at(-1);
    const value = ms / unit;

    return `${value} ${value === 1 ? one : many}`;
  }

  /** @param {number} ms */
  static seconds(ms) {
    return String(ms / 1_000);
  }

  /** @param {number} bytes */
  static bytes(bytes) {
    const [unit, label] = UNITS_BYTES.find(([size]) => bytes >= size) ?? [1, 'B'];

    return `${Number((bytes / unit).toFixed(2))} ${label}`;
  }

  /** @param {number} n */
  static count(n) {
    return n.toLocaleString('en-US');
  }

  /** @param {readonly string[]} items */
  static list(items) {
    if (items.length <= 1) return items.join('');

    return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
  }

  /** @param {string} key */
  get(key) {
    const value = this.facts.get(key);

    if (value === undefined) throw new Error(`Unknown docs fact "${key}"`);

    return value;
  }

  entries() {
    return this.facts;
  }

  /**
   * @param {string} content
   * @param {string} [source] file the content came from, for the error message
   */
  render(content, source = 'unknown source') {
    return content.replace(TOKEN, (token, key) => {
      const value = this.facts.get(key);

      if (value === undefined) throw new Error(`Unknown docs fact ${token} in ${source}`);

      return value;
    });
  }

  /** @param {string} rootDir @param {string} path */
  static async module(rootDir, path) {
    return tsImport(pathToFileURL(join(rootDir, path)).href, import.meta.url);
  }

  /** @param {number} nanos */
  static nanosDuration(nanos) {
    return DocsFacts.duration(nanos / 1_000_000);
  }

  /** @param {number | undefined} n */
  static limit(n) {
    return n === undefined || n === -1 || n === 0 ? 'unlimited' : DocsFacts.count(n);
  }

  /** @param {string} word */
  static capitalize(word) {
    return word.charAt(0).toUpperCase() + word.slice(1);
  }

  /** @param {string} rootDir */
  static async defaultFacts(rootDir) {
    const c = await DocsFacts.module(rootDir, 'src/jetstream.constants.ts');
    const { DEFAULT_MAX_ACK_EXTENSION_MS } = await DocsFacts.module(
      rootDir,
      'src/utils/ack-extension.ts',
    );
    const { DRAIN_RESERVE_MAX_MS } = await DocsFacts.module(
      rootDir,
      'src/shutdown/shutdown.manager.ts',
    );
    const flow = await DocsFacts.module(rootDir, 'src/server/infrastructure/message.provider.ts');
    const { RETRY_MAX_DELAY_MS } = await DocsFacts.module(rootDir, 'src/server/strategy.ts');
    const { DLQ_PUBLISH_ATTEMPTS } = await DocsFacts.module(
      rootDir,
      'src/server/routing/dead-letter-capture.ts',
    );
    const migration = await DocsFacts.module(
      rootDir,
      'src/server/infrastructure/stream-migration.ts',
    );
    const health = await DocsFacts.module(rootDir, 'src/health/jetstream.health-indicator.ts');
    const otel = await DocsFacts.module(rootDir, 'src/otel/config.ts');
    const { DEFAULT_TRACES, JetstreamTrace } = await DocsFacts.module(
      rootDir,
      'src/otel/trace-kinds.ts',
    );
    const metrics = await DocsFacts.module(rootDir, 'src/metrics/metrics.constants.ts');
    const retry = c.DEFAULT_RETRY_DELAYS_MS;
    const retrySpan = retry.reduce((sum, ms) => sum + ms, 0);
    const traceName = (value) => Object.entries(JetstreamTrace).find(([, v]) => v === value)?.[0];
    const streams = {
      event: c.DEFAULT_EVENT_STREAM_CONFIG,
      command: c.DEFAULT_COMMAND_STREAM_CONFIG,
      broadcast: c.DEFAULT_BROADCAST_STREAM_CONFIG,
      ordered: c.DEFAULT_ORDERED_STREAM_CONFIG,
      schedule: c.DEFAULT_SCHEDULE_STREAM_CONFIG,
      dlq: c.DEFAULT_DLQ_STREAM_CONFIG,
    };
    const streamFacts = Object.entries(streams).flatMap(([kind, config]) =>
      [
        ['maxAge', config.max_age === 0 ? 'none' : DocsFacts.nanosDuration(config.max_age)],
        ['retention', DocsFacts.capitalize(config.retention)],
        ['discard', DocsFacts.capitalize(config.discard)],
        ['discardNewPerSubject', String(config.discard_new_per_subject === true)],
        ['allowRollupHdrs', String(config.allow_rollup_hdrs === true)],
        ['maxConsumers', DocsFacts.count(config.max_consumers)],
        ['maxMsgSize', DocsFacts.bytes(config.max_msg_size)],
        ['duplicateWindow', DocsFacts.nanosDuration(config.duplicate_window)],
        [
          'maxBytes',
          config.max_bytes === undefined ? undefined : DocsFacts.bytes(config.max_bytes),
        ],
        ['maxMsgs', DocsFacts.limit(config.max_msgs)],
        ['maxMsgsPerSubject', DocsFacts.limit(config.max_msgs_per_subject)],
      ]
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [`defaults.stream.${kind}.${key}`, value]),
    );

    return [
      [
        'defaults.retry.curve',
        `${DocsFacts.list(retry.map((ms) => DocsFacts.seconds(ms)))} seconds`,
      ],
      ['defaults.retry.curveMs', `[${retry.join(', ')}]`],
      ['defaults.retry.span', DocsFacts.span(retrySpan)],
      [
        'defaults.storage.eventsAndDlq',
        DocsFacts.bytes(
          c.DEFAULT_EVENT_STREAM_CONFIG.max_bytes + c.DEFAULT_DLQ_STREAM_CONFIG.max_bytes,
        ),
      ],
      [
        'defaults.storage.withOrdered',
        DocsFacts.bytes(
          c.DEFAULT_EVENT_STREAM_CONFIG.max_bytes +
            c.DEFAULT_DLQ_STREAM_CONFIG.max_bytes +
            c.DEFAULT_ORDERED_STREAM_CONFIG.max_bytes,
        ),
      ],
      ...streamFacts,
      ['defaults.consumer.maxDeliver', String(c.DEFAULT_EVENT_CONSUMER_CONFIG.max_deliver)],
      ['defaults.consumer.maxAckPending', String(c.DEFAULT_EVENT_CONSUMER_CONFIG.max_ack_pending)],
      [
        'defaults.consumer.ackWait',
        DocsFacts.nanosDuration(c.DEFAULT_EVENT_CONSUMER_CONFIG.ack_wait),
      ],
      [
        'defaults.consumer.commandAckWait',
        DocsFacts.nanosDuration(c.DEFAULT_COMMAND_CONSUMER_CONFIG.ack_wait),
      ],
      [
        'defaults.consumer.commandMaxDeliver',
        String(c.DEFAULT_COMMAND_CONSUMER_CONFIG.max_deliver),
      ],
      ['defaults.rpc.core', DocsFacts.duration(c.DEFAULT_RPC_TIMEOUT)],
      ['defaults.rpc.jetstream', DocsFacts.duration(c.DEFAULT_JETSTREAM_RPC_TIMEOUT)],
      ['defaults.shutdown.timeout', DocsFacts.duration(c.DEFAULT_SHUTDOWN_TIMEOUT)],
      ['defaults.shutdown.drainReserve', DocsFacts.duration(DRAIN_RESERVE_MAX_MS)],
      ['defaults.ackExtension.max', DocsFacts.duration(DEFAULT_MAX_ACK_EXTENSION_MS)],
      [
        'defaults.connection.maxReconnectAttempts',
        String(c.DEFAULT_CONNECTION_OPTIONS.maxReconnectAttempts),
      ],
      [
        'defaults.connection.reconnectTimeWait',
        DocsFacts.duration(c.DEFAULT_CONNECTION_OPTIONS.reconnectTimeWait),
      ],
      [
        'defaults.connection.reconnectTimeWaitMs',
        String(c.DEFAULT_CONNECTION_OPTIONS.reconnectTimeWait),
      ],
      ['defaults.selfHeal.base', DocsFacts.duration(flow.SELF_HEAL_BASE_DELAY_MS)],
      ['defaults.selfHeal.max', DocsFacts.duration(flow.SELF_HEAL_MAX_DELAY_MS)],
      ['defaults.nonCritical.retryMax', DocsFacts.duration(RETRY_MAX_DELAY_MS)],
      ['defaults.broadcast.positionRefresh', DocsFacts.duration(flow.POSITION_REFRESH_MS)],
      ['defaults.dlq.publishAttempts', String(DLQ_PUBLISH_ATTEMPTS)],
      ['defaults.stall.handBackDelay', DocsFacts.duration(c.STALL_HAND_BACK_DELAY_MS)],
      ['defaults.metadata.bucket', c.DEFAULT_METADATA_BUCKET],
      ['defaults.metadata.replicas', String(c.DEFAULT_METADATA_REPLICAS)],
      ['defaults.metadata.history', String(c.DEFAULT_METADATA_HISTORY)],
      ['defaults.metadata.ttl', DocsFacts.duration(c.DEFAULT_METADATA_TTL)],
      ['defaults.metadata.minTtl', DocsFacts.duration(c.MIN_METADATA_TTL)],
      [
        'defaults.migration.stall',
        DocsFacts.duration(migration.DEFAULT_MIGRATION_TIMING.stallTimeoutMs),
      ],
      [
        'defaults.migration.takeover',
        DocsFacts.duration(migration.DEFAULT_MIGRATION_TIMING.abandonedAfterMs),
      ],
      [
        'defaults.migration.heartbeat',
        DocsFacts.duration(migration.DEFAULT_MIGRATION_TIMING.heartbeatIntervalMs),
      ],
      ['defaults.migration.legacyGrace', DocsFacts.duration(migration.LEGACY_ACTIVE_GRACE_MS)],
      ['defaults.health.probeTimeout', DocsFacts.duration(health.PROBE_TIMEOUT_MS)],
      ['defaults.health.stallThreshold', DocsFacts.duration(health.CONSUMER_STALL_THRESHOLD_MS)],
      ['defaults.metrics.prefix', metrics.DEFAULT_METRICS_PREFIX],
      ['defaults.metrics.pollInterval', DocsFacts.duration(metrics.DEFAULT_POLL_INTERVAL_MS)],
      [
        'defaults.metrics.handlerBuckets',
        metrics.DEFAULT_HISTOGRAM_BUCKETS.handlerDuration.join(', '),
      ],
      ['defaults.otel.traces', DocsFacts.list(DEFAULT_TRACES.map(traceName))],
      ['defaults.otel.captureHeaders', DocsFacts.list([...otel.DEFAULT_CAPTURE_HEADERS])],
      ['defaults.otel.captureBodyMaxBytes', String(otel.DEFAULT_CAPTURE_BODY_MAX_BYTES)],
    ];
  }

  /** @param {string} rootDir */
  static async capabilityFacts(rootDir) {
    const url = pathToFileURL(join(rootDir, 'src/connection/server-capabilities.ts')).href;
    const { CAPABILITY_REQUIREMENTS: requirements } = await tsImport(url, import.meta.url);
    const { NatsCapability: kinds } = await tsImport(
      pathToFileURL(join(rootDir, 'src/connection/server-capabilities.types.ts')).href,
      import.meta.url,
    );

    if (requirements === undefined || kinds === undefined) {
      throw new Error('server-capabilities.ts must export CAPABILITY_REQUIREMENTS');
    }

    return Object.entries(kinds).flatMap(([name, value]) => [
      [`nats.capability.${name}`, requirements[value].natsVersion],
      [`nats.apiLevel.${name}`, String(requirements[value].apiLevel)],
    ]);
  }

  /**
   * The first `parts` numeric components of a version or range, e.g. ">= 22.0.0" -> "22".
   *
   * @param {string} raw
   * @param {number} parts
   */
  static leadingVersion(raw, parts) {
    const match = /(\d+(?:\.\d+)*)/.exec(raw);

    if (match === null) throw new Error(`No version in "${raw}"`);

    return match[1].split('.').slice(0, parts).join('.');
  }

  /** @param {string} rootDir @param {string} path */
  static readText(rootDir, path) {
    return readFileSync(join(rootDir, path), 'utf8');
  }

  /** @param {string} rootDir @param {string} path */
  static readJson(rootDir, path) {
    return JSON.parse(DocsFacts.readText(rootDir, path));
  }

  /** @param {string} rootDir @param {string} path */
  static readYaml(rootDir, path) {
    return parseYaml(DocsFacts.readText(rootDir, path));
  }
}
