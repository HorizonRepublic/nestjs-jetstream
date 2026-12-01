import { Logger } from '@nestjs/common';

import type { JsMsg } from '@nats-io/jetstream';

import { faker } from '@faker-js/faker';
import { createMock } from '@golevelup/ts-vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { ConcurrencyGate } from '../concurrency-gate';
import type { ConcurrencyGateOptions } from '../routing.types';

const MAX_TIMER_DELAY_MS = 2_147_483_647;

const makeMsg = (subject: string, deliveryCount = 1): JsMsg =>
  createMock<JsMsg>({ subject, info: { deliveryCount }, nak: vi.fn() });

/** Final deliveries in these tests are the ones on their fifth attempt. */
const isFinalDelivery = (msg: JsMsg): boolean => msg.info.deliveryCount >= 5;

const gateOf = (overrides: Partial<ConcurrencyGateOptions> = {}): ConcurrencyGate =>
  new ConcurrencyGate({
    maxActive: 1,
    route: vi.fn(),
    parkTimer: null,
    logger: createMock<Logger>(),
    label: 'ev',
    isFinalDelivery,
    stallHandBackDelayMs: 2_000,
    ...overrides,
  });

interface Deferred {
  promise: Promise<void>;
  resolve(): void;
}

const deferred = (): Deferred => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });

  return { promise, resolve };
};

/** A gate whose only slot is held by a handler that settles on `release()`. */
interface HungGate {
  readonly sut: ConcurrencyGate;
  readonly route: Mock;
  readonly stopTimer: Mock;
  release(): void;
}

