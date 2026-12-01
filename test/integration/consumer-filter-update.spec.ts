import { Controller, type INestApplication } from '@nestjs/common';
import { MessagePattern } from '@nestjs/microservices';

import { jetstreamManager } from '@nats-io/jetstream';
import type { NatsConnection } from '@nats-io/transport-node';

import { firstValueFrom } from 'rxjs';
import type { StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getClientToken, JetstreamClient, StreamKind } from '../../src';
import { NameResolver } from '../../src/server/infrastructure/name-resolver';
import { cleanupStreams, createNatsConnection, createTestApp, uniqueServiceName } from './helpers';
import { startNatsContainer } from './nats-container';

@Controller()
class ExactController {
  @MessagePattern('orders.created')
  created(): string {
    return 'created';
  }

  @MessagePattern('orders.cancelled')
  cancelled(): string {
    return 'cancelled';
  }
}

@Controller()
class WildcardController {
  @MessagePattern('orders.*')
  order(): string {
    return 'wildcard';
  }

  @MessagePattern('orders.created')
  created(): string {
    return 'created';
  }
}

@Controller()
class PaymentsController {
  @MessagePattern('payments.*')
  payment(): string {
    return 'payment';
  }
}

@Controller()
class RefundsController {
  @MessagePattern('orders.created')
  created(): string {
    return 'created';
  }

  @MessagePattern('orders.refunded')
  refunded(): string {
    return 'refunded';
  }
}

type FilterController =
  | typeof ExactController
  | typeof WildcardController
  | typeof PaymentsController
  | typeof RefundsController;

type ReplyProbe = [pattern: string, reply: string];

interface FilterStep {
  controller: FilterController;
  filters: string[];
  probes: ReplyProbe[];
}

describe('Consumer filter updates', () => {
  let container: StartedTestContainer | undefined;
  let port: number;
  let nc: NatsConnection | undefined;

  beforeAll(async () => {
    ({ container, port } = await startNatsContainer());
    nc = await createNatsConnection(port);
  });

  afterAll(async () => {
    try {
      await nc?.drain();
    } finally {
      await container?.stop();
    }
  });

  it('switches a persisted consumer between multiple filters and one wildcard', async () => {
    if (!nc) throw new Error('NATS connection was not initialized during setup');

    const name = uniqueServiceName();
    const prefix = `company.${name}.rpc.`;
    const rpc = { mode: 'jetstream' as const, subjectPrefix: prefix };
    const names = new NameResolver({ name, servers: [], rpc });
    const jsm = await jetstreamManager(nc);
    let app: INestApplication | undefined;

    try {
      for (const controller of [ExactController, WildcardController, ExactController]) {
        const started = await createTestApp({ name, port, rpc }, [controller], [name]);

        app = started.app;

        const info = await jsm.consumers.info(
          names.streamName(StreamKind.Command),
          names.consumerName(StreamKind.Command),
        );
        const client = started.module.get<JetstreamClient>(getClientToken(name));
        const wildcard = controller === WildcardController;

        expect(info.config.filter_subject ?? '').toBe(wildcard ? `${prefix}orders.*` : '');
        expect(info.config.filter_subjects ?? []).toEqual(
          wildcard ? [] : [`${prefix}orders.created`, `${prefix}orders.cancelled`],
        );

        await expect(firstValueFrom(client.send('orders.created', {}))).resolves.toBe('created');
        await expect(firstValueFrom(client.send('orders.cancelled', {}))).resolves.toBe(
          wildcard ? 'wildcard' : 'cancelled',
        );
        await app.close();
        app = undefined;
      }
    } finally {
      await app?.close();
      await cleanupStreams(nc, name);
    }
  });

  it('replaces the stored filter on every single/multiple transition', async () => {
    if (!nc) throw new Error('NATS connection was not initialized during setup');

    // Given: a persisted consumer reconfigured through every filter shape change
    const name = uniqueServiceName();
    const prefix = `company.${name}.rpc.`;
    const rpc = { mode: 'jetstream' as const, subjectPrefix: prefix };
    const names = new NameResolver({ name, servers: [], rpc });
    const jsm = await jetstreamManager(nc);
    const steps: FilterStep[] = [
      {
        controller: WildcardController,
        filters: ['orders.*'],
        probes: [['orders.created', 'created']],
      },
      {
        controller: PaymentsController,
        filters: ['payments.*'],
        probes: [['payments.captured', 'payment']],
      },
      {
        controller: ExactController,
        filters: ['orders.created', 'orders.cancelled'],
        probes: [['orders.cancelled', 'cancelled']],
      },
      {
        controller: RefundsController,
        filters: ['orders.created', 'orders.refunded'],
        probes: [['orders.refunded', 'refunded']],
      },
      {
        controller: PaymentsController,
        filters: ['payments.*'],
        probes: [['payments.captured', 'payment']],
      },
    ];
    let app: INestApplication | undefined;

    try {
      for (const step of steps) {
        // When: the service restarts with the next handler set
        const started = await createTestApp({ name, port, rpc }, [step.controller], [name]);

        app = started.app;

        const info = await jsm.consumers.info(
          names.streamName(StreamKind.Command),
          names.consumerName(StreamKind.Command),
        );
        const client = started.module.get<JetstreamClient>(getClientToken(name));
        const expected = step.filters.map((f) => `${prefix}${f}`);
        const stored = info.config.filter_subject
          ? [info.config.filter_subject]
          : (info.config.filter_subjects ?? []);

        // Then: only the current filter is stored, in exactly one of the two fields
        expect(stored).toEqual(expected);
        expect(Boolean(info.config.filter_subject)).toBe(expected.length === 1);

        for (const [pattern, reply] of step.probes) {
          await expect(firstValueFrom(client.send(pattern, {}))).resolves.toBe(reply);
        }

        await app.close();
        app = undefined;
      }
    } finally {
      await app?.close();
      await cleanupStreams(nc, name);
    }
  });
});
