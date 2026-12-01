import { JetstreamRecordError, RecordErrorReason } from '../errors';
import type { ScheduleRecordOptions } from '../interfaces';
import {
  MAX_TIMER_DELAY_MS,
  NATS_CONTROL_HEADER_PREFIX,
  NATS_EXPECTED_HEADER_PREFIX,
  RESERVED_HEADERS,
} from '../jetstream.constants';

/*
 * The CJS and ESM builds each define their own JetstreamRecord. When an app
 * loads both, a record from one copy fails a plain `instanceof` in the other
 * and its headers, TTL and schedule are silently dropped. A registry symbol is
 * shared by every copy, so the check goes through it instead.
 */
const RECORD_BRAND = Symbol.for('@horizon-republic/nestjs-jetstream/JetstreamRecord');

/**
 * Reject a custom header the transport or the NATS server reserves. NATS
 * treats header names case-insensitively, so the check runs on the lowercase
 * form; `RESERVED_HEADERS` is all-lowercase.
 *
 * @throws JetstreamRecordError with reason `reserved-nats-header` or `reserved-transport-header`.
 */
export const assertHeaderAllowed = (key: string): void => {
  const normalized = key.toLowerCase();

  if (
    normalized.startsWith(NATS_CONTROL_HEADER_PREFIX) &&
    !normalized.startsWith(NATS_EXPECTED_HEADER_PREFIX)
  ) {
    throw new JetstreamRecordError(
      RecordErrorReason.ReservedNatsHeader,
      `Header "${key}" is reserved for the NATS server and cannot be set manually. ` +
        'Use setMessageId() for deduplication, ttl() for per-message expiry, ' +
        'and scheduleAt() for delayed delivery. Nats-Expected-* headers are allowed.',
    );
  }

  if (RESERVED_HEADERS.has(normalized)) {
    throw new JetstreamRecordError(
      RecordErrorReason.ReservedTransportHeader,
      `Header "${key}" is reserved by the JetStream transport and cannot be set manually. ` +
        `Reserved headers: ${[...RESERVED_HEADERS].join(', ')}`,
    );
  }
};

/**
 * Immutable message record for JetStream transport.
 *
 * Compatible with NestJS record builder pattern (like RmqRecord, NatsRecord).
 * Pass as the second argument to `client.send()` or `client.emit()`.
 *
 * @example
 * ```typescript
 * const record = new JetstreamRecordBuilder({ id: 1 })
 *   .setHeader('x-tenant', 'acme')
 *   .setTimeout(5000)
 *   .build();
 *
 * client.send('get.user', record);
 * ```
 */
export class JetstreamRecord<TData = unknown> {
  public constructor(
    /** Message payload. */
    public readonly data: TData,
    /**
     * Custom headers set via {@link JetstreamRecordBuilder.setHeader}. A reserved
     * one passed here directly makes the publish reject with `JetstreamRecordError`.
     */
    public readonly headers: ReadonlyMap<string, string>,
    /** Per-request RPC timeout override in ms. */
    public readonly timeout?: number | undefined,
    /** Custom message ID for JetStream deduplication. */
    public readonly messageId?: string | undefined,
    /** Schedule options for delayed delivery. */
    public readonly schedule?: ScheduleRecordOptions | undefined,
    /** Per-message TTL as Go duration string (e.g. "30s", "5m"). */
    public readonly ttl?: string | undefined,
  ) {}

  public static [Symbol.hasInstance](this: Function, value: unknown): boolean {
    // Subclasses keep the ordinary prototype check.
    if (this !== JetstreamRecord) return Function.prototype[Symbol.hasInstance].call(this, value);

    return typeof value === 'object' && value !== null && Reflect.get(value, RECORD_BRAND) === true;
  }
}

Object.defineProperty(JetstreamRecord.prototype, RECORD_BRAND, { value: true });

/**
 * Fluent builder for constructing JetstreamRecord instances.
 *
 * Protected headers (`correlation-id`, `reply-to`, `error`) cannot be
 * set by the user; attempting to do so throws an error at build time.
 */
export class JetstreamRecordBuilder<TData = unknown> {
  private data: TData | undefined;
  private readonly headers = new Map<string, string>();
  private timeout: number | undefined;
  private messageId: string | undefined;
  private scheduleOptions: ScheduleRecordOptions | undefined;
  private ttlDuration: string | undefined;

  public constructor(data?: TData) {
    this.data = data;
  }

  /**
   * Set the message payload.
   *
   * @param data - Payload to serialize via the configured {@link Codec}.
   */
  public setData(data: TData): this {
    this.data = data;
    return this;
  }

  /**
   * Set a single custom header.
   *
   * @param key - Header name (e.g. `'x-tenant'`).
   * @param value - Header value.
   * @throws Error if the header name is reserved by the transport.
   */
  public setHeader(key: string, value: string): this {
    assertHeaderAllowed(key);
    this.headers.set(key, value);
    return this;
  }

  /**
   * Set multiple custom headers at once.
   *
   * @param headers - Key-value pairs to set as headers.
   * @throws Error if any header name is reserved by the transport.
   */
  public setHeaders(headers: Record<string, string>): this {
    for (const [key, value] of Object.entries(headers)) {
      this.setHeader(key, value);
    }

    return this;
  }