describe(ConcurrencyGate, () => {
  afterEach(vi.resetAllMocks);

  describe('routing', () => {
    it('should run synchronous routes without consuming a slot afterwards', () => {
      // Given
      const route = vi.fn().mockReturnValue(undefined);
      const sut = gateOf({ route });

      // When
      sut.push(makeMsg('a'));
      sut.push(makeMsg('b'));

      // Then: both routed immediately, nothing parked
      expect(route).toHaveBeenCalledTimes(2);
    });

    it('should park messages beyond the limit and drain them FIFO', async () => {
      // Given: maxActive 1, async route we settle manually
      const gates: Deferred[] = [];
      const order: string[] = [];
      const route = vi.fn((msg: JsMsg) => {
        order.push(msg.subject);
        const d = deferred();

        gates.push(d);

        return d.promise;
      });
      const sut = gateOf({ route });

      // When: three messages arrive while the first is in flight
      sut.push(makeMsg('first'));
      sut.push(makeMsg('second'));
      sut.push(makeMsg('third'));

      expect(order).toEqual(['first']);

      gates[0]!.resolve();
      await new Promise(process.nextTick);

      expect(order).toEqual(['first', 'second']);

      gates[1]!.resolve();
      await new Promise(process.nextTick);

      // Then: strict FIFO
      expect(order).toEqual(['first', 'second', 'third']);
    });

    it('should not leak the slot when a route throws synchronously', () => {
      // Given
      const route = vi
        .fn()
        .mockImplementationOnce(() => {
          throw new Error('boom');
        })
        .mockReturnValue(undefined);
      const sut = gateOf({ route });

      // When
      sut.push(makeMsg('a'));
      sut.push(makeMsg('b'));

      // Then: the second message still routes
      expect(route).toHaveBeenCalledTimes(2);
    });
  });

  describe('backlog warning', () => {
    it('should warn once when the backlog crosses the threshold and re-arm after draining', async () => {
      // Given: one message in flight, a thousand parked
      const warnSpy = vi.spyOn(Logger.prototype, 'warn');
      const d = deferred();
      const route = vi.fn().mockReturnValueOnce(d.promise).mockReturnValue(undefined);
      const sut = gateOf({ route, logger: new Logger('test') });

      sut.push(makeMsg('in-flight'));

      // When: cross the threshold
      for (let i = 0; i < 1_000; i += 1) {
        sut.push(makeMsg(`parked-${i}`));
      }

      // Then: a single warning despite further arrivals
      expect(warnSpy).toHaveBeenCalledOnce();

      sut.push(makeMsg('parked-final'));

      expect(warnSpy).toHaveBeenCalledOnce();

      // When: drain everything (remaining routes are synchronous)
      d.resolve();
      await new Promise(process.nextTick);

      // Then: warning re-arms once the backlog is below the threshold again
      sut.push(makeMsg('round-two'));

      expect(route).toHaveBeenCalledTimes(1_003);
    });
  });

  describe('dispose()', () => {
    it('should hand back parked messages that can be redelivered', () => {
      // Given: limit 0 parks everything; every parked message gets a timer
      const stopTimer = vi.fn();
      const route = vi.fn();
      const sut = gateOf({ maxActive: 0, route, parkTimer: vi.fn().mockReturnValue(stopTimer) });
      const parked = [makeMsg('a'), makeMsg('b', 4)];

      for (const msg of parked) sut.push(msg);

      // When
      sut.dispose();

      // Then: both go back to the server at once, nothing was routed
      expect(stopTimer).toHaveBeenCalledTimes(2);
      for (const msg of parked) expect(msg.nak).toHaveBeenCalledWith();
      expect(route).not.toHaveBeenCalled();
    });

    it('should run parked final deliveries instead of handing them back', async () => {
      // Given: one slot held, a final delivery and a redeliverable one parked behind it
      const running = deferred();
      const route = vi.fn().mockReturnValueOnce(running.promise).mockReturnValue(undefined);
      const sut = gateOf({ route });
      const final = makeMsg('final', 5);
      const retryable = makeMsg('retryable', 2);

      sut.push(makeMsg('running'));
      sut.push(final);
      sut.push(retryable);

      // When the gate is disposed and the running handler then settles
      sut.dispose();
      running.resolve();
      await sut.whenDrained();

      // Then the final delivery ran here and only the other one went back
      expect(final.nak).not.toHaveBeenCalled();
      expect(route).toHaveBeenCalledWith(final);
      expect(retryable.nak).toHaveBeenCalledOnce();
      expect(route).not.toHaveBeenCalledWith(retryable);
    });

    it('should give up parked final deliveries when abandoned', async () => {
      // Given a disposed gate still holding a final delivery behind a running handler
      const running = deferred();
      const stopTimer = vi.fn();
      const route = vi.fn().mockReturnValueOnce(running.promise).mockReturnValue(undefined);
      const sut = gateOf({ route, parkTimer: vi.fn().mockReturnValue(stopTimer) });
      const final = makeMsg('final', 5);

      sut.push(makeMsg('running'));
      sut.push(final);
      sut.dispose();

      // When the shutdown budget runs out, then the running handler settles late
      sut.abandon();
      running.resolve();
      await new Promise(process.nextTick);

      // Then the parked message stopped being extended and never ran
      expect(stopTimer).toHaveBeenCalledOnce();
      expect(route).not.toHaveBeenCalledWith(final);
      await expect(sut.whenDrained()).resolves.toBeUndefined();
    });

    it('should report drained at once when nothing is parked', async () => {
      // Given
      const sut = gateOf();

      // When
      sut.dispose();

      // Then
      await expect(sut.whenDrained()).resolves.toBeUndefined();
    });
  });

  describe('stalled handlers', () => {
    const STALL_MS = 60_000;

    const hungGate = (overrides: Partial<ConcurrencyGateOptions> = {}): HungGate => {
      const hung = deferred();
      const stopTimer = vi.fn();
      const route = vi.fn().mockReturnValueOnce(hung.promise).mockReturnValue(undefined);
      const sut = gateOf({
        route,
        parkTimer: vi.fn().mockReturnValue(stopTimer),
        stallLimitMs: STALL_MS,
        ...overrides,
      });

      return { sut, route, stopTimer, release: hung.resolve };
    };

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should hand the backlog back with a delay once no slot frees within the stall limit', async () => {
      // Given a hung handler holding the only slot and two parked messages
      vi.useFakeTimers();
      const delay = faker.number.int({ min: 1_000, max: 30_000 });
      const { sut, stopTimer } = hungGate({ stallHandBackDelayMs: delay });
      const parked = [makeMsg('b'), makeMsg('c', 3)];

      sut.push(makeMsg('a'));
      for (const msg of parked) sut.push(msg);

      // When the stall limit passes
      await vi.advanceTimersByTimeAsync(STALL_MS);

      // Then the parked messages stop being extended and go back, paced
      expect(stopTimer).toHaveBeenCalledTimes(2);
      for (const msg of parked) expect(msg.nak).toHaveBeenCalledWith(delay);
    });

    it('should hand back messages arriving while stalled with a delay, until a slot frees', async () => {
      // Given a gate already stalled
      vi.useFakeTimers();
      const { sut, release } = hungGate();

      sut.push(makeMsg('a'));
      await vi.advanceTimersByTimeAsync(STALL_MS);

      // When a message arrives during the stall
      const during = makeMsg('during');

      sut.push(during);

      // Then it goes back, paced instead of bouncing straight back to this pod
      expect(during.nak).toHaveBeenCalledWith(2_000);

      // And once the slot frees, new messages park again
      release();
      await vi.advanceTimersByTimeAsync(0);
      sut.push(makeMsg('busy'));
      const after = makeMsg('after');

      sut.push(after);
      expect(after.nak).not.toHaveBeenCalled();
    });

    it('should keep final deliveries parked through a stall and run them once a slot frees', async () => {
      // Given a stalled gate
      vi.useFakeTimers();
      const { sut, route, release } = hungGate();
      const parkedFinal = makeMsg('parked-final', 5);

      sut.push(makeMsg('a'));
      sut.push(parkedFinal);
      await vi.advanceTimersByTimeAsync(STALL_MS);

      // When another final delivery arrives during the stall, then the slot frees
      const arrivingFinal = makeMsg('arriving-final', 5);

      sut.push(arrivingFinal);
      release();
      await vi.advanceTimersByTimeAsync(0);

      // Then neither was handed back, and both ran here
      expect(parkedFinal.nak).not.toHaveBeenCalled();
      expect(arrivingFinal.nak).not.toHaveBeenCalled();
      expect(route).toHaveBeenCalledWith(parkedFinal);
      expect(route).toHaveBeenCalledWith(arrivingFinal);
    });

    it('should warn once and keep quiet while final deliveries keep arriving during a stall', async () => {
      // Given a stalled gate
      vi.useFakeTimers();
      const logger = createMock<Logger>();
      const { sut } = hungGate({ logger });

      sut.push(makeMsg('a'));
      sut.push(makeMsg('parked'));
      await vi.advanceTimersByTimeAsync(STALL_MS);

      // When final deliveries keep arriving
      for (let i = 0; i < 5; i += 1) sut.push(makeMsg(`final-${i}`, 5));
      await vi.advanceTimersByTimeAsync(0);

      // Then the stall was reported once, not per arrival
      expect(logger.warn).toHaveBeenCalledOnce();
    });

    it('should hand back a very large backlog without exceeding the call stack', async () => {
      // Given a million parked messages, half of them final deliveries
      vi.useFakeTimers();
      const nak = vi.fn();
      const { sut } = hungGate({ parkTimer: null });

      sut.push(makeMsg('a'));
      for (let i = 0; i < 1_000_000; i += 1) {
        const plain = { subject: 'bulk', info: { deliveryCount: i % 2 === 0 ? 5 : 1 }, nak };

        sut.push(plain as unknown as JsMsg);
      }

      // When the stall limit passes, Then the release does not throw
      await expect(vi.advanceTimersByTimeAsync(STALL_MS)).resolves.toBeDefined();
      expect(nak).toHaveBeenCalledTimes(500_000);
    });

    it('should keep the backlog while handlers make progress', async () => {
      // Given a backlog behind a handler that is not hung yet
      vi.useFakeTimers();
      const { sut } = hungGate();
      const parked = makeMsg('b');

      sut.push(makeMsg('a'));
      sut.push(parked);

      // When less than the stall limit passes
      await vi.advanceTimersByTimeAsync(STALL_MS - 1);

      // Then it is still waiting for the slot
      expect(parked.nak).not.toHaveBeenCalled();
    });

    it('should never arm a timer past the platform limit for a very long stall limit', () => {
      // Given a stall limit of 30 days, beyond what setTimeout can hold
      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
      const { sut } = hungGate({ stallLimitMs: 30 * 86_400_000 });

      // When a message parks and arms the stall timer
      sut.push(makeMsg('a'));
      sut.push(makeMsg('b'));

      // Then the delay is clamped instead of overflowing to an immediate fire
      const delays = setTimeoutSpy.mock.calls.map((call) => call[1] ?? 0);

      expect(delays.length).toBeGreaterThan(0);
      expect(Math.max(...delays)).toBeLessThanOrEqual(MAX_TIMER_DELAY_MS);
      sut.dispose();
    });
  });
});
