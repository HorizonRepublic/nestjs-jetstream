---
sidebar_position: 5
sidebar_label: "Header Contract"
title: "NATS Message Header Contract"
description: "The NATS message headers the NestJS JetStream transport reads and writes, from W3C Trace Context to JetStream metadata and library-internal markers."
schema:
  type: Article
  headline: "NATS Message Header Contract"
  description: "The NATS message headers the NestJS JetStream transport reads and writes, from W3C Trace Context to JetStream metadata and library-internal markers."
  datePublished: "2026-04-24"
  dateModified: "2026-12-01"
---

# Header Contract

> **Use when:** another language or service reads or writes these messages.
> **You get:** every header the transport touches, who sets it, and the stability guarantee.

The transport reads and writes the headers below and nothing else. Names are **stable across minor versions** and change only on major bumps, so a publisher in Go, Python or Rust interoperates with a NestJS service by honouring them.

## At a glance

| Header                    |   Read    |   Write   | Source            | What it does                                                                    |
| ------------------------- | :-------: | :-------: | ----------------- | ------------------------------------------------------------------------------- |
| `traceparent`             |     ✓     |     ✓     | W3C Trace Context | Links the consume span to the upstream producer span.                           |
| `tracestate`              |     ✓     |     ✓     | W3C Trace Context | Vendor-specific trace state. Forwarded as-is.                                   |
| `baggage`                 |     ✓     |     ✓     | W3C Baggage       | App-level context propagation. Forwarded.                                       |
| `Nats-Msg-Id`             |     ✓     |     ✓     | NATS standard     | Dedup key. Surfaces on consume spans as `messaging.message.id`.                 |
| `Nats-TTL`                |     -     |     ✓     | NATS standard     | Per-message TTL set by `ttl()`.                                                 |
| `Nats-Schedule`           |  Holder   | Schedule  | NATS standard     | When a scheduled message fires: `@at` time, cron or interval.                   |
| `Nats-Schedule-Target`    |     -     | Schedule  | NATS standard     | Subject the scheduled message is published to when it fires.                    |
| `Nats-Schedule-TTL`       |  Holder   | Schedule  | NATS standard     | TTL of the message a schedule fires.                                            |
| `Nats-Schedule-Time-Zone` |  Holder   |  Holder   | NATS standard     | Time zone a cron schedule is evaluated in.                                      |
| `x-correlation-id`        |    RPC    |    RPC    | Library           | Identifies the matching RPC reply.                                              |
| `x-reply-to`              |    RPC    |    RPC    | Library           | Inbox subject for the RPC reply.                                                |
| `x-error`                 | RPC reply | RPC reply | Library           | Marks the reply payload as an error envelope.                                   |
| `x-subject`               |     -     |     ✓     | Library           | Original subject the message was published to.                                  |
| `x-caller-name`           |     -     |     ✓     | Library           | Internal name of the sending service.                                           |
| `x-dead-letter-reason`    |     -     |    DLQ    | Library           | DLQ tracking: exhausted-retry reason.                                           |
| `x-original-subject`      |     -     |    DLQ    | Library           | DLQ tracking: original target subject.                                          |
| `x-original-stream`       |     -     |    DLQ    | Library           | DLQ tracking: original stream name.                                             |
| `x-failed-at`             |     -     |    DLQ    | Library           | DLQ tracking: ISO 8601 failure timestamp.                                       |
| `x-delivery-count`        |     -     |    DLQ    | Library           | DLQ tracking: delivery attempt counter.                                         |
| `x-redrive-count`         |     ✓     |  Redrive  | Library           | Times the message was redriven from the DLQ; carried into the next dead letter. |
| `x-schedule-hash`         |  Holder   |  Holder   | Library           | Fingerprint of a recurring schedule's definition. Skips unchanged rewrites.     |
| `x-schedule-pattern`      |  Holder   |  Holder   | Library           | Handler pattern a recurring schedule's ticks go to.                             |
| `Nats-Scheduler`          |   Tick    |     -     | NATS server       | Subject of the holder that fired the tick.                                      |
| `Nats-Schedule-Next`      |     -     |     -     | NATS server       | Next fire time of the schedule, set on each tick.                               |

Header names are matched **case-insensitively** per the W3C Trace Context specification.

A schedule holder is the message on the `_cron.` subject that defines a [recurring schedule](/docs/guides/recurring-schedules). The server copies the holder's headers, `x-schedule-*` included, into every tick it fires, so a tick handler sees them through `ctx.getHeader()` alongside `Nats-Scheduler` and `Nats-Schedule-Next`.

## Reserved (you can't set these)

`JetstreamRecordBuilder.setHeader()` throws on these, because the library populates them. A record created with `new JetstreamRecord(data, headers)` is checked when it is published: `emit()` and `send()` fail with the same `JetstreamRecordError` and nothing is sent.

