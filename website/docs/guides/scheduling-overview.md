---
sidebar_position: 1
sidebar_label: "Overview"
title: "NATS JetStream Scheduling Overview"
description: "Delayed events, one-shot and cron schedules, and per-message TTL in NestJS on NATS JetStream: which API fits which job and the NATS version it needs."
schema:
  type: Article
  headline: "NATS JetStream Scheduling Overview"
  description: "Delayed events, one-shot and cron schedules, and per-message TTL in NestJS on NATS JetStream: which API fits which job and the NATS version it needs."
  datePublished: "2026-10-23"
  dateModified: "2026-12-01"
---

# Scheduling and expiry

> **Use when:** a message should arrive later, arrive on a timetable, or stop existing after a while.
> **You get:** the API for each job and the NATS server version it needs.

NATS stores the pending message and fires it itself. No scheduler process runs in your service, and no external queue such as Bull or Agenda is involved.

| You need                                              | Use                                                                | NATS | Page                                        |
| ----------------------------------------------------- | ------------------------------------------------------------------ | ---- | ------------------------------------------- |
| Deliver one event later, within days                  | `new JetstreamRecordBuilder(data).scheduleAt(date)`                | 2.12 | [Delayed messages](./scheduling)            |
| Deliver once at a far date, cancel it by id           | `client.schedule(id, pattern, data, { at })`                       | 2.12 | [Cron and intervals](./recurring-schedules) |
| Run a handler on a cron expression or every N seconds | `@EventPattern('x', { schedule: { cron } })` or `{ everySeconds }` | 2.14 | [Cron and intervals](./recurring-schedules) |
| Start a recurring job at runtime                      | `client.schedule(id, pattern, data, { cron })`                     | 2.14 | [Cron and intervals](./recurring-schedules) |
| Let a message expire before the stream drops it       | `new JetstreamRecordBuilder(data).ttl(nanos)`                      | 2.11 | [Message TTL](./per-message-ttl)            |

On an older server each of these fails with a `JetstreamCapabilityError` instead of being ignored. The full matrix is in [NATS server versions](/docs/getting-started/installation#nats-server-versions).

## Where a pending schedule lives

A pending schedule is a stored message, and NATS cancels it without an error when that message ages out of its stream.

| API                                             | Stored in                                    | Lives until                                                                 |
| ----------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------- |
| `scheduleAt()`                                  | the events or broadcast stream of the target | that stream's `max_age`: 7 days for events, 1 hour for broadcast by default |
| `client.schedule()` and `schedule` on a handler | the target service's schedule stream         | cancelled; the stream has no `max_age`                                      |

So a delay longer than the target stream's `max_age` belongs in `client.schedule({ at })`, not in `scheduleAt()`.

## The same job, four ways

A reminder for user 42 shows how the tools differ. Each snippet assumes the target service handles `reminder.due`.

**In one hour, fire and forget.** `scheduleAt()` on the record builder; the events stream needs `allow_msg_schedules: true`:

```typescript
const record = new JetstreamRecordBuilder({ userId: 42 })
  .scheduleAt(new Date(Date.now() + 60 * 60 * 1000))
  .build();

await lastValueFrom(this.client.emit('reminder.due', record));
```

**In thirty days, with the option to cancel.** `client.schedule()` with `{ at }`, stored in the target's schedule stream, which has no `max_age`. The target handler declares `schedule: true`:

```typescript
await client.schedule('reminder-42', 'reminder.due', { userId: 42 }, { at: renewalDate });

await client.cancelSchedule('reminder-42'); // if the user renews early
```

**Every Monday at 09:00, for everyone.** A cron declared on the handler, written to NATS at boot and kept in sync across deploys:

```typescript
@EventPattern<string>('reminder.weekly', {
  schedule: { cron: '0 0 9 * * mon', timezone: 'Europe/Kyiv' },
})
async weekly(): Promise<void> {}
```

**Every Monday at 09:00, for one user who opted in.** The same cron, created from a client at runtime under an id you choose:

```typescript
await client.schedule('reminder-42', 'reminder.due', { userId: 42 }, { cron: '0 0 9 * * mon' });
```

Cron expressions run seconds first, six fields, and NATS fires on whole seconds. The syntax, intervals and tick TTL are in [Cron and intervals](./recurring-schedules).

## Expiry is a different tool

A TTL does not delay anything: the message is published and delivered at once, and NATS deletes it if no consumer has taken it before the deadline. Use [`ttl()`](./per-message-ttl) for one-time codes, session tokens or short-lived overrides, and the schedules above when the delivery itself must wait. The two combine: on a record with `scheduleAt()`, the TTL counts from the moment the schedule fires.

## What every tool shares

- **NATS fires the message.** Delivery survives a restart of your service, a rolling deploy and a scale-out, because the pending schedule lives in a stream and not in process memory.
- **Delivery is at least once.** A delayed event or a tick reaches the handler through the same retry and dead-letter path as any event, so handlers should be idempotent.
- **Version checks are strict.** A server too old for the feature fails the boot or the call with a `JetstreamCapabilityError`. In a cluster, upgrade every node first: the check reads the server the client talks to, not the stream leader.
- **RPC is excluded.** `scheduleAt()` and `ttl()` apply to `client.emit()`; on `client.send()` the transport logs a warning and ignores them.

<Example dir="06-scheduling">A notification service schedules a reminder ten seconds ahead with `scheduleAt()`; the handler logs it when NATS fires it.</Example>

## See also

- [Delayed messages](./scheduling): `scheduleAt()`, the stream flag and how holders work
- [Cron and intervals](./recurring-schedules): declared and runtime schedules, deploy order and permissions
- [Message TTL](./per-message-ttl): expiry per message
- [Default configs](/docs/reference/default-configs): the `max_age` of each stream kind
