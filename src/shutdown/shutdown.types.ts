/** What the shutdown sequence needs from a transport strategy. */
export interface Stoppable {
  /** Stop taking new messages. */
  close(): void;
  /** Resolves once work that was already running when `close()` ran has settled. */
  whenIdle(): Promise<void>;
  /** Give up messages still waiting for a handler slot; called once the handler budget runs out. */
  abandonParked(): void;
}
