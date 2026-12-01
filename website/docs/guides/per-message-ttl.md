---
sidebar_position: 4
sidebar_label: "Message TTL"
title: "Per-Message TTL in NATS JetStream"
description: "Expire individual NATS JetStream messages with the Nats-TTL header from NestJS: ttl() on the record builder, allow_msg_ttl, max_age and NATS {{nats.capability.MessageTtl}}."
schema:
  type: Article
  headline: "Per-Message TTL in NATS JetStream"
  description: "Expire individual NATS JetStream messages with the Nats-TTL header from NestJS: ttl() on the record builder, allow_msg_ttl, max_age and NATS {{nats.capability.MessageTtl}}."
  datePublished: "2026-04-02"
  dateModified: "2026-12-01"
---

# How to set per-message TTL

> **Use when:** individual messages should expire on their own schedule instead of the stream's.
> **You get:** the `ttl()` builder method, the stream flag it needs, and how it interacts with `max_age`.

`ttl()` gives one message its own lifetime through the `Nats-TTL` header ([ADR-43](https://github.com/nats-io/nats-architecture-and-design/blob/main/adr/ADR-43.md)). Typical uses are short-lived values such as one-time codes, session tokens or temporary overrides that should not outlive their purpose in the stream.

It needs NATS {{nats.capability.MessageTtl}} and `allow_msg_ttl: true` on the target stream. On an older server, `ttl()` and the flag throw a `JetstreamCapabilityError`, because such servers accept both and never expire anything.

## Enable it on the stream

```typescript
JetstreamModule.forRoot({
  name: 'sessions',
  servers: ['nats://localhost:4222'],
  events: {
    stream: { allow_msg_ttl: true },
  },
});
```

Turning the flag on is a regular stream update, without recreation or downtime. It can never be turned off again. Each stream opts in separately: a TTL on a broadcast needs the flag on `broadcast.stream`, and one on an `ordered:` event needs it on `ordered.stream`.

```typescript
JetstreamModule.forRoot({
  name: 'sessions',
  servers: ['nats://localhost:4222'],
  events: { stream: { allow_msg_ttl: true } },
  broadcast: { stream: { allow_msg_ttl: true } },
});
```

The check runs at boot: on a server older than {{nats.capability.MessageTtl}} the transport refuses to provision a stream with `allow_msg_ttl` and fails with a `JetstreamCapabilityError`, instead of starting a service whose messages would never expire.

## Set a TTL

```typescript
import { JetstreamRecordBuilder, toNanos } from '@horizon-republic/nestjs-jetstream';
import { lastValueFrom } from 'rxjs';

const record = new JetstreamRecordBuilder({ token: 'abc123', userId: 42 })
  .ttl(toNanos(30, 'minutes'))
  .build();

await lastValueFrom(this.client.emit('session.token', record));
```

NATS removes the message 30 minutes after it was stored. A consumer that reads it before then handles it like any event and cannot tell it has a TTL.

`ttl()` takes nanoseconds, the unit JetStream uses for every duration. `toNanos(value, unit)` converts from `ms`, `seconds`, `minutes`, `hours` or `days`. The builder turns the value into the duration string NATS expects in the `Nats-TTL` header, such as `30m` or `1500ms`, so you never write the header yourself; `setHeader()` refuses `Nats-*` headers for that reason.

The same record works for every event kind the client publishes:

```typescript
const record = new JetstreamRecordBuilder({ flag: 'checkout-v2', enabled: false })
  .ttl(toNanos(10, 'minutes'))
  .build();

// one replica handles it
await lastValueFrom(this.client.emit('feature.override', record));

// every subscribing service handles it
await lastValueFrom(this.client.emit('broadcast:feature.override', record));
```

## When to use it

Per-message TTL fits data whose value runs out on a clock of its own, independent of how long the stream keeps everything else:

- **One-time codes and session tokens** that must not be handled after they expire.
- **Temporary overrides**, such as a feature flag or a maintenance notice that should vanish on its own.
- **Short-lived broadcasts**, such as cache warm-up hints, that a service starting late should not act on.
- **Bursty telemetry** you want to keep briefly without shortening `max_age` for the rest of the stream.

For a message that should be delivered later rather than expire, see [delayed messages](./scheduling); the [scheduling overview](./scheduling-overview) compares every timing tool and the NATS version each one needs.

## TTL and `max_age`

The shorter of the two wins. A 5-minute TTL in a stream with a 7-day `max_age` expires after 5 minutes; a TTL longer than `max_age` still expires at `max_age`. Messages without a TTL follow `max_age` as usual.

With [`scheduleAt()`](./scheduling), the TTL applies to the delivered message and counts from the moment the schedule fires.

## Limitations

- **Events only.** For RPC (`client.send()`) the transport logs a warning and ignores `ttl()`.
- **Positive, finite values.** `ttl()` throws a `JetstreamRecordError` with reason `invalid-ttl` on zero, a negative number, `NaN` or `Infinity`.
- **Expiry is not delivery.** A message that expires before a consumer reaches it is removed without reaching a handler, the dead letter queue or `onDeadLetter`. Use it only for data that is worthless after the deadline.
- **Server version.** On a server older than {{nats.capability.MessageTtl}} the publish fails with a `JetstreamCapabilityError`, because such a server would store the header and never expire the message. See [NATS server versions](/docs/getting-started/installation#nats-server-versions).

<Example dir="08-per-message-ttl">An auth service publishes a session token with a 30-second TTL to a stream with `allow_msg_ttl` enabled.</Example>

## See also

- [Record builder](/docs/guides/record-builder): the rest of the builder API
- [Scheduling overview](/docs/guides/scheduling-overview): TTL next to delayed and recurring delivery
- [Default configs](/docs/reference/default-configs#enable-only-can-be-turned-on-but-never-off): `allow_msg_ttl` among the enable-only properties
