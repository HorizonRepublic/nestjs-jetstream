/**
 * Renders every ```mermaid block under docs/ to SVG in the diagram cache, which
 * the rehype-diagrams plugin inlines at build time. Runs before `docusaurus
 * build`/`start`; diagrams already in the cache are skipped.
 */

import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createMermaidRenderer } from 'mermaid-isomorphic';
import { CACHE_DIR, MERMAID_CONFIG, diagramKey, normalize } from '../../src/plugins/diagrams.config.mjs';

const DOCS = 'docs';
const FONT_CSS = new URL('../../node_modules/@fontsource-variable/inter/index.css', import.meta.url);
const BLOCK = /^```mermaid[^\n]*\n([\s\S]*?)^```$/gm;

const markdownFiles = async (dir) => {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(dir, entry.name);

      if (entry.isDirectory()) return path.endsWith('reference/api') ? [] : markdownFiles(path);

      return /\.mdx?$/.test(entry.name) ? [path] : [];
    }),
  );

  return nested.flat();
};

const exists = (path) => stat(path).then(() => true, () => false);

const sources = new Map();

for (const file of await markdownFiles(DOCS)) {
  for (const [, body] of (await readFile(file, 'utf8')).matchAll(BLOCK)) {
    sources.set(diagramKey(body), normalize(body));
  }
}

await mkdir(CACHE_DIR, { recursive: true });

const pending = [];

for (const [key, source] of sources) {
  if (!(await exists(join(CACHE_DIR, `${key}.svg`)))) pending.push([key, source]);
}

if (pending.length > 0) {
  const render = createMermaidRenderer();
  const results = await Promise.all(
    pending.map(([key, source]) =>
      render([source], { css: FONT_CSS, mermaidConfig: MERMAID_CONFIG, prefix: `jt-diagram-${key.slice(0, 8)}` }),
    ),
  );

  for (const [index, [result]] of results.entries()) {
    const [key, source] = pending[index];

    if (result.status === 'rejected') {
      throw new Error(`Diagram failed to render:\n${source}\n\n${result.reason}`);
    }

    await writeFile(join(CACHE_DIR, `${key}.svg`), result.value.svg);
  }
}

console.log(`diagrams: ${sources.size} found, ${pending.length} rendered`);
