import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import { CAPABILITY_REQUIREMENTS } from '../../src/connection/server-capabilities';
import { NatsCapability } from '../../src/connection/server-capabilities.types';
import {
  DEFAULT_COMMAND_CONSUMER_CONFIG,
  DEFAULT_DLQ_STREAM_CONFIG,
  DEFAULT_EVENT_CONSUMER_CONFIG,
  DEFAULT_EVENT_STREAM_CONFIG,
  DEFAULT_JETSTREAM_RPC_TIMEOUT,
  DEFAULT_METADATA_BUCKET,
  DEFAULT_METADATA_TTL,
  DEFAULT_RETRY_DELAYS_MS,
  DEFAULT_RPC_TIMEOUT,
  DEFAULT_SHUTDOWN_TIMEOUT,
} from '../../src/jetstream.constants';
import { DEFAULT_CAPTURE_BODY_MAX_BYTES } from '../../src/otel/config';
import { DEFAULT_MAX_ACK_EXTENSION_MS } from '../../src/utils/ack-extension';
import { DocsFacts } from '../../tools/docs/docs-facts.mjs';
import { NATS_IMAGE } from '../integration/nats-container';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

interface RootPackage {
  engines: { node: string };
  devEngines: { runtime: { version: string } };
  packageManager: string;
  peerDependencies: Record<string, string>;
  devDependencies: Record<string, string | undefined>;
}

