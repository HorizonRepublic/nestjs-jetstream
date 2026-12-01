import { createHash } from 'node:crypto';

const FONT = '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif';

export const MERMAID_CONFIG = {
  theme: 'base',
  fontFamily: FONT,
  themeVariables: { fontFamily: FONT, fontSize: '14px' },
  flowchart: { curve: 'basis', padding: 18, nodeSpacing: 50, rankSpacing: 60, htmlLabels: true, useMaxWidth: false },
  sequence: {
    actorMargin: 60,
    boxMargin: 12,
    messageMargin: 40,
    mirrorActors: false,
    showSequenceNumbers: true,
    actorFontSize: 14,
    messageFontSize: 14,
    noteFontSize: 13,
    useMaxWidth: false,
  },
};

export const CACHE_DIR = 'node_modules/.cache/jt-diagrams';

export const normalize = (source) => source.replace(/\r\n/g, '\n').trim();

export const diagramKey = (source) =>
  createHash('sha256').update(JSON.stringify([normalize(source), MERMAID_CONFIG])).digest('hex').slice(0, 16);
