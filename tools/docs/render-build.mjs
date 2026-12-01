import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { argv, exit } from 'node:process';
import { pathToFileURL } from 'node:url';

import { DocsFacts } from './docs-facts.mjs';

/** Files copied verbatim into the build: llms markdown copies and static text files. */
const RENDERED = (path) =>
  path.endsWith('.md') || /^(llms.*|robots|security)\.txt$/.test(basename(path));

/**
 * Renders fact tokens in the markdown copies of a built site. HTML pages are
 * rendered earlier by the Docusaurus markdown preprocessor; the copies are read
 * from raw sources, so they get the same facts here, after the build.
 */
export class BuildRenderer {
  /** @param {DocsFacts} facts */
  constructor(facts) {
    this.facts = facts;
  }

  /**
   * @param {string} buildDir
   * @returns {number} files rewritten
   */
  renderDir(buildDir) {
    const files = readdirSync(buildDir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .filter(RENDERED);

    for (const file of files) {
      writeFileSync(file, this.facts.render(readFileSync(file, 'utf8'), file));
    }

    return files.length;
  }
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  const buildDir = resolve(argv[2] ?? 'build');

  try {
    const facts = await DocsFacts.load(resolve(import.meta.dirname, '../..'));
    const count = new BuildRenderer(facts).renderDir(buildDir);

    console.log(`Rendered docs facts in ${count} files under ${buildDir}`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    exit(1);
  }
}
