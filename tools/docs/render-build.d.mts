import type { DocsFacts } from './docs-facts.mjs';

/** Renders fact tokens in the markdown copies and llms files of a built site. */
export declare class BuildRenderer {
  constructor(facts: DocsFacts);

  /** Rewrites every `.md` and `llms*.txt` file under `buildDir`; returns how many. */
  renderDir(buildDir: string): number;
}