describe(DocsFacts, () => {
  let sut: DocsFacts;

  beforeAll(async () => {
    sut = await DocsFacts.load(ROOT);
  });

  describe('loading', () => {
    it('loads every version fact from its source', () => {
      // Given the sources, read independently of the loader
      const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as RootPackage;
      const nvmrc = readFileSync(join(ROOT, '.nvmrc'), 'utf8').trim();
      const [, imageVersion = ''] = NATS_IMAGE.split(':');

      // Then
      expect(sut.get('node.min')).toBe(/\d+/.exec(pkg.engines.node)?.[0]);
      expect(sut.get('node.dev')).toBe(/\d+\.\d+/.exec(pkg.devEngines.runtime.version)?.[0]);
      expect(sut.get('node.ci')).toBe(nvmrc.split('.')[0]);
      expect(sut.get('node.compat')).toMatch(/^\d+(, \d+)*( and \d+)?$/);
      expect(sut.get('pnpm.version')).toBe(pkg.packageManager.split('@')[1]);
      expect(sut.get('nestjs.peer')).toBe(pkg.peerDependencies['@nestjs/core']);
      expect(sut.get('nestjs.dev')).toBe(
        /\d+\.\d+/.exec(pkg.devDependencies['@nestjs/core'] ?? '')?.[0],
      );
      expect(sut.get('nestjs.compat')).toMatch(/^\d+(, \d+)*( and \d+)?$/);
      expect(sut.get('peer.msgpackr')).toBe(pkg.peerDependencies['msgpackr']);
      expect(sut.get('peer.promClient')).toBe(pkg.peerDependencies['prom-client']);
      expect(sut.get('peer.prometheusClient')).toBe(pkg.peerDependencies['@prometheus-io/client']);
      expect(sut.get('peer.otelApi')).toBe(pkg.peerDependencies['@opentelemetry/api']);
      expect(sut.get('peer.reflectMetadata')).toBe(pkg.peerDependencies['reflect-metadata']);
      expect(sut.get('peer.rxjs')).toBe(pkg.peerDependencies['rxjs']);
      expect(sut.get('nats.min')).toBe('2.10');
      expect(sut.get('nats.image')).toBe(NATS_IMAGE);
      expect(sut.get('nats.version')).toBe(imageVersion);
      expect(sut.get('nats.minor')).toBe(imageVersion.split('.').slice(0, 2).join('.'));

      for (const [name, value] of Object.entries(NatsCapability)) {
        expect(sut.get(`nats.capability.${name}`)).toBe(CAPABILITY_REQUIREMENTS[value].natsVersion);
        expect(sut.get(`nats.apiLevel.${name}`)).toBe(
          String(CAPABILITY_REQUIREMENTS[value].apiLevel),
        );
      }
    });

    it('formats the retry curve from the constant', () => {
      const seconds = DEFAULT_RETRY_DELAYS_MS.map((ms) => DocsFacts.seconds(ms));

      expect(sut.get('defaults.retry.curve')).toBe(`${DocsFacts.list(seconds)} seconds`);
      expect(sut.get('defaults.retry.curveMs')).toBe(`[${DEFAULT_RETRY_DELAYS_MS.join(', ')}]`);
    });

    it('loads default facts from the constants', () => {
      const expected: Record<string, string> = {
        'defaults.stream.event.maxAge': DocsFacts.duration(
          Number(DEFAULT_EVENT_STREAM_CONFIG.max_age) / 1e6,
        ),
        'defaults.stream.event.maxBytes': DocsFacts.bytes(
          Number(DEFAULT_EVENT_STREAM_CONFIG.max_bytes),
        ),
        'defaults.stream.dlq.maxAge': DocsFacts.duration(
          Number(DEFAULT_DLQ_STREAM_CONFIG.max_age) / 1e6,
        ),
        'defaults.consumer.maxDeliver': String(DEFAULT_EVENT_CONSUMER_CONFIG.max_deliver),
        'defaults.consumer.ackWait': DocsFacts.duration(
          Number(DEFAULT_EVENT_CONSUMER_CONFIG.ack_wait) / 1e6,
        ),
        'defaults.consumer.commandAckWait': DocsFacts.duration(
          Number(DEFAULT_COMMAND_CONSUMER_CONFIG.ack_wait) / 1e6,
        ),
        'defaults.rpc.core': DocsFacts.duration(DEFAULT_RPC_TIMEOUT),
        'defaults.rpc.jetstream': DocsFacts.duration(DEFAULT_JETSTREAM_RPC_TIMEOUT),
        'defaults.shutdown.timeout': DocsFacts.duration(DEFAULT_SHUTDOWN_TIMEOUT),
        'defaults.ackExtension.max': DocsFacts.duration(DEFAULT_MAX_ACK_EXTENSION_MS),
        'defaults.metadata.bucket': DEFAULT_METADATA_BUCKET,
        'defaults.metadata.ttl': DocsFacts.duration(DEFAULT_METADATA_TTL),
        'defaults.otel.captureBodyMaxBytes': String(DEFAULT_CAPTURE_BODY_MAX_BYTES),
      };

      for (const [key, value] of Object.entries(expected)) {
        expect({ key, value: sut.get(key) }).toEqual({ key, value });
      }
    });

    it('renders a short retry span exactly instead of rounding it to zero', () => {
      expect(DocsFacts.span(4_000)).toBe('4 seconds');
      expect(DocsFacts.span(102_000)).toBe('about 100 seconds');
    });

    it('loads the project links from package.json', () => {
      expect(sut.get('package.name')).toBe('@horizon-republic/nestjs-jetstream');
      expect(sut.get('site.url')).toBe('https://nestjs-jetstream.horizon-republic.dev');
      expect(sut.get('repo.url')).toBe('https://github.com/HorizonRepublic/nestjs-jetstream');
      expect(sut.get('npm.url')).toBe(
        'https://www.npmjs.com/package/@horizon-republic/nestjs-jetstream',
      );
    });

    it('runs the test suites on the docker-compose image', () => {
      expect(NATS_IMAGE).toBe(sut.get('nats.image'));
    });

    it('throws on an unknown fact', () => {
      expect(() => sut.get('node.mni')).toThrow(/node\.mni/);
    });
  });

  describe('render()', () => {
    it('renders tokens in prose', () => {
      expect(sut.render('Requires Node.js {{node.min}} or later.')).toBe(
        'Requires Node.js 22 or later.',
      );
    });

    it('renders tokens inside code fences', () => {
      const fenced = '```bash\ndocker run nats:{{nats.minor}} -js\n```';

      expect(sut.render(fenced)).toBe('```bash\ndocker run nats:2.15 -js\n```');
    });

    it('renders frontmatter', () => {
      const page = '---\ndescription: "Runs on Node.js {{node.min}}"\n---\n\n# Page';

      expect(sut.render(page)).toContain('description: "Runs on Node.js 22"');
    });

    it('leaves GitHub expressions alone', () => {
      const workflow = 'token: ${{ github.token }} and ${{secrets.X}}';

      expect(sut.render(workflow)).toBe(workflow);
    });

    it('throws on an unknown token, naming it and the source', () => {
      expect(() => sut.render('Node {{node.mni}}', 'docs/intro.md')).toThrow(
        /\{\{node\.mni\}\}[\s\S]*docs\/intro\.md/,
      );
    });
  });

  describe('formatters', () => {
    it.each([
      [500, '500 ms'],
      [10_000, '10 seconds'],
      [90_000, '90 seconds'],
      [180_000, '3 minutes'],
      [3_600_000, '1 hour'],
      [7_200_000, '2 hours'],
      [86_400_000, '1 day'],
      [2_592_000_000, '30 days'],
    ])('formats %i ms as %s', (ms, expected) => {
      expect(DocsFacts.duration(ms)).toBe(expected);
    });

    it.each([
      [268_435_456, '256 MB'],
      [805_306_368, '768 MB'],
      [1_879_048_192, '1.75 GB'],
      [1_073_741_824, '1 GB'],
    ])('formats %i bytes as %s', (bytes, expected) => {
      expect(DocsFacts.bytes(bytes)).toBe(expected);
    });

    it('formats seconds without switching units', () => {
      expect(DocsFacts.seconds(60_000)).toBe('60');
    });

    it('formats counts with thousands separators', () => {
      expect(DocsFacts.count(500_000)).toBe('500,000');
    });

    it.each([
      [['22'], '22'],
      [['22', '24'], '22 and 24'],
      [['a', 'b', 'c'], 'a, b and c'],
    ])('joins %j as %s', (items, expected) => {
      expect(DocsFacts.list(items)).toBe(expected);
    });
  });

  describe('error paths', () => {
    it('fails loading when the capability requirements cannot be read', async () => {
      // Given a repository copy whose server-capabilities module exports no requirements
      const root = mkdtempSync(join(tmpdir(), 'docs-facts-'));

      for (const path of [
        'package.json',
        '.nvmrc',
        'docker-compose.yaml',
        '.github/workflows/coverage.yml',
      ]) {
        mkdirSync(join(root, path, '..'), { recursive: true });
        copyFileSync(join(ROOT, path), join(root, path));
      }

      mkdirSync(join(root, 'src/connection'), { recursive: true });
      writeFileSync(join(root, 'src/connection/server-capabilities.ts'), 'export {};\n');
      writeFileSync(join(root, 'src/connection/server-capabilities.types.ts'), 'export {};\n');

      // When / Then
      await expect(DocsFacts.load(root)).rejects.toThrow(/CAPABILITY_REQUIREMENTS/);
    });
  });
});
