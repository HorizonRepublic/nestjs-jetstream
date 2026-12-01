---
sidebar_position: 6
sidebar_label: "Release Notes"
title: "NestJS JetStream Release Notes"
description: "What changed in each release of @horizon-republic/nestjs-jetstream, with breaking changes called out, upgrade steps linked and a releases feed."
schema:
  type: Article
  headline: "NestJS JetStream Release Notes"
  description: "What changed in each release of @horizon-republic/nestjs-jetstream, with breaking changes called out, upgrade steps linked and a releases feed."
  datePublished: "2026-03-26"
  dateModified: "2026-12-01"
---

# Release Notes

> **Use when:** you are upgrading and need to know what changed.
> **You get:** what changed in each release, with the breaking parts called out.

Notable changes per version. What you have to change when upgrading is in [Upgrading](/docs/reference/upgrading), and the full commit-level record is in [CHANGELOG.md](https://github.com/HorizonRepublic/nestjs-jetstream/blob/main/CHANGELOG.md).

To hear about new versions, subscribe to the [GitHub releases Atom feed](https://github.com/HorizonRepublic/nestjs-jetstream/releases.atom) in any feed reader.

## v3.3

Messages waiting for a `concurrency` slot no longer lose deliveries. A command or event queued on its final delivery runs before shutdown completes instead of being handed back and lost. While every handler slot is hung, the rest of the queue goes back to other pods after {{defaults.stall.handBackDelay}}, and the pod logs the stall once instead of rescanning a large backlog on every arrival. Messages still queued when the shutdown handler budget runs out are given up, so none starts on a draining connection.

Slow handlers run once. An `ackExtension` interval above half of `ack_wait`, or one for a sub-second `ack_wait`, is shortened so the extension always lands before the redelivery. Hung-handler limits longer than about 24.8 days no longer expire after 1 ms.

Tracing never records transport, dead-letter or `x-b3` headers as span attributes, whatever `captureHeaders` allows. nats.js is updated to 3.5, and a warning names an async NATS authenticator that outlives the server's auth timeout.

The defaults behind the retry curve, ack extension, connection options and header capture are exported as `DEFAULT_RETRY_DELAYS_MS`, `DEFAULT_MAX_ACK_EXTENSION_MS`, `DEFAULT_CONNECTION_OPTIONS`, `DEFAULT_CAPTURE_HEADERS` and `DEFAULT_CAPTURE_BODY_MAX_BYTES`, so an override can extend a default instead of copying it. Versions and defaults on this site are now read from the code at build time.

Limits no handler slot or timer can honour now fail at startup; see [Upgrading](/docs/reference/upgrading#v32--v33).

## v3.2

Handlers take NATS wildcards. [`@EventPattern('orders.*')` or `@MessagePattern('reports.>')`](/docs/guides/wildcard-patterns) serves a whole family of subjects across workqueue events, broadcast, ordered events and both RPC modes, and `ctx.getSubject()` tells which subject arrived. An exact handler always wins over a wildcard, and two wildcards that can match the same subject stop the service at startup instead of routing by declaration order.

Patterns are validated when the service starts. Empty tokens, whitespace and a `>` that is not last fail fast, a wildcard that would swallow schedule holders under a custom prefix is refused, and `*` or `>` inside a token is kept literal, as in NATS, with a warning. Consumers built per handler collapse exact subjects a wildcard covers, and a durable consumer now switches cleanly between one filter and several. Consume and dead-letter spans carry the declared pattern as `messaging.destination.template`, and `handlerMetadata.pattern` in `consumeHook` is the declared pattern instead of the full subject.

Handler metadata keys escape `=`, `*` and `>`; see [Upgrading](/docs/reference/upgrading#v31--v32).

## v3.1

Dead letters can now go back. [`JetstreamDlq`](/docs/guides/dead-letter-queue#redriving-dead-letters) lists the DLQ stream with filters, redrives what a fix has made processable to its original subject, and purges the rest. A redrive counter stops a message that keeps failing from looping, and only `purgeAll()` empties the whole DLQ. Broadcasts and recurring schedule ticks are never redriven, since replaying an old signal can roll state back.

A full stream no longer loses messages silently. Event, command and DLQ streams reject the publish with a `JetstreamPublishError` once they reach a limit, instead of evicting the oldest message nobody has processed yet. Retries now span about 100 seconds before a message is dead-lettered, so a database failover or a restarting dependency no longer sends a whole window of traffic to the DLQ.

[Destructive stream migration](/docs/guides/stream-migration) is safe with several pods. The backup stream is a real lock with a heartbeat, a pod that starts during a migration waits for it, and messages that sourcing moves out of a work-queue stream are given back if a migration fails. Errors across the transport are typed [`Jetstream<Area>Error`](/docs/reference/errors) classes with a `reason`, and on clustered JetStream a startup warning names every stream left on a single replica.

Shutdown waits for handlers already running, so a rolling deploy no longer reprocesses their messages or loses RPC replies. A JetStream-mode RPC rides out a brief disconnect instead of failing a command that still runs, a client on a named connection follows that connection's RPC mode, and a connection that closes for good is re-dialled for clients while health reports a server that cannot follow it as down.

Delivery accounting holds up under load. Messages queued behind `concurrency` stay alive instead of being redelivered and dead-lettered without a handler failing, a pod whose handlers hang hands its queue to the others, a handler that answers late on its last delivery keeps its message out of the DLQ, and commands abandoned by a crashed pod reach the DLQ instead of piling up. A recreated broadcast consumer resumes where it stopped instead of replaying the retained history, a migration pauses the stream's consumers while it copies and checks per-subject limits before deleting anything, and health reports consumers stuck in self-healing, as `degraded` by default.

Two defaults change on the first boot, the discard policy and the retry curve, and rolling back to v3.0 needs one manual step. All of it is in [Upgrading](/docs/reference/upgrading#v30--v31).

## v3.0

The headline is [multiple connections](/docs/guides/multi-connection): one service can talk to more than one NATS cluster through a `connections` map, each with its own streams, consumers, routers and backpressure budget. Health gains a per-connection breakdown, shutdown drains every connection in parallel, and two connections that would resolve the same stream fail at startup.

[Recurring schedules](/docs/guides/recurring-schedules) bring cron and interval jobs, declared on a handler or created from a client, fired by NATS 2.14 itself and kept alive across deploys and replicas. A client can also schedule a one-shot delivery far past the events stream's `max_age`.

Features an old NATS server would accept and silently ignore, such as per-message TTL on 2.10 or `scheduleAt()` on 2.11, now fail with a `JetstreamCapabilityError` instead.

Dead letters now also cover deliveries no handler settled: a message whose final attempt ended in a crash, a stopped pod or a handler outliving `ack_wait` reaches the [DLQ](/docs/guides/dead-letter-queue#deliveries-no-handler-settled) instead of sitting in the stream unnoticed. [Ack extension](/docs/guides/performance#ack-extension) takes a per-message limit, and logs when a handler reaches it.

The package loads in native ESM apps on NestJS 10 and 11, and `@opentelemetry/api` is a required peer dependency, since the transport always loaded it.

Several defaults changed. Streams reserve far less storage, retries are paced instead of firing immediately, and the dead-letter stream is on unless you opt out. Node 22 is the new minimum. What to change, and how to keep the old behaviour, is in [Upgrading](/docs/reference/upgrading#v213--v30).

## Earlier releases

Every 2.x release, newest first.

<details>
<summary>v2.12 → v2.13</summary>

**New features**

- [**Bring your own infrastructure**](/docs/guides/external-infrastructure): `provisioning: { management: ManagementMode.Manual }` binds to streams and consumers provisioned by Terraform, ArgoCD, or a platform team. The transport validates what it finds and never creates or updates it.
- **Custom names are honored.** `stream.name`, `consumer.durable_name` and subject prefixes set in a kind's overrides are now read and applied, instead of being silently ignored in favor of the naming conventions.

**Behavior changes**

- If you had `stream.name` or `consumer.durable_name` set by accident, the transport now uses those names instead of the convention-derived ones. Review your `overrides` blocks before upgrading.

**Bug fixes**

- Consumer filters that would swallow scheduled messages are rejected at boot instead of silently dropping them.
- Unfiltered consumers are treated as covering every handler subject, so binding to them no longer fails validation.
- Self-RPC, broadcast publishing and metric labels all resolve names through the same resolver, so custom names apply consistently.

</details>

<details>
<summary>v2.11 → v2.12</summary>

**New features**

- **Provisioning boot summary and errors you can act on.** Startup logs what each stream reserves, and provisioning failures name the entity, the limits involved, and what to do about it. Opt into a storage preflight to catch an over-committed file store before it bites.

**Bug fixes**

This release closed a set of silent data-loss and reliability gaps. The ones worth knowing about:

- **Destructive stream migration no longer has data-loss windows**, and services can no longer clobber the shared broadcast stream.
- **Routers subscribe before consumers start delivering**, so a consumer flushing its backlog at startup no longer drops messages onto a subject nobody is watching yet.
- **Dead-letter handling engages when `dlq` is configured without `onDeadLetter`**, unroutable messages are captured in the DLQ instead of being terminated, and `ctx.retry()` on the final delivery escalates to dead-letter handling instead of vanishing.
- **The DLQ publish is retried in-process**, and the transport no longer promises redelivery it cannot make.
- **Ack extension keeps running for backlogged messages**, and settlement failures on a degraded connection are contained instead of taking the pipeline down.
- **Scheduling fixes:** per-message TTL applies to the delivered message instead of the schedule holder, each scheduled message goes to a unique subject, and `scheduleAt` is rejected for ordered patterns.
- **NATS control headers set by user code are blocked** and stripped from DLQ republishes.
- The DLQ stream retention changed to `Limits`, and empty payloads decode as `undefined`.

</details>

<details>
<summary>v2.10 → v2.11</summary>

**New features**

- [**Prometheus metrics**](/docs/observability/metrics): built-in `prom-client`-based metrics covering throughput (`jetstream_messages_received_total`, `jetstream_publish_total`, `jetstream_messages_dead_letter_total`), latency histograms (`jetstream_handler_duration_seconds`, `jetstream_publish_duration_seconds`, `jetstream_rpc_duration_seconds`), and consumer lag gauges (`jetstream_consumer_num_pending`, `jetstream_stream_messages`, etc.). Enable via `forRoot({ metrics: true })`. Writes to `prom-client`'s global `register` by default, so pairing with `@willsoto/nestjs-prometheus` is zero-config. Adds `TransportEvent.HandlerCompleted`, `TransportEvent.Published`, and `TransportEvent.RpcCompleted` to the public `TransportHooks` surface for users who want to subscribe directly.

**Peer dependency (optional)**

- **`prom-client`** is now declared as an **optional peer dependency** (`^15.0.0`). Required only when `metrics` is enabled. The transport never imports it when `metrics` is omitted or `false`, so applications that do not use the metrics feature pay nothing: zero bundle weight and zero runtime cost.

**Documentation reorganization**

- The `Distributed Tracing` guide moved from `/docs/guides/distributed-tracing` to **`/docs/observability/tracing`**. The new top-level **Observability** section in the sidebar groups both tracing and metrics under a single heading with a shared overview page. Bookmarks and external links to the old path should be updated.

No breaking API changes. Existing applications upgrade by bumping the dependency.

</details>

<details>
<summary>v2.9 → v2.10</summary>

**New features**

- [**Distributed tracing with OpenTelemetry**](/docs/observability/tracing): every publish, consume, and RPC round-trip now produces an OpenTelemetry span. W3C Trace Context propagates through NATS message headers, so a single trace flows end-to-end across services. Activates automatically the moment your application registers an OpenTelemetry SDK (Sentry, Datadog, NodeSDK, etc.); zero runtime cost when no SDK is registered. Configurable through `forRoot({ otel: ... })`.
- [**Header contract**](/docs/reference/header-contract): formal documentation of the NATS message headers the transport reads and writes. Use this as the integration spec when publishing to (or consuming from) the transport from other languages (Go, Python, etc.).

**Peer dependency (optional)**

- **`@opentelemetry/api`** is now declared as an **optional peer dependency**. Applications that already register an OpenTelemetry SDK (`@sentry/node`, `@datadog/tracer`, `@opentelemetry/sdk-node`, etc.) bring it in transitively; no action needed. Applications that want to use the library's distributed-tracing feature and do not already have an OTel SDK must install `@opentelemetry/api` at the same major version (`^1.9.0`). This avoids the silent "no-op tracer" trap where two copies of the API live in `node_modules` and the global tracer singleton refuses the mismatched version.

**Behavior changes (non-breaking API, observable in logs/APM)**

- **Reduced internal logging.** The `logger.error` sites that duplicated existing `TransportHooks` events have been removed. The hook is now the single observability channel for those events. If you relied on those log lines for monitoring, register the relevant hook (`error`, `rpcTimeout`, `deadLetter`).
- **Error classification on OTel spans.** When OpenTelemetry is enabled, handler throws of `RpcException` and `HttpException` produce `OK` spans with `jetstream.rpc.reply.has_error` and `jetstream.rpc.reply.error.code` attributes; they are treated as expected business outcomes per the RPC contract. Bare `Error` throws produce `ERROR` spans with `recordException`. This keeps APM error rates clean for known business denials while loud-failing on real bugs.
- **TransportEvent.Error now fires on every handler throw**, both event and RPC paths. Previously only some paths emitted it. If you have an `error` hook registered, it will now receive these (which is what most users want).
- **`RpcConfig.timeout` in JetStream mode now bounds `connect + RPC`.** Previously the JetStream-mode per-request deadline only started after `await connect()` resolved, which meant a permanent NATS outage could accumulate pending RPCs indefinitely. The deadline is now armed immediately so callers always see a timeout. Core-mode RPC still relies on `nats.js`'s own `nc.request({ timeout })`, which starts after `connect()` resolves. Against Core mode, a permanent outage wants `maxReconnectAttempts` set, so the retry loop stops at the protocol layer.

No breaking API changes. Existing applications upgrade by bumping the dependency.

</details>

<details>
<summary>v2.8 → v2.9</summary>

**Notable change**

:::warning Broadcast `max_age` drops from 1 day to 1 hour
Broadcast messages stay relevant for minutes, not days, so an hour of catch-up covers a pod that just started at a fraction of the storage. This is a mutable property, **existing streams update automatically on next application startup**. If you need a longer retention window, override it explicitly:

```typescript
broadcast: { stream: { max_age: toNanos(1, 'days') } }
```

:::

**New features**

- [**Built-in Dead Letter Queue stream**](/docs/guides/dead-letter-queue#built-in-dlq-stream): add the `dlq: { stream }` option to `forRoot()` and the library provisions a dedicated DLQ stream on startup. Exhausted messages are automatically republished with tracking headers (`x-dead-letter-reason`, `x-original-subject`, `x-original-stream`, `x-failed-at`, `x-delivery-count`). The `onDeadLetter` callback remains available as a standalone option or as a notification/safety-net hook when combined with the DLQ stream.
- [**Per-message TTL**](/docs/guides/per-message-ttl): `JetstreamRecordBuilder.ttl(duration)` sets the `Nats-TTL` header (NATS 2.11+), allowing individual messages to expire independently of the stream's `max_age`. Requires `allow_msg_ttl: true` on the target stream.
- [**Handler metadata registry (NATS KV)**](/docs/patterns/handler-metadata): with the `metadata` option on, every registered `@EventPattern` and `@MessagePattern` handler is published to a NATS KV bucket at startup. Other services discover them there, with no separate service registry.
- [**Stream migration**](/docs/guides/stream-migration): automatic blue-green stream recreation for immutable property changes (`storage`, `retention`, etc.). Enable with `allowDestructiveMigration: true` on a per-stream basis.
- **Consumer self-healing auto-recreation**: consumers deleted externally (via NATS CLI, cluster issues) are automatically recreated on the next poll. Migration-aware: waits during active stream migrations.
- **`StreamConfigOverrides` type**, which stops anyone overriding `retention` (transport-controlled).
- **`NatsErrorCode` enum** for NATS JetStream API error codes, so error handling code can switch on typed constants instead of magic strings.

No breaking changes.

</details>

<details>
<summary>v2.7 → v2.8</summary>

**Breaking change:** migrated from `nats` package to `@nats-io/*` scoped packages (v3.x).

This is an internal change: the library re-exports everything users need. If you import types directly from `nats` in your own code, update them:

```diff
- import { JsMsg, NatsConnection } from 'nats';
+ import { JsMsg } from '@nats-io/jetstream';
+ import { NatsConnection } from '@nats-io/transport-node';
```

**New features**

- [Message scheduling](/docs/guides/scheduling): one-shot delayed delivery via `scheduleAt()` (requires NATS >= 2.12)
- `allow_msg_schedules` stream config option

</details>

<details>
<summary>v2.6 → v2.7</summary>

v2.7 added handler-controlled settlement, a way to ack, nak, or terminate a message without throwing.

**New features**

- Handler-controlled settlement via [`ctx.retry()` and `ctx.terminate()`](/docs/guides/handler-context#controlling-message-settlement): control message acknowledgment without throwing errors
- Metadata getters on [`RpcContext`](/docs/guides/handler-context#jetstream-message-info): `getDeliveryCount()`, `getStream()`, `getSequence()`, `getTimestamp()`, `getCallerName()`

No breaking changes.

</details>

<details>
<summary>v2.5 → v2.6</summary>

v2.6 was the performance release, concurrency control, ack extension, and reworked defaults for reconnection and compression.

**New features**

- Configurable [concurrency](/docs/guides/performance#concurrency-control) for event/broadcast/RPC processing
- [Ack extension](/docs/guides/performance#ack-extension) (`ackExtension: true`) for long-running handlers
- Consume options passthrough for advanced prefetch tuning
- Heartbeat monitoring with automatic consumer restart
- S2 stream compression enabled by default (see [Stream Defaults](/docs/reference/default-configs#stream-defaults))
- Performance connection defaults (unlimited reconnect, 1s interval)

No breaking changes.

</details>

<details>
<summary>v2.4 → v2.5</summary>

**Breaking change:** `nanos()` renamed to `toNanos()`.

```diff
- import { nanos } from '@horizon-republic/nestjs-jetstream';
+ import { toNanos } from '@horizon-republic/nestjs-jetstream';

  consumer: {
-   ack_wait: nanos(30, 'seconds'),
+   ack_wait: toNanos(30, 'seconds'),
  }
```

</details>

<details>
<summary>v2.3 → v2.4</summary>

**New features**

- Ordered events (`ordered:` prefix, `DeliverPolicy` options)
- Custom message IDs via `setMessageId()` for publish-side deduplication
- Documentation site (Docusaurus)

No breaking changes.

</details>

<details>
<summary>v2.1 → v2.2</summary>

**New features**

- Dead letter queue support via `onDeadLetter` callback
- `DeadLetterInfo` interface with full message context

No breaking changes.

</details>

## See also

- [Migration Guide](/docs/guides/migration): switching from `@nestjs/microservices` NATS to this library
- [GitHub Releases](https://github.com/HorizonRepublic/nestjs-jetstream/releases): full change history with commit-level detail