  /**
   * Set a custom message ID for JetStream deduplication.
   *
   * NATS JetStream uses this ID to detect duplicate publishes within the
   * stream's `duplicate_window`. If two messages with the same ID arrive
   * within the window, the second is silently dropped.
   *
   * When not set, a random UUID is generated automatically.
   *
   * @param id - Unique message identifier (e.g. order ID, idempotency key).
   *
   * @example
   * ```typescript
   * new JetstreamRecordBuilder(data)
   *   .setMessageId(`order-${order.id}`)
   *   .build();
   * ```
   */
  public setMessageId(id: string): this {
    this.messageId = id;
    return this;
  }

  /**
   * Set per-request RPC timeout.
   *
   * @param ms - Timeout in milliseconds. Overrides the global RPC timeout for this request only.
   * @throws JetstreamRecordError with reason `invalid-timeout` unless `ms` is a positive number up to 2147483647.
   */
  public setTimeout(ms: number): this {
    // A delay past the platform limit fires at once instead of never.
    if (!Number.isFinite(ms) || ms <= 0 || ms > MAX_TIMER_DELAY_MS) {
      throw new JetstreamRecordError(
        RecordErrorReason.InvalidTimeout,
        `Timeout must be a positive number of milliseconds up to ${MAX_TIMER_DELAY_MS}, got ${ms}`,
      );
    }

    this.timeout = ms;

    return this;
  }

  /**
   * Schedule one-shot delayed delivery.
   *
   * The message is held by NATS and delivered to the event consumer
   * at the specified time. Requires NATS >= 2.12 and `allow_msg_schedules: true`
   * on the event stream (via `events: { stream: { allow_msg_schedules: true } }`).
   *
   * Applies to events (`client.emit()`) only. If used with RPC
   * (`client.send()`), a warning is logged and the schedule is ignored.
   *
   * @param date - Delivery time. Must be in the future.
   * @throws Error if the date is not in the future.
   */
  public scheduleAt(date: Date): this {
    const ts = date.getTime();

    if (Number.isNaN(ts)) {
      throw new JetstreamRecordError(
        RecordErrorReason.InvalidScheduleDate,
        'Schedule date is invalid',
      );
    }

    if (ts <= Date.now()) {
      throw new JetstreamRecordError(
        RecordErrorReason.ScheduleInPast,
        'Schedule date must be in the future',
      );
    }

    this.scheduleOptions = { at: new Date(ts) };

    return this;
  }

  /**
   * Set per-message TTL (time-to-live).
   *
   * The message expires individually after the specified duration,
   * independent of the stream's `max_age`. Requires NATS >= 2.11 and
   * `allow_msg_ttl: true` on the stream.
   *
   * Applies to events (`client.emit()`) only. If used with RPC
   * (`client.send()`), a warning is logged and the TTL is ignored.
   *
   * @param nanos - TTL in nanoseconds. Use {@link toNanos} for human-readable values.
   *
   * @example
   * ```typescript
   * import { toNanos } from '@horizon-republic/nestjs-jetstream';
   *
   * new JetstreamRecordBuilder(payload).ttl(toNanos(30, 'minutes')).build();
   * new JetstreamRecordBuilder(payload).ttl(toNanos(24, 'hours')).build();
   * ```
   */
  public ttl(nanos: number): this {
    if (!Number.isFinite(nanos) || nanos <= 0) {
      throw new JetstreamRecordError(
        RecordErrorReason.InvalidTtl,
        'TTL must be a positive finite value',
      );
    }

    this.ttlDuration = nanosToGoDuration(nanos);

    return this;
  }

  /**
   * Build the immutable {@link JetstreamRecord}.
   *
   * @returns A frozen record ready to pass to `client.send()` or `client.emit()`.
   */
  public build(): JetstreamRecord<TData> {
    const schedule = this.scheduleOptions
      ? { at: new Date(this.scheduleOptions.at.getTime()) }
      : undefined;

    return new JetstreamRecord(
      this.data as TData,
      new Map(this.headers),
      this.timeout,
      this.messageId,
      schedule,
      this.ttlDuration,
    );
  }
}

const NS_PER_MS = 1_000_000;
const NS_PER_S = 1_000_000_000;
const NS_PER_M = 60 * NS_PER_S;
const NS_PER_H = 60 * NS_PER_M;

/** Convert nanoseconds to the shortest Go-style duration string for NATS. */
const nanosToGoDuration = (nanos: number): string => {
  if (nanos >= NS_PER_H && nanos % NS_PER_H === 0) return `${nanos / NS_PER_H}h`;
  if (nanos >= NS_PER_M && nanos % NS_PER_M === 0) return `${nanos / NS_PER_M}m`;
  if (nanos >= NS_PER_S && nanos % NS_PER_S === 0) return `${nanos / NS_PER_S}s`;
  if (nanos >= NS_PER_MS && nanos % NS_PER_MS === 0) return `${nanos / NS_PER_MS}ms`;

  return `${nanos}ns`;
};