- `x-correlation-id` · `x-reply-to` · `x-error` · `x-schedule-hash` · `x-schedule-pattern` · `x-redrive-count`

The builder accepts `x-subject` and `x-caller-name`. The transport writes both before your custom headers are applied, so a value you set for either one **wins**. Set them only when you are deliberately relabelling a message, because the consume span and `ctx.getCallerName()` read what arrives on the wire.

Give your own headers distinct names (`x-tenant-id`, `x-request-id`).

## NATS server-interpreted (`Nats-*` prefix)

`setHeader()` rejects every header starting with `nats-`, whatever the casing, except the [optimistic concurrency](#optimistic-concurrency) headers. Publishing a record that carries one fails the same way. These headers drive server-side behaviour: a stray `Nats-Rollup` purges every pending message on the subject, `Nats-Batch-*` turns the publish into part of an atomic batch, and `Nats-Msg-Id`, `Nats-TTL` and `Nats-Schedule-*` would fight the fields the transport sets itself. Reach those through the builder methods instead:

| Header          | Builder method     | Guide                                           |
| --------------- | ------------------ | ----------------------------------------------- |
| `Nats-Msg-Id`   | `setMessageId(id)` | Deduplication within `duplicate_window`         |
| `Nats-TTL`      | `ttl(nanos)`       | [Per-message TTL](/docs/guides/per-message-ttl) |
| `Nats-Schedule` | `scheduleAt(date)` | [Scheduling](/docs/guides/scheduling)           |

External publishers in other languages set these directly on the headers map, as the NATS docs describe. Do not set `Nats-Msg-Id` both ways on the same publish.

### Optimistic concurrency (`Nats-Expected-*`) {#optimistic-concurrency}

`Nats-Expected-*` headers only state a precondition: the server stores the message when it holds and refuses the publish when it does not, so `emit()` rejects. `setHeader()` and `new JetstreamRecord(data, headers)` both accept them:

| Header                                | The server stores the message only when            |
| ------------------------------------- | -------------------------------------------------- |
| `Nats-Expected-Stream`                | the subject belongs to this stream                 |
| `Nats-Expected-Last-Sequence`         | the stream's last sequence equals the value        |
| `Nats-Expected-Last-Subject-Sequence` | the last sequence on this subject equals the value |
| `Nats-Expected-Last-Msg-Id`           | the stream's last message ID equals the value      |

```typescript
const record = new JetstreamRecordBuilder(event)
  .setHeader('Nats-Expected-Last-Subject-Sequence', String(lastSeenSequence))
  .build();

await lastValueFrom(client.emit('account.updated', record)); // rejects on a concurrent write
```

The header applies to the message the transport publishes. With `scheduleAt()` that is the schedule holder on its own `_sch` subject, not the event delivered later, and a dead letter redriven from the DLQ loses its `Nats-*` headers.

## Cross-language examples

<details>
<summary>Publishing from Go (with OpenTelemetry)</summary>

```go
import (
  "go.opentelemetry.io/otel"
  "go.opentelemetry.io/otel/propagation"
  "github.com/nats-io/nats.go"
)

ctx, span := tracer.Start(ctx, "create-order")
defer span.End()

headers := nats.Header{}
otel.GetTextMapPropagator().Inject(ctx, propagation.HeaderCarrier(headers))

js.PublishMsg(&nats.Msg{
  Subject: "orders__microservice.ev.orders.created",
  Data:    payload,
  Header:  headers,
})
```

The NestJS consumer reads `traceparent` and starts its CONSUMER span as a child of the Go producer span, so the trace shows as one flow in your APM.

</details>

<details>
<summary>Publishing from Python (with OpenTelemetry)</summary>

```python
from opentelemetry import propagate
from nats.aio.msg import Msg

headers = {}
propagate.inject(headers)

await js.publish(
    subject="orders__microservice.ev.orders.created",
    payload=payload,
    headers=headers,
)
```

</details>

<details>
<summary>Reading <code>traceparent</code> manually (no OTel)</summary>

The header has the form:

```text
00-<32-hex-trace-id>-<16-hex-parent-span-id>-<2-hex-flags>
```

Example: `00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01`.

The version is `00`, and the lowest bit of the flags marks the trace as sampled. The [W3C Trace Context specification](https://www.w3.org/TR/trace-context/) has the full grammar.

</details>

## Compatibility

- **NATS server:** headers work on every supported version. `Nats-TTL` and `Nats-Schedule` need newer servers, see [NATS server versions](/docs/getting-started/installation#nats-server-versions).
- **External publishers:** any NATS client that can attach headers. The other side of the wire does not need to be NestJS or TypeScript: these headers are the only coupling.
