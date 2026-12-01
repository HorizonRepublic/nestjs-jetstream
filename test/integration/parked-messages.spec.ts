import { Controller, INestApplication } from '@nestjs/common';
import { ClientProxy, Ctx, EventPattern, MessagePattern, Payload } from '@nestjs/microservices';

import { jetstreamManager } from '@nats-io/jetstream';
import type { NatsConnection } from '@nats-io/transport-node';

import { firstValueFrom } from 'rxjs';
import type { StartedTestContainer } from 'testcontainers';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { AckExtensionConfig, DeadLetterInfo } from '../../src';
import { getClientToken, RpcContext, StreamKind, toNanos } from '../../src';
import { NameResolver } from '../../src/server/infrastructure/name-resolver';
import {
  cleanupStreams,
  createNatsConnection,
  createTestApp,
  uniqueServiceName,
  waitForCondition,
} from './helpers';
import { startNatsContainer } from './nats-container';

const ACK_WAIT_MS = 1_000;
const HANDLER_MS = 400;
const MESSAGES = 8;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

interface Delivery {
  readonly id: number;
  readonly deliveryCount: number | undefined;
}

interface Job {
  readonly id: number;
}

/** One handler at a time, slow enough that the backlog waits past ack_wait. */
@Controller()
class QueueController {
  public readonly deliveries: Delivery[] = [];

  @EventPattern<string>('job.run')
  public async onEvent(@Payload() job: Job, @Ctx() ctx: RpcContext): Promise<void> {
    this.deliveries.push({ id: job.id, deliveryCount: ctx.getDeliveryCount() });
    await sleep(HANDLER_MS);
  }

  @MessagePattern('job.call')
  public async onCommand(@Payload() job: Job, @Ctx() ctx: RpcContext): Promise<number> {
    this.deliveries.push({ id: job.id, deliveryCount: ctx.getDeliveryCount() });
    await sleep(HANDLER_MS);

    return job.id;
  }
}

/** Lets the hung handler return once a test is done with it. */
const hang = Promise.withResolvers<void>();
const handled = new Set<number>();
let hungStarted = false;

/** The first message ever delivered hangs; the rest are recorded. */
@Controller()
class HangingFirstController {
  @EventPattern<string>('job.hang')
  public async onEvent(@Payload() job: Job): Promise<void> {
    if (!hungStarted) {
      hungStarted = true;
      await hang.promise;

      return;
    }

    handled.add(job.id);
  }
}

