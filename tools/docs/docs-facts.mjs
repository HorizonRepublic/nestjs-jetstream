import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { tsImport } from 'tsx/esm/api';
import { parse as parseYaml } from 'yaml';

/** `{{namespace.key}}`, never a GitHub `${{ expression }}`, with or without spaces. */
const TOKEN = /(?<!\$)\{\{([a-z]\w*(?:\.\w+)+)\}\}/g;

/** Oldest NATS server the transport supports; no code path encodes it. */
const NATS_MIN = '2.10';

const UNITS_MS = [
  [86_400_000, 'day', 'days'],
  [3_600_000, 'hour', 'hours'],
  [60_000, 'min', 'min'],
  [1_000, 's', 's'],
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
      ['nestjs.peer', pkg.peerDependencies['@nestjs/core']],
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
    ]);

    return new DocsFacts(facts);
  }

  /** @param {number} ms */
  static duration(ms) {
    const [unit, one, many] = UNITS_MS.find(([size]) => ms % size === 0) ?? UNITS_MS.at(-1);
    const value = ms / unit;

    return `${value} ${value === 1 ? one : many}`;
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
