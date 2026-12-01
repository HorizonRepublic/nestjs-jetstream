/** Facts the docs state, each read from its single source, rendered into `{{namespace.key}}` tokens. */
export declare class DocsFacts {
  private constructor(facts: ReadonlyMap<string, string>);

  /** Loads every fact from the repository at `rootDir`. */
  static load(rootDir: string): Promise<DocsFacts>;

  /** "500 ms", "10 seconds", "3 minutes", "1 hour", "30 days": the largest unit that divides evenly. */
  static duration(ms: number): string;

  /** A whole retry curve: "4 seconds" when short, "about 100 seconds" otherwise. */
  static span(ms: number): string;

  /** A bare number of seconds: "60", "0.5". */
  static seconds(ms: number): string;

  /** "256 MB", "1.75 GB". */
  static bytes(bytes: number): string;

  /** "500,000". */
  static count(n: number): string;

  /** "a", "a and b", "a, b and c". */
  static list(items: readonly string[]): string;

  /** @throws when no fact has this key. */
  get(key: string): string;

  entries(): ReadonlyMap<string, string>;

  /** @throws on a token naming an unknown fact, quoting the token and `source`. */
  render(content: string, source?: string): string;
}
