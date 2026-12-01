import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import { DocsFacts } from '../../tools/docs/docs-facts.mjs';
import { BuildRenderer } from '../../tools/docs/render-build.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

describe(BuildRenderer, () => {
  let facts: DocsFacts;

  beforeAll(async () => {
    facts = await DocsFacts.load(ROOT);
  });

  const buildDir = (files: Record<string, string>): string => {
    const dir = mkdtempSync(join(tmpdir(), 'docs-build-'));

    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(dir, path, '..'), { recursive: true });
      writeFileSync(join(dir, path), content);
    }

    return dir;
  };

  it('renders markdown copies and llms files in a build dir', () => {
    // Given a build with a markdown copy, an llms file and an HTML page
    const dir = buildDir({
      'docs/a.md': 'Node.js {{node.min}}',
      'llms-full.txt': 'NATS {{nats.min}}',
      'robots.txt': 'Sitemap: {{site.url}}/sitemap.xml',
      '.well-known/security.txt': 'Policy: {{repo.url}}/blob/main/SECURITY.md',
      'index.html': '<p>{{node.min}}</p>',
    });
    const sut = new BuildRenderer(facts);

    // When
    const rendered = sut.renderDir(dir);

    // Then: the markdown and llms copies are rendered, HTML is left to the preprocessor
    expect(rendered).toBe(4);
    expect(readFileSync(join(dir, 'robots.txt'), 'utf8')).toBe(
      'Sitemap: https://nestjs-jetstream.horizon-republic.dev/sitemap.xml',
    );
    expect(readFileSync(join(dir, 'docs/a.md'), 'utf8')).toBe('Node.js 22');
    expect(readFileSync(join(dir, 'llms-full.txt'), 'utf8')).toBe('NATS 2.10');
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toBe('<p>{{node.min}}</p>');
  });

  it('fails naming the file on an unknown token', () => {
    // Given a markdown copy with a typo token
    const dir = buildDir({ 'docs/broken.md': 'Node {{node.mni}}' });
    const sut = new BuildRenderer(facts);

    // When / Then
    expect(() => sut.renderDir(dir)).toThrow(/node\.mni[\s\S]*broken\.md/);
  });
});
