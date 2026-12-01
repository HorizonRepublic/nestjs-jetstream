---
slug: /
sidebar_position: 1
sidebar_label: "Introduction"
title: "NestJS NATS JetStream Transport"
description: "A NestJS microservice transport for NATS JetStream: durable workqueue events, broadcast, ordered delivery, Core or JetStream RPC and dead letter queues."
schema:
  type: Article
  headline: "NestJS NATS JetStream Transport"
  description: "A NestJS microservice transport for NATS JetStream: durable workqueue events, broadcast, ordered delivery, Core or JetStream RPC and dead letter queues."
  datePublished: "2026-03-21"
  dateModified: "2026-12-01"
---

# NestJS NATS JetStream transport

`@horizon-republic/nestjs-jetstream` is a NestJS microservice transport for NATS JetStream. You keep `@EventPattern`, `@MessagePattern`, `client.emit()` and `client.send()`; underneath, messages are stored in JetStream streams, acknowledged only after the handler resolves, retried on a bounded curve and dead-lettered when they run out of attempts.

NestJS' [built-in NATS transport](https://docs.nestjs.com/microservices/nats) runs on Core NATS: it loses messages on pod restart, never retries, and leaves nothing to debug with. [Why JetStream?](/docs/getting-started/why-jetstream) draws the line where Core NATS stops being enough, and where the built-in transport is still the right call.

## What it looks like

Register the module once, attach the strategy in `main.ts`, and write handlers with the decorators you already know:

```typescript title="app.module.ts"
import { Module } from '@nestjs/common';
import { JetstreamModule } from '@horizon-republic/nestjs-jetstream';

@Module({
  imports: [
    JetstreamModule.forRoot({ name: 'orders', servers: ['nats://localhost:4222'] }),
    JetstreamModule.forFeature({ name: 'orders' }), // client for emit() and send()
  ],
  controllers: [OrdersController],
})
export class AppModule {}
```

```typescript title="orders.controller.ts"
@Controller()
export class OrdersController {
  @EventPattern('order.created')
  async onCreated(@Payload() order: Order): Promise<void> {
    await this.billing.charge(order); // a throw is retried, then dead-lettered
  }

  @MessagePattern('order.get')
  getOrder(@Payload() data: { id: number }): OrderView {
    return this.orders.find(data.id); // the return value is the RPC reply
  }
}
```

```typescript title="main.ts"
app.connectMicroservice({ strategy: app.get(JetstreamStrategy) }, { inheritAppConfig: true });
app.enableShutdownHooks();
await app.startAllMicroservices();
```

On boot the transport creates the streams and durable consumers this service needs, named after `name`. By default an event gets five attempts with redeliveries 2, 10, 30 and 60 seconds apart, then lands in a dead-letter stream with its original headers. The full walkthrough is in the [Quick Start](/docs/getting-started/quick-start).

## Pick your path

| You want to                                        | Start here                                                                                                                             |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Decide whether you need JetStream at all           | [Why JetStream?](/docs/getting-started/why-jetstream)                                                                                  |
| Get a service running in five minutes              | [Installation](/docs/getting-started/installation), then [Quick Start](/docs/getting-started/quick-start)                              |
| Move off the built-in `@nestjs/microservices` NATS | [Migrate from NestJS NATS](/docs/guides/migration)                                                                                     |
| Hand each event to one replica, with retries       | [Workqueue events](/docs/patterns/events)                                                                                              |
| Deliver an event to every service                  | [Broadcast events](/docs/patterns/broadcast)                                                                                           |
| Keep strict order for projections                  | [Ordered events](/docs/patterns/ordered-events)                                                                                        |
| Call another service and wait for the answer       | [RPC in Core or JetStream mode](/docs/patterns/rpc)                                                                                    |
| Delay, schedule or expire messages                 | [Scheduling overview](/docs/guides/scheduling-overview)                                                                                |
| Run it in production                               | [Graceful shutdown](/docs/guides/graceful-shutdown), [health checks](/docs/guides/health-checks), [observability](/docs/observability) |
| Upgrade to a newer release                         | [Release notes](/docs/reference/release-notes) and [upgrading guide](/docs/reference/upgrading)                                        |

## "I need the exact key"

[Module configuration](/docs/reference/module-configuration) for every option and default, [header contract](/docs/reference/header-contract) for every header the transport reads and writes, [default configs](/docs/reference/default-configs) for the stream and consumer values you inherit. Or press <kbd>⌘K</kbd> and type the name.

## "Something is wrong in prod"

By symptom:

| Symptom                       | Start here                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Messages disappear on deploy  | [Graceful shutdown](/docs/guides/graceful-shutdown)                                                                        |
| Consumer lag climbing         | [Consumer issues](/docs/guides/troubleshooting#consumer-issues), [performance](/docs/guides/performance)                   |
| Everything dead-letters       | [Dead letter queue](/docs/guides/dead-letter-queue), [DLQ troubleshooting](/docs/guides/troubleshooting#dead-letter-queue) |
| RPC calls time out            | [RPC issues](/docs/guides/troubleshooting#rpc-issues)                                                                      |
| Handlers never fire           | [Startup issues](/docs/guides/troubleshooting#startup-issues)                                                              |
| Stream config change rejected | [Stream migration](/docs/guides/stream-migration)                                                                          |

## "Is this production-ready?"

[Why JetStream?](/docs/getting-started/why-jetstream) states the trade-offs. [Testing](/docs/development/testing) covers what the suite exercises against a real NATS server, and the [compatibility table](/docs/getting-started/installation#compatibility) lists the NestJS, Node.js and NATS versions CI runs it on.

:::tip Runnable examples
The repository has [thirteen self-contained demos](https://github.com/HorizonRepublic/nestjs-jetstream/tree/main/examples), one per feature, from basic events to multiple connections, cron schedules and wildcard patterns. Clone and run.
:::
