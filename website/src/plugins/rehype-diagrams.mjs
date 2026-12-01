/**
 * Inlines ```mermaid blocks as the SVG that scripts/diagrams/render.mjs drew
 * before the build, so pages ship no diagram runtime. Colours come from the
 * site's CSS (.jt-diagram in custom.css), for both colour modes. The source
 * stays in the SVG's <desc>, for readers that cannot see the drawing.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromHtml } from 'hast-util-from-html';
import { CACHE_DIR, diagramKey, normalize } from './diagrams.config.mjs';

const textOf = (node) => (node.type === 'text' ? node.value : (node.children ?? []).map(textOf).join(''));

const isMermaid = (node) =>
  node.type === 'element' &&
  node.tagName === 'pre' &&
  node.children?.[0]?.tagName === 'code' &&
  (node.children[0].properties?.className ?? []).includes('language-mermaid');

const kindOf = (source) => (/^sequenceDiagram/.test(source) ? 'sequence' : 'flowchart');

const readSvg = (source) => {
  const path = join(CACHE_DIR, `${diagramKey(source)}.svg`);

  try {
    return readFileSync(path, 'utf8');
  } catch {
    throw new Error(`Diagram not rendered (${path}); run \`node scripts/diagrams/render.mjs\` in website/.\n${source}`);
  }
};

const toFigure = (source) => {
  const svg = fromHtml(readSvg(source), { fragment: true, space: 'svg' }).children.find((node) => node.type === 'element');
  const titleId = `${svg.properties.id}-title`;
  const kind = kindOf(source);

  svg.properties = { ...svg.properties, role: 'img', ariaLabelledBy: titleId };
  svg.children.unshift(
    {
      type: 'element',
      tagName: 'title',
      properties: { id: titleId },
      children: [{ type: 'text', value: kind === 'sequence' ? 'Sequence diagram' : 'Flow diagram' }],
    },
    { type: 'element', tagName: 'desc', properties: {}, children: [{ type: 'text', value: `Mermaid source:\n${source}` }] },
  );

  return {
    type: 'element',
    tagName: 'figure',
    properties: { className: ['jt-diagram', 'docusaurus-mermaid-container'], dataDiagram: kind },
    children: [svg],
  };
};

const visit = (node) => {
  node.children?.forEach((child, index) => {
    if (isMermaid(child)) node.children[index] = toFigure(normalize(textOf(child)));
    else visit(child);
  });
};

export default function rehypeDiagrams() {
  return (tree) => visit(tree);
}