describe('Messages parked behind the concurrency limit', () => {
  let nc: NatsConnection;
  let container: StartedTestContainer;
  let port: number;
  let app: INestApplication | undefined;
  let serviceName: string;
  const deadLetters: DeadLetterInfo[] = [];

  const consumer = { ack_wait: toNanos(ACK_WAIT_MS / 1_000, 'seconds'), max_deliver: 3 };

  /** Waits until the server has handed every message of the kind to the worker. */
  const waitUntilDelivered = async (kind: StreamKind, count: number): Promise<void> => {
    const names = new NameResolver({ name: serviceName, servers: [], rpc: { mode: 'jetstream' } });
    const jsm = await jetstreamManager(nc);

    await waitForCondition(async () => {
      const info = await jsm.consumers.info(names.streamName(kind), names.consumerName(kind));

      return info.num_pending === 0 && info.num_ack_pending === count;
    }, 10_000);
  };

  const startEvents = async (
    ackExtension: AckExtensionConfig,
  ): Promise<{ client: ClientProxy; sut: QueueController }> => {
    const created = await createTestApp(
      {
        name: serviceName,
        port,
        events: { consumer, concurrency: 1, ackExtension },
        onDeadLetter: async (info) => {
          deadLetters.push(info);
        },
      },
      [QueueController],
      [serviceName],
    );

    app = created.app;

    return {
      client: created.module.get<ClientProxy>(getClientToken(serviceName)),
      sut: created.module.get(QueueController),
    };
  };

  beforeAll(async () => {
    ({ container, port } = await startNatsContainer());
    nc = await createNatsConnection(port);
  });

  afterAll(async () => {
    try {
      await nc.drain();
    } finally {
      await container.stop();
    }
  });

  beforeEach(() => {
    serviceName = uniqueServiceName();
    deadLetters.length = 0;
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await cleanupStreams(nc, serviceName);
  });

  it('keeps parked events alive past ack_wait when ack extension is off', async () => {
    // Given one handler slot and a backlog that takes several ack_waits to drain
    const { client, sut } = await startEvents(false);

    // When the whole backlog arrives at once
    for (let id = 0; id < MESSAGES; id++) {
      await firstValueFrom(client.emit('job.run', { id }));
    }

    // Then every event runs once, on its first delivery, and nothing is dead-lettered
    await waitForCondition(() => sut.deliveries.length >= MESSAGES, 20_000);
    await sleep(ACK_WAIT_MS * 2);

    expect(sut.deliveries).toHaveLength(MESSAGES);
    expect(sut.deliveries.every((delivery) => delivery.deliveryCount === 1)).toBe(true);
    expect(deadLetters).toHaveLength(0);
  }, 40_000);

  it('does not count queue time against ackExtension.maxDuration', async () => {
    // Given an extension cap shorter than the time the last event waits for its slot
    const { client, sut } = await startEvents({ maxDuration: ACK_WAIT_MS });

    // When the whole backlog arrives at once
    for (let id = 0; id < MESSAGES; id++) {
      await firstValueFrom(client.emit('job.run', { id }));
    }

    // Then the parked events are still delivered once each
    await waitForCondition(() => sut.deliveries.length >= MESSAGES, 20_000);
    await sleep(ACK_WAIT_MS * 2);

    expect(sut.deliveries).toHaveLength(MESSAGES);
    expect(sut.deliveries.every((delivery) => delivery.deliveryCount === 1)).toBe(true);
  }, 40_000);

  it('keeps parked commands alive past ack_wait', async () => {
    // Given JetStream RPC with one handler slot and a short ack_wait
    const created = await createTestApp(
      {
        name: serviceName,
        port,
        rpc: { mode: 'jetstream', timeout: 30_000, concurrency: 1, consumer },
        onDeadLetter: async (info) => {
          deadLetters.push(info);
        },
      },
      [QueueController],
      [serviceName],
    );

    app = created.app;
    const client = created.module.get<ClientProxy>(getClientToken(serviceName));
    const sut = created.module.get(QueueController);

    // When several commands arrive at once
    const ids = Array.from({ length: MESSAGES }, (_, id) => id);
    const replies = await Promise.all(
      ids.map((id) => firstValueFrom(client.send('job.call', { id }))),
    );

    await sleep(ACK_WAIT_MS * 2);

    // Then each one is handled once and answered, and none is dead-lettered
    expect(replies).toEqual(ids);
    expect(sut.deliveries).toHaveLength(MESSAGES);
    expect(deadLetters).toHaveLength(0);
  }, 40_000);

  it('answers parked commands when the worker shuts down mid-backlog', async () => {
    // Given a JetStream RPC worker with one slot, and a caller in another app
    const worker = await createTestApp(
      { name: serviceName, port, rpc: { mode: 'jetstream', timeout: 10_000, concurrency: 1 } },
      [QueueController],
      [],
    );

    app = worker.app;
    const sut = worker.module.get(QueueController);
    const callerName = uniqueServiceName();
    const caller = await createTestApp(
      { name: callerName, port, rpc: { mode: 'jetstream', timeout: 10_000 } },
      [],
      [serviceName],
    );
    const client = caller.module.get<ClientProxy>(getClientToken(serviceName));

    try {
      // When a backlog builds up behind the running command and the worker stops
      const ids = [0, 1, 2];
      const replies = Promise.all(ids.map((id) => firstValueFrom(client.send('job.call', { id }))));

      await waitForCondition(() => sut.deliveries.length >= 1, 10_000);
      await waitUntilDelivered(StreamKind.Command, ids.length);
      await worker.app.close();
      app = undefined;

      // Then every parked command still ran on its only delivery and was answered
      await expect(replies).resolves.toEqual(ids);
      expect(sut.deliveries.map((delivery) => delivery.id)).toEqual(ids);
    } finally {
      await caller.app.close();
      await cleanupStreams(nc, callerName);
    }
  }, 40_000);

  it('runs parked events on their final delivery when the worker shuts down', async () => {
    // Given a worker whose events get a single delivery and run one at a time
    const worker = await createTestApp(
      {
        name: serviceName,
        port,
        events: { consumer: { ...consumer, max_deliver: 1 }, concurrency: 1, ackExtension: false },
        onDeadLetter: async (info) => {
          deadLetters.push(info);
        },
      },
      [QueueController],
      [],
    );

    app = worker.app;
    const sut = worker.module.get(QueueController);
    const publisherName = uniqueServiceName();
    const publisher = await createTestApp({ name: publisherName, port }, [], [serviceName]);
    const client = publisher.module.get<ClientProxy>(getClientToken(serviceName));

    try {
      for (const id of [0, 1, 2]) {
        await firstValueFrom(client.emit('job.run', { id }));
      }

      // When the worker stops while two events are still parked
      await waitForCondition(() => sut.deliveries.length >= 1, 10_000);
      await waitUntilDelivered(StreamKind.Event, 3);
      await worker.app.close();
      app = undefined;

      // Then each ran once before shutdown finished, and none was dead-lettered
      expect(sut.deliveries.map((delivery) => delivery.id)).toEqual([0, 1, 2]);
      expect(deadLetters).toHaveLength(0);
    } finally {
      await publisher.app.close();
      await cleanupStreams(nc, publisherName);
    }
  }, 40_000);

  it('hands the backlog of a pod whose handlers hang to a healthy pod', async () => {
    // Given a pod whose only slot is held by a hung handler, with a backlog parked behind it
    const options = {
      name: serviceName,
      port,
      events: {
        consumer: { ...consumer, max_deliver: 5 },
        concurrency: 1,
        ackExtension: { maxDuration: ACK_WAIT_MS * 2 },
      },
    };
    const wedged = await createTestApp(options, [HangingFirstController], [serviceName]);

    app = wedged.app;
    const client = wedged.module.get<ClientProxy>(getClientToken(serviceName));
    const backlog = [1, 2, 3];

    await firstValueFrom(client.emit('job.hang', { id: 0 }));
    await waitForCondition(() => hungStarted, 10_000);

    for (const id of backlog) {
      await firstValueFrom(client.emit('job.hang', { id }));
    }

    await sleep(ACK_WAIT_MS);

    // When a healthy pod joins
    const healthy = await createTestApp(options, [HangingFirstController], [serviceName]);

    try {
      // Then the wedged pod hands its backlog over once its handler counts as hung
      await waitForCondition(() => backlog.every((id) => handled.has(id)), 20_000);

      expect([...handled]).toEqual(expect.arrayContaining(backlog));
    } finally {
      hang.resolve();
      await healthy.app.close();
    }
  }, 40_000);
});
