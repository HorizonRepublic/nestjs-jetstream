import { ConfigErrorReason, JetstreamConfigError } from '../errors';
import type {
  JetstreamConnectionOptions,
  JetstreamModuleOptions,
  NormalizedConnectionsConfig,
  ResolvedConnectionOptions,
} from '../interfaces';
import { MAX_TIMER_DELAY_MS } from '../jetstream.constants';
import { assertNoRemovedOptions } from './removed-options';

const DEFAULT_CONNECTION_NAME = 'default';
const DEFAULT_NATS_PORT = '4222';

const canonicalizeServer = (url: string): string => {
  const withoutScheme = url.replace(/^[a-z]+:\/\//i, '');
  const hasPort = /:\d+$/.test(withoutScheme);

  return (hasPort ? withoutScheme : `${withoutScheme}:${DEFAULT_NATS_PORT}`).toLowerCase();
};

/** Order-insensitive identity of a server set, used to catch duplicated clusters. */
const serverSetKey = (servers: string[]): string =>
  [...new Set(servers.map(canonicalizeServer))].toSorted().join(',');

/**
 * Merge one connection over the root options, one level deep.
 *
 * A block the connection declares replaces the root block outright rather than
 * merging into it: `events: { concurrency: 32 }` on a connection drops any
 * root-level `events.retry`. Repeat the parts that should survive.
 *
 * `name`, `hooks`, `metrics`, `otel` and `onDeadLetter` describe the service as
 * a whole; a connection never overrides them because they observe and aggregate
 * across every connection.
 */
const mergeConnection = (
  root: JetstreamModuleOptions,
  name: string,
  connection: JetstreamConnectionOptions,
): ResolvedConnectionOptions => {
  const {
    servers: _servers,
    connections: _connections,
    defaultConnection: _defaultConnection,
    ...rest
  } = root;

  const declared = Object.fromEntries(
    Object.entries(connection).filter(([, value]) => value !== undefined),
  );

  return {
    ...rest,
    ...declared,
    servers: connection.servers,
    connectionName: name,
    critical: connection.critical ?? true,
  } as ResolvedConnectionOptions;
};

const resolveDefaultName = (names: string[], requested: string | undefined): string => {
  if (requested !== undefined) {
    if (!names.includes(requested)) {
      throw new JetstreamConfigError(
        ConfigErrorReason.UnknownConnection,
        `defaultConnection "${requested}" is not among the configured connections: ${names.join(', ')}.`,
      );
    }

    return requested;
  }

  if (names.includes(DEFAULT_CONNECTION_NAME)) return DEFAULT_CONNECTION_NAME;

  const [only] = names;

  if (only !== undefined && names.length === 1) return only;

  throw new JetstreamConfigError(
    ConfigErrorReason.DefaultConnectionRequired,
    `defaultConnection is required when no connection is named "${DEFAULT_CONNECTION_NAME}". ` +
      `Configured connections: ${names.join(', ')}.`,
  );
};

/**
 * Reject two connections that would provision the same streams on one cluster.
 *
 * Only consumer connections are compared: a publisher-only connection creates
 * no streams and no consumers, so it can legitimately share a cluster with
 * another connection, for instance to publish through a different codec.
 */
const assertDistinctClusters = (connections: ResolvedConnectionOptions[]): void => {
  const seen = new Map<string, string>();

  for (const connection of connections.filter((c) => c.publisherOnly !== true)) {
    const key = serverSetKey(connection.servers);
    const previous = seen.get(key);

    if (previous !== undefined) {
      throw new JetstreamConfigError(
        ConfigErrorReason.DuplicateCluster,
        `Connections "${previous}" and "${connection.connectionName}" point at the same NATS ` +
          `cluster (${connection.servers.join(', ')}). Two connections into one cluster would ` +
          `resolve identical stream names and overwrite each other's configuration.`,
      );
    }

    seen.set(key, connection.connectionName);
  }
};

/**
 * Rewrite module options into the multi-connection form and validate them.
 *
 * The flat `{ servers }` form becomes a single connection named `default`, so
 * no code path downstream deals with two shapes.
 *
 * @param options Raw root module options.
 * @returns Every resolved connection plus the default connection's name.
 */
/** 0 or NaN would park every message forever; a fraction rounds the limit up. */
const assertValidConcurrency = (connections: readonly ResolvedConnectionOptions[]): void => {
  for (const connection of connections) {
    for (const [key, block] of Object.entries({
      events: connection.events,
      broadcast: connection.broadcast,
      schedule: connection.schedule,
      rpc: connection.rpc,
    })) {
      const concurrency = block && 'concurrency' in block ? block.concurrency : undefined;

      if (concurrency === undefined || concurrency === Number.POSITIVE_INFINITY) continue;
      if (Number.isInteger(concurrency) && concurrency > 0) continue;

      throw new JetstreamConfigError(
        ConfigErrorReason.InvalidConcurrency,
        `Connection "${connection.connectionName}": ${key}.concurrency must be a positive integer; got ${concurrency}.`,
      );
    }
  }
};

/** A timer delay past the platform limit fires at once, so a huge timeout would expire immediately. */
const assertValidTimeouts = (connections: readonly ResolvedConnectionOptions[]): void => {
  for (const connection of connections) {
    for (const [key, timeout] of Object.entries({
      'rpc.timeout': connection.rpc?.timeout,
      shutdownTimeout: connection.shutdownTimeout,
    })) {
      if (timeout === undefined) continue;
      if (Number.isFinite(timeout) && timeout > 0 && timeout <= MAX_TIMER_DELAY_MS) continue;

      throw new JetstreamConfigError(
        ConfigErrorReason.InvalidTimeout,
        `Connection "${connection.connectionName}": ${key} must be a positive number of milliseconds up to ${MAX_TIMER_DELAY_MS}; got ${timeout}.`,
      );
    }
  }
};

export const normalizeOptions = (options: JetstreamModuleOptions): NormalizedConnectionsConfig => {
  assertNoRemovedOptions(options);

  const hasServers = options.servers !== undefined;
  const hasConnections = options.connections !== undefined;

  if (hasServers === hasConnections) {
    throw new JetstreamConfigError(
      ConfigErrorReason.ServersOrConnections,
      'JetstreamModule requires exactly one of `servers` or `connections`, not both and not neither.',
    );
  }

  const map: Record<string, JetstreamConnectionOptions> = options.connections ?? {
    [DEFAULT_CONNECTION_NAME]: { servers: options.servers ?? [] },
  };

  const entries = Object.entries(map);

  if (entries.length === 0) {
    throw new JetstreamConfigError(
      ConfigErrorReason.NoConnections,
      '`connections` must declare at least one connection.',
    );
  }

  for (const [name, connection] of entries) {
    // Surrounding whitespace would survive into the registry key while
    // `@JetstreamConnection('primary')` matches the trimmed spelling, so a
    // handler would silently bind nowhere.
    if (name.length === 0 || name !== name.trim()) {
      throw new JetstreamConfigError(
        ConfigErrorReason.InvalidConnectionName,
        `Connection names must be non-empty and free of surrounding whitespace; got "${name}".`,
      );
    }

    if (connection.servers.length === 0) {
      throw new JetstreamConfigError(
        ConfigErrorReason.NoServers,
        `Connection "${name}" must declare at least one server.`,
      );
    }
  }

  const connections = entries.map(([name, connection]) =>
    mergeConnection(options, name, connection),
  );

  assertDistinctClusters(connections);
  assertValidConcurrency(connections);
  assertValidTimeouts(connections);

  return {
    connections,
    defaultConnection: resolveDefaultName(
      entries.map(([name]) => name),
      options.defaultConnection,
    ),
  };
};
