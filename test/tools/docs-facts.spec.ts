import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import { DocsFacts } from '../../tools/docs/docs-facts.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

describe(DocsFacts, () => {
  let sut: DocsFacts;

  beforeAll(async () => {
    sut = await DocsFacts.load(ROOT);
  });

  describe('loading', () => {
    it('loads every version fact', () => {
      // Then: values on main when the facts were introduced
      expect(sut.get('node.min')).toBe('22');
      expect(sut.get('node.dev')).toBe('22.22');
      expect(sut.get('node.ci')).toBe('26');
      expect(sut.get('node.compat')).toBe('22 and 24');
      expect(sut.get('pnpm.version')).toBe('12.25.1');
      expect(sut.get('nestjs.peer')).toBe('^10.2.0 || ^11.0.0 || ^12.0.0');
      expect(sut.get('nestjs.dev')).toBe('12.6');
      expect(sut.get('nestjs.compat')).toBe('10 and 11');
      expect(sut.get('peer.msgpackr')).toBe('^1.11.0 || ^2.0.0');
      expect(sut.get('peer.promClient')).toBe('^15.0.0');
      expect(sut.get('peer.prometheusClient')).toBe('^0.16.0');
      expect(sut.get('peer.otelApi')).toBe('^1.9.0');
      expect(sut.get('peer.reflectMetadata')).toBe('^0.2.0');
      expect(sut.get('peer.rxjs')).toBe('^7.8.0');
      expect(sut.get('nats.min')).toBe('2.10');
      expect(sut.get('nats.image')).toBe('nats:2.15.3');
      expect(sut.get('nats.version')).toBe('2.15.3');
      expect(sut.get('nats.minor')).toBe('2.15');
      expect(sut.get('nats.capability.MessageTtl')).toBe('2.11');
      expect(sut.get('nats.capability.MessageSchedules')).toBe('2.12');
      expect(sut.get('nats.capability.RecurringSchedules')).toBe('2.14');
      expect(sut.get('nats.apiLevel.MessageTtl')).toBe('1');
      expect(sut.get('nats.apiLevel.MessageSchedules')).toBe('2');
      expect(sut.get('nats.apiLevel.RecurringSchedules')).toBe('4');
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
      [10_000, '10 s'],
      [90_000, '90 s'],
      [180_000, '3 min'],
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

      mkdirSync(join(root, 'src/connection'), { recursive: true });
      writeFileSync(join(root, 'src/connection/server-capabilities.ts'), 'export {};\n');

      // When / Then
      await expect(DocsFacts.load(root)).rejects.toThrow(/CAPABILITY_REQUIREMENTS|package\.json/);
    });
  });
});
