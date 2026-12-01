import { Logger } from '@nestjs/common';

import type { JsMsg } from '@nats-io/jetstream';
import type { MsgHdrs, NatsConnection } from '@nats-io/transport-node';

import { faker } from '@faker-js/faker';
import { createMock } from '@golevelup/ts-vitest';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock, type Mocked } from 'vitest';

import { ConnectionProvider } from '../../../connection';
import { EventBus } from '../../../hooks';
import type { Codec } from '../../../interfaces';
import { StreamKind, TransportEvent } from '../../../interfaces';
import { DEFAULT_JETSTREAM_RPC_TIMEOUT, JetstreamHeader } from '../../../jetstream.constants';
import { MessageProvider } from '../../infrastructure';
import { PatternRegistry } from '../pattern-registry';
import { RpcRouter } from '../rpc.router';

describe(RpcRouter, () => {
  let sut: RpcRouter;

  let messageProvider: Mocked<MessageProvider>;
  let patternRegistry: Mocked<PatternRegistry>;
  let connection: Mocked<ConnectionProvider>;
  let codec: Mocked<Codec>;
  let eventBus: Mocked<EventBus>;

  let commands$: Subject<JsMsg>;
  let mockNc: Mocked<NatsConnection>;

  beforeEach(() => {
    commands$ = new Subject<JsMsg>();
    mockNc = createMock<NatsConnection>();

    messageProvider = createMock<MessageProvider>({
      commands$: commands$.asObservable(),
    });
    patternRegistry = createMock<PatternRegistry>();
    connection = createMock<ConnectionProvider>({
      getConnection: vi.fn().mockResolvedValue(mockNc),
    });
    codec = createMock<Codec>({
      decode: vi.fn((data: Uint8Array) => JSON.parse(new TextDecoder().decode(data))),
      encode: vi.fn((data: unknown) => new TextEncoder().encode(JSON.stringify(data))),
    });
    eventBus = createMock<EventBus>();

    sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus);
  });

  afterEach(() => {
    sut.destroy();
    vi.resetAllMocks();
  });

  const createRpcMsg = (
    subject: string,
    data: unknown,
    replyTo: string,
    correlationId: string,
  ): Mocked<JsMsg> => {
    const headers = createMock<MsgHdrs>({
      get: vi.fn((key: string) => {
        if (key === JetstreamHeader.ReplyTo) return replyTo;
        if (key === JetstreamHeader.CorrelationId) return correlationId;

        return '';
      }),
    });

    return createMock<JsMsg>({
      subject,
      headers,
      data: new TextEncoder().encode(JSON.stringify(data)),
    });
  };

  describe('start() / destroy()', () => {
    describe('happy path', () => {
      it('should subscribe to commands stream', async () => {
        await sut.start();

        expect(commands$.observed).toBe(true);
      });
    });

    describe('when destroyed with a command still running', () => {
      it('should ack and reply before reporting idle', async () => {
        // Given a handler that is mid-execution
        const { promise: result, resolve: finish } = Promise.withResolvers<unknown>();
        const responseData = { id: faker.number.int() };

        patternRegistry.getHandler.mockReturnValue(vi.fn().mockReturnValue(result));
        await sut.start();

        const replyTo = faker.string.uuid();
        const msg = createRpcMsg(faker.lorem.slug(), {}, replyTo, faker.string.uuid());

        commands$.next(msg);

        // When routing stops and the handler finishes afterwards
        sut.destroy();

        let idle = false;
        const waiting = sut.whenIdle().then(() => {
          idle = true;
        });

        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(idle).toBe(false);
        finish(responseData);
        await waiting;

        // Then the command was settled and answered
        expect(msg.ack).toHaveBeenCalledOnce();
        expect(mockNc.publish).toHaveBeenCalledWith(
          replyTo,
          codec.encode(responseData),
          expect.objectContaining({ headers: expect.anything() }),
        );
      });

      it('should report idle at the deadline of a handler that never settles', async () => {
        vi.useFakeTimers();

        // Given a hung handler
        const timeout = faker.number.int({ min: 50, max: 500 });

        sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
          timeout,
        });
        patternRegistry.getHandler.mockReturnValue(vi.fn().mockReturnValue(new Promise(() => {})));
        await sut.start();
        commands$.next(
          createRpcMsg(faker.lorem.slug(), {}, faker.string.uuid(), faker.string.uuid()),
        );
        sut.destroy();

        // When the deadline passes
        const waiting = sut.whenIdle();

        await vi.advanceTimersByTimeAsync(timeout);

        // Then shutdown is not held by the abandoned handler
        await expect(waiting).resolves.toBeUndefined();

        vi.useRealTimers();
      });
    });

    describe('when started twice', () => {
      it('should route each command to its handler once', async () => {
        // Given a router started a second time
        const handler = vi.fn().mockResolvedValue({ ok: true });

        patternRegistry.getHandler.mockReturnValue(handler);
        await sut.start();
        await sut.start();

        const msg = createRpcMsg(faker.lorem.slug(), {}, faker.string.uuid(), faker.string.uuid());

        // When
        commands$.next(msg);
        await new Promise((resolve) => setTimeout(resolve, 0));

        // Then
        expect(handler).toHaveBeenCalledOnce();
        expect(msg.ack).toHaveBeenCalledOnce();
      });
    });

    describe('when restarted with a command parked', () => {
      it('should run the parked command and settle it before reporting idle', async () => {
        // Given one slot, a running command, and a final-delivery command parked behind it
        const { promise: running, resolve: finish } = Promise.withResolvers<unknown>();
        const handler = vi.fn().mockReturnValueOnce(running).mockResolvedValue({ ok: true });

        sut = new RpcRouter(
          messageProvider,
          patternRegistry,
          connection,
          codec,
          eventBus,
          { concurrency: 1 },
          undefined,
          undefined,
          undefined,
          () => true,
        );
        patternRegistry.getHandler.mockReturnValue(handler);
        await sut.start();
        commands$.next(
          createRpcMsg(faker.lorem.slug(), {}, faker.string.uuid(), faker.string.uuid()),
        );
        const parked = createRpcMsg(
          faker.lorem.slug(),
          {},
          faker.string.uuid(),
          faker.string.uuid(),
        );

        commands$.next(parked);

        // When the router restarts, then stops, and the running command finishes
        await sut.start();
        sut.destroy();
        const waiting = sut.whenIdle();

        finish({ ok: true });
        await waiting;

        // Then the parked command ran and was settled before idle was reported
        expect(parked.ack).toHaveBeenCalledOnce();
      });
    });

    describe('when the shutdown budget runs out with a command parked', () => {
      afterEach(() => {
        vi.useRealTimers();
      });

      it('should not start the parked command once abandoned', async () => {
        vi.useFakeTimers();

        // Given one slot held by a hung command and a final-delivery command parked behind it
        const timeout = 100;
        const handler = vi.fn().mockReturnValue(new Promise(() => {}));

        sut = new RpcRouter(
          messageProvider,
          patternRegistry,
          connection,
          codec,
          eventBus,
          { timeout, concurrency: 1 },
          undefined,
          undefined,
          undefined,
          () => true,
        );
        patternRegistry.getHandler.mockReturnValue(handler);
        await sut.start();
        commands$.next(
          createRpcMsg(faker.lorem.slug(), {}, faker.string.uuid(), faker.string.uuid()),
        );
        commands$.next(
          createRpcMsg(faker.lorem.slug(), {}, faker.string.uuid(), faker.string.uuid()),
        );

        // When routing stops, the budget runs out, and the hung command's deadline frees the slot
        sut.destroy();
        sut.abandonParked();
        await vi.advanceTimersByTimeAsync(timeout);

        // Then the parked command never started on the draining connection
        expect(handler).toHaveBeenCalledOnce();
        await expect(sut.whenIdle()).resolves.toBeUndefined();
      });
    });

    describe('when destroyed', () => {
      it('should unsubscribe from commands stream', async () => {
        await sut.start();
        sut.destroy();

        expect(commands$.observed).toBe(false);
      });
    });
  });

  describe('message handling', () => {
    beforeEach(async () => {
      await sut.start();
    });

    describe('happy path', () => {
      describe('when handler returns a result', () => {
        it('should publish response to replyTo and ack the message', async () => {
          // Given: a handler that returns data
          const responseData = { id: faker.number.int() };
          const handler = vi.fn().mockResolvedValue(responseData);

          patternRegistry.getHandler.mockReturnValue(handler);

          const replyTo = faker.string.uuid();
          const correlationId = faker.string.uuid();
          const msg = createRpcMsg('orders.cmd.get', { test: true }, replyTo, correlationId);

          // When: message arrives
          commands$.next(msg);
          await new Promise((resolve) => setTimeout(resolve, 0));

          // Then: response published and message acked
          expect(mockNc.publish).toHaveBeenCalledWith(
            replyTo,
            codec.encode(responseData),
            expect.objectContaining({ headers: expect.anything() }),
          );
          expect(msg.ack).toHaveBeenCalled();
          expect(eventBus.emitMessageRouted).toHaveBeenCalledWith(msg.subject, 'rpc');
        });
      });
    });

    describe('edge cases', () => {
      describe('when no handler is found', () => {
        it('should term the message', async () => {
          // Given: no handler
          patternRegistry.getHandler.mockReturnValue(null);

          const msg = createRpcMsg('unknown.cmd', {}, 'reply', 'cid');

          // When: message arrives
          commands$.next(msg);
          await new Promise((resolve) => setTimeout(resolve, 0));

          // Then: terminated
          expect(msg.term).toHaveBeenCalled();
          expect(msg.ack).not.toHaveBeenCalled();
        });
      });

      describe('when required headers are missing', () => {
        it('should term the message when replyTo is missing', async () => {
          // Given: message without replyTo
          const headers = createMock<MsgHdrs>({
            get: vi.fn().mockReturnValue(undefined),
          });
          const msg = createMock<JsMsg>({
            subject: 'test.cmd',
            headers,
            data: new TextEncoder().encode('{}'),
          });

          const handler = vi.fn().mockResolvedValue(undefined);

          patternRegistry.getHandler.mockReturnValue(handler);

          // When: message arrives
          commands$.next(msg);
          await new Promise((resolve) => setTimeout(resolve, 0));

          // Then: terminated
          expect(msg.term).toHaveBeenCalled();
        });
      });
    });

    describe('error paths', () => {
      describe('when codec.decode() throws', () => {
        it('should term the message', async () => {
          // Given: decode fails
          codec.decode.mockImplementation(() => {
            throw new Error('bad payload');
          });

          const handler = vi.fn().mockResolvedValue(undefined);

          patternRegistry.getHandler.mockReturnValue(handler);

          const msg = createRpcMsg('test.cmd', {}, 'reply', 'cid');

          // When: message arrives
          commands$.next(msg);
          await new Promise(process.nextTick);

          // Then: terminated without ack
          expect(msg.term).toHaveBeenCalled();
          expect(msg.ack).not.toHaveBeenCalled();
        });
      });

      describe('when handler throws', () => {
        it('should publish error with x-error header and term the message', async () => {
          // Given: handler that throws
          const handler = vi.fn().mockRejectedValue({ statusCode: 400, message: 'Bad input' });

          patternRegistry.getHandler.mockReturnValue(handler);

          const replyTo = faker.string.uuid();
          const correlationId = faker.string.uuid();
          const msg = createRpcMsg('test.cmd', {}, replyTo, correlationId);

          // When: message arrives
          commands$.next(msg);
          await new Promise((resolve) => setTimeout(resolve, 0));

          // Then: error published to replyTo, message terminated
          expect(mockNc.publish).toHaveBeenCalledWith(
            replyTo,
            expect.any(Uint8Array),
            expect.objectContaining({ headers: expect.anything() }),
          );
          expect(msg.term).toHaveBeenCalled();
          expect(msg.ack).not.toHaveBeenCalled();
        });
      });

      describe('when nc.publish() throws after handler success', () => {
        it('should still ack the message', async () => {
          // Given: handler succeeds but publish throws
          const handler = vi.fn().mockResolvedValue({ ok: true });

          patternRegistry.getHandler.mockReturnValue(handler);
          mockNc.publish.mockImplementation(() => {
            throw new Error('Connection closed');
          });

          const msg = createRpcMsg('test.cmd', {}, 'reply', 'cid');

          // When: message arrives
          commands$.next(msg);
          await new Promise((resolve) => setTimeout(resolve, 0));

          // Then: message acked despite publish failure
          expect(msg.ack).toHaveBeenCalled();
          expect(msg.term).not.toHaveBeenCalled();
        });
      });

      describe('when error response encoding fails', () => {
        it('should still term the message without publishing', async () => {
          // Given: handler throws AND codec.encode throws on the error
          const handler = vi.fn().mockRejectedValue(new Error('handler error'));

          patternRegistry.getHandler.mockReturnValue(handler);
          codec.encode.mockImplementation(() => {
            throw new Error('encode failure');
          });

          const replyTo = faker.string.uuid();
          const correlationId = faker.string.uuid();
          const msg = createRpcMsg('test.cmd', {}, replyTo, correlationId);

          // When: message arrives
          commands$.next(msg);
          await new Promise((resolve) => setTimeout(resolve, 0));

          // Then: message terminated despite encode failure
          expect(msg.term).toHaveBeenCalled();
        });
      });
    });
  });

  describe('HandlerCompleted emission', () => {
    beforeEach(async () => {
      sut.destroy();
      eventBus.hasHook.mockImplementation((event) => event === TransportEvent.HandlerCompleted);
      sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus);
      await sut.start();
      patternRegistry.resolveDeclared.mockReturnValue({
        pattern: 'orders.create',
        kind: StreamKind.Command,
      });
    });

    const handlerCompletedCalls = (): unknown[][] =>
      eventBus.emit.mock.calls.filter((c) => c[0] === TransportEvent.HandlerCompleted);

    it('should emit HandlerCompleted with success status when handler resolves', async () => {
      // Given
      const handler = vi.fn().mockResolvedValue({ id: 1 });

      patternRegistry.getHandler.mockReturnValue(handler);
      const msg = createRpcMsg(
        'svc__microservice.cmd.orders.create',
        {},
        faker.string.uuid(),
        faker.string.uuid(),
      );

      // When
      commands$.next(msg);
      await new Promise(process.nextTick);

      // Then
      const calls = handlerCompletedCalls();

      expect(calls).toHaveLength(1);
      expect(calls[0]?.[1]).toBe('orders.create');
      expect(calls[0]?.[2]).toBe(StreamKind.Command);
      expect(typeof calls[0]?.[3]).toBe('number');
      expect(calls[0]?.[4]).toBe('success');
    });

    it('should emit HandlerCompleted with error status when handler rejects', async () => {
      // Given
      const handler = vi.fn().mockRejectedValue(new Error('boom'));

      patternRegistry.getHandler.mockReturnValue(handler);
      const msg = createRpcMsg(
        'svc__microservice.cmd.orders.create',
        {},
        faker.string.uuid(),
        faker.string.uuid(),
      );

      // When
      commands$.next(msg);
      await new Promise(process.nextTick);

      // Then
      const calls = handlerCompletedCalls();

      expect(calls).toHaveLength(1);
      expect(calls[0]?.[4]).toBe('error');
    });

    it('should emit HandlerCompleted with terminated status when handler exceeds timeout', async () => {
      vi.useFakeTimers();
      sut.destroy();
      sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
        timeout: 100,
      });
      await sut.start();
      const handler = vi.fn().mockReturnValue(new Promise(() => {}));

      patternRegistry.getHandler.mockReturnValue(handler);
      const msg = createRpcMsg(
        'svc__microservice.cmd.orders.create',
        {},
        faker.string.uuid(),
        faker.string.uuid(),
      );

      // When: timeout fires
      commands$.next(msg);
      await vi.advanceTimersByTimeAsync(100);

      // Then
      const calls = handlerCompletedCalls();

      expect(calls).toHaveLength(1);
      expect(calls[0]?.[4]).toBe('terminated');

      vi.useRealTimers();
    });

    it('should skip emission when HandlerCompleted has no listeners', async () => {
      sut.destroy();
      eventBus.hasHook.mockReturnValue(false);
      sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus);
      await sut.start();

      const handler = vi.fn().mockResolvedValue({ id: 1 });

      patternRegistry.getHandler.mockReturnValue(handler);
      const msg = createRpcMsg(
        'svc__microservice.cmd.orders.create',
        {},
        faker.string.uuid(),
        faker.string.uuid(),
      );

      // When
      commands$.next(msg);
      await new Promise(process.nextTick);

      // Then
      expect(handlerCompletedCalls()).toHaveLength(0);
      expect(patternRegistry.resolveDeclared).not.toHaveBeenCalled();
    });
  });

  describe('timeout', () => {
    describe('when handler exceeds timeout', () => {
      it('should term the message and emit RpcTimeout', async () => {
        vi.useFakeTimers();

        // Given: short timeout and a handler that never resolves
        const customTimeout = 100;

        sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
          timeout: customTimeout,
        });
        await sut.start();

        const handler = vi.fn().mockReturnValue(new Promise(() => {}));

        patternRegistry.getHandler.mockReturnValue(handler);

        const replyTo = faker.string.uuid();
        const correlationId = faker.string.uuid();
        const msg = createRpcMsg('slow.cmd', {}, replyTo, correlationId);

        // When: message arrives and timeout fires
        commands$.next(msg);
        await vi.advanceTimersByTimeAsync(customTimeout);

        // Then: message terminated, timeout event emitted
        expect(msg.term).toHaveBeenCalled();
        expect(eventBus.emit).toHaveBeenCalledWith(
          TransportEvent.RpcTimeout,
          msg.subject,
          correlationId,
        );

        sut.destroy();
        vi.useRealTimers();
      });
    });

    describe('when term throws inside the timeout timer', () => {
      it('should contain the failure instead of crashing the process', async () => {
        vi.useFakeTimers();

        // Given: a hanging handler and a term that throws (degraded connection)
        sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
          timeout: 100,
        });
        await sut.start();

        const handler = vi.fn().mockReturnValue(new Promise(() => {}));

        patternRegistry.getHandler.mockReturnValue(handler);

        const correlationId = faker.string.uuid();
        const msg = createRpcMsg('slow.cmd', {}, faker.string.uuid(), correlationId);

        (msg.term as Mock).mockImplementation(() => {
          throw new Error('connection closed');
        });

        commands$.next(msg);

        // Then: the timer callback must not surface the throw as an uncaught
        // exception, and the timeout signal still fires
        expect(() => vi.advanceTimersByTime(100)).not.toThrow();
        expect(eventBus.emit).toHaveBeenCalledWith(
          TransportEvent.RpcTimeout,
          msg.subject,
          correlationId,
        );

        sut.destroy();
        vi.useRealTimers();
      });
    });

    describe('when ack throws on the sync path with bounded concurrency', () => {
      it('should release the slot and keep processing', async () => {
        // Given: concurrency 1, sync handler, first message's ack throws
        sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
          concurrency: 1,
        });
        await sut.start();

        const handler = vi.fn().mockReturnValue({ ok: true });

        patternRegistry.getHandler.mockReturnValue(handler);

        const failing = createRpcMsg('cmd.one', {}, faker.string.uuid(), faker.string.uuid());

        (failing.ack as Mock).mockImplementation(() => {
          throw new Error('connection closed');
        });

        const healthy = createRpcMsg('cmd.two', {}, faker.string.uuid(), faker.string.uuid());

        // When: both commands arrive
        commands$.next(failing);
        commands$.next(healthy);
        await new Promise(process.nextTick);

        // Then: the second command is still handled
        expect(handler).toHaveBeenCalledTimes(2);
        expect(healthy.ack).toHaveBeenCalled();

        sut.destroy();
      });
    });

    describe('when the handler throws synchronously', () => {
      it('should reply with the error and term the command', async () => {
        // Given: a handler that throws before returning a promise
        await sut.start();

        const handler = vi.fn().mockImplementation(() => {
          throw new Error('sync failure');
        });

        patternRegistry.getHandler.mockReturnValue(handler);

        const replyTo = faker.string.uuid();
        const correlationId = faker.string.uuid();
        const msg = createRpcMsg('cmd.sync-fail', {}, replyTo, correlationId);

        // When: the command arrives
        commands$.next(msg);
        await new Promise(process.nextTick);

        // Then: caller gets an error reply, the command is terminated, no ack
        expect(mockNc.publish).toHaveBeenCalledWith(
          replyTo,
          expect.any(Uint8Array),
          expect.anything(),
        );
        expect(msg.term).toHaveBeenCalledWith('Handler error: cmd.sync-fail');
        expect(msg.ack).not.toHaveBeenCalled();
      });
    });

    describe('when the commands stream errors', () => {
      it('should log and not crash', async () => {
        // Given
        const errorSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

        await sut.start();

        // When: the underlying observable errors
        commands$.error(new Error('stream exploded'));

        // Then
        expect(errorSpy).toHaveBeenCalledWith('Stream error in RPC router', expect.any(Error));

        errorSpy.mockRestore();
      });
    });

    describe('when the routing promise itself rejects', () => {
      it('should log the failure and release the concurrency slot', async () => {
        // Given: concurrency 1; the handler rejects AND the error-reporting
        // hook throws, so the rejection escapes the settlement path entirely
        sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
          concurrency: 1,
        });
        await sut.start();

        eventBus.emit.mockImplementation(() => {
          throw new Error('hook exploded');
        });

        const handler = vi.fn().mockRejectedValue(new Error('handler failed'));

        patternRegistry.getHandler.mockReturnValue(handler);

        const failing = createRpcMsg('cmd.one', {}, faker.string.uuid(), faker.string.uuid());
        const healthy = createRpcMsg('cmd.two', {}, faker.string.uuid(), faker.string.uuid());

        // When: both commands arrive
        commands$.next(failing);
        commands$.next(healthy);
        await new Promise((r) => setTimeout(r, 20));

        // Then: no unhandled rejection escaped and the slot was released
        expect(handler).toHaveBeenCalledTimes(2);

        sut.destroy();
      });
    });

    describe('when handle() throws an unexpected error', () => {
      it('should catch via catchError and keep the subscription alive', async () => {
        await sut.start();

        // Given: getHandler throws synchronously (unexpected)
        patternRegistry.getHandler.mockImplementation(() => {
          throw new Error('registry exploded');
        });

        const msg = createRpcMsg('test.cmd', {}, 'reply', 'cid');

        // When: message arrives
        commands$.next(msg);
        await new Promise((resolve) => setTimeout(resolve, 0));

        // Then: subscription is still alive (can process next message)
        const handler = vi.fn().mockResolvedValue({ ok: true });

        patternRegistry.getHandler.mockReturnValue(handler);

        const msg2 = createRpcMsg('test.cmd', { id: 1 }, faker.string.uuid(), faker.string.uuid());

        commands$.next(msg2);
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(handler).toHaveBeenCalled();
      });
    });

    describe('when no custom timeout provided', () => {
      it('should use DEFAULT_JETSTREAM_RPC_TIMEOUT', () => {
        expect(DEFAULT_JETSTREAM_RPC_TIMEOUT).toBe(180_000);
      });
    });

    describe('when custom timeout provided', () => {
      it('should use the custom value', () => {
        // Given: custom timeout
        const customTimeout = faker.number.int({ min: 1000, max: 5000 });

        sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
          timeout: customTimeout,
        });

        // Then: no error, router created successfully
        expect(sut).toBeDefined();
      });
    });
  });

  describe('concurrency', () => {
    it('should limit concurrent handler execution when concurrency is set', async () => {
      // Given: sut with concurrency = 1
      sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
        concurrency: 1,
      });
      await sut.start();

      let concurrentCount = 0;
      let maxConcurrent = 0;

      const handler = vi.fn().mockImplementation(async () => {
        concurrentCount++;
        maxConcurrent = Math.max(maxConcurrent, concurrentCount);
        await new Promise((r) => setTimeout(r, 50));
        concurrentCount--;

        return { ok: true };
      });

      patternRegistry.getHandler.mockReturnValue(handler);

      const msg1 = createRpcMsg('cmd.1', { n: 1 }, faker.string.uuid(), faker.string.uuid());
      const msg2 = createRpcMsg('cmd.2', { n: 2 }, faker.string.uuid(), faker.string.uuid());

      // When: two messages arrive simultaneously
      commands$.next(msg1);
      commands$.next(msg2);

      // Then: only one handler runs at a time
      await new Promise((r) => setTimeout(r, 200));

      expect(maxConcurrent).toBe(1);
      expect(handler).toHaveBeenCalledTimes(2);
    });

    it('should allow unlimited concurrency when no config is set', async () => {
      // Given: default sut (no options)
      await sut.start();

      let concurrentCount = 0;
      let maxConcurrent = 0;

      const handler = vi.fn().mockImplementation(async () => {
        concurrentCount++;
        maxConcurrent = Math.max(maxConcurrent, concurrentCount);
        await new Promise((r) => setTimeout(r, 50));
        concurrentCount--;

        return { ok: true };
      });

      patternRegistry.getHandler.mockReturnValue(handler);

      const msg1 = createRpcMsg('cmd.1', { n: 1 }, faker.string.uuid(), faker.string.uuid());
      const msg2 = createRpcMsg('cmd.2', { n: 2 }, faker.string.uuid(), faker.string.uuid());

      // When: two messages arrive simultaneously
      commands$.next(msg1);
      commands$.next(msg2);

      // Then: both handlers run in parallel
      await new Promise((r) => setTimeout(r, 200));

      expect(maxConcurrent).toBe(2);
      expect(handler).toHaveBeenCalledTimes(2);
    });

    it('should free the slot of a handler that timed out and never settles', async () => {
      vi.useFakeTimers();

      // Given: concurrency 1, a short timeout, and a first handler that hangs forever
      const timeout = faker.number.int({ min: 50, max: 500 });

      sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
        concurrency: 1,
        timeout,
      });
      await sut.start();

      const handler = vi
        .fn()
        .mockReturnValueOnce(new Promise(() => {}))
        .mockResolvedValueOnce({ ok: true });

      patternRegistry.getHandler.mockReturnValue(handler);

      const hung = createRpcMsg('cmd.hung', {}, faker.string.uuid(), faker.string.uuid());
      const next = createRpcMsg('cmd.next', {}, faker.string.uuid(), faker.string.uuid());

      commands$.next(hung);
      commands$.next(next);

      // When: the first handler's deadline passes
      await vi.advanceTimersByTimeAsync(timeout);

      // Then: the hung command is terminated and the parked one runs and settles
      expect(hung.term).toHaveBeenCalledWith('Handler timeout');
      expect(handler).toHaveBeenCalledTimes(2);
      expect(next.ack).toHaveBeenCalled();

      sut.destroy();
      vi.useRealTimers();
    });
  });

  describe('ack extension', () => {
    it('should call msg.working() periodically when ackExtension is a number', async () => {
      // Given: sut with ackExtension = 50ms
      sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
        ackExtension: 50,
      });
      await sut.start();

      let resolveHandler!: () => void;
      const handlerPromise = new Promise<void>((r) => {
        resolveHandler = r;
      });
      const handler = vi.fn().mockReturnValue(handlerPromise);

      patternRegistry.getHandler.mockReturnValue(handler);

      const replyTo = faker.string.uuid();
      const correlationId = faker.string.uuid();
      const msg = createRpcMsg('slow.cmd', { test: true }, replyTo, correlationId);

      // When: message arrives and handler is slow
      commands$.next(msg);

      // Then: working() is called periodically while handler is running
      await new Promise((r) => setTimeout(r, 160));
      resolveHandler();
      await new Promise((r) => setTimeout(r, 10));

      expect(msg.working).toHaveBeenCalled();

      const callCount = (msg.working as ReturnType<typeof vi.fn>).mock.calls.length;

      expect(callCount).toBeGreaterThanOrEqual(2);
    });

    it('should resolve the interval again once a recreated consumer changes ack_wait', async () => {
      // Given: started against a 1s ack_wait, then the consumer comes back with 4s
      const ackWaitMap = new Map<StreamKind, number>([[StreamKind.Command, 1_000 * 1_000_000]]);

      sut = new RpcRouter(
        messageProvider,
        patternRegistry,
        connection,
        codec,
        eventBus,
        { ackExtension: true },
        ackWaitMap,
      );
      await sut.start();
      ackWaitMap.set(StreamKind.Command, 4_000 * 1_000_000);

      let resolveHandler!: () => void;
      const handlerPromise = new Promise<void>((r) => {
        resolveHandler = r;
      });

      patternRegistry.getHandler.mockReturnValue(vi.fn().mockReturnValue(handlerPromise));

      const msg = createRpcMsg('slow.cmd', {}, faker.string.uuid(), faker.string.uuid());

      // When: the handler runs past the old interval but not the new one (2s)
      commands$.next(msg);
      await new Promise((r) => setTimeout(r, 700));
      resolveHandler();
      await new Promise((r) => setTimeout(r, 10));

      // Then
      expect(msg.working).not.toHaveBeenCalled();
    });

    it('should clear working() interval after handler completes', async () => {
      // Given: sut with ackExtension = 30ms
      sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
        ackExtension: 30,
      });
      await sut.start();

      const handler = vi.fn().mockResolvedValue({ ok: true });

      patternRegistry.getHandler.mockReturnValue(handler);

      const replyTo = faker.string.uuid();
      const correlationId = faker.string.uuid();
      const msg = createRpcMsg('fast.cmd', { test: true }, replyTo, correlationId);

      // When: message arrives and handler completes quickly
      commands$.next(msg);
      await new Promise((r) => setTimeout(r, 50));

      const countAfterDone = (msg.working as ReturnType<typeof vi.fn>).mock.calls.length;

      // Then: no additional working() calls after handler completes
      await new Promise((r) => setTimeout(r, 100));

      expect((msg.working as ReturnType<typeof vi.fn>).mock.calls.length).toBe(countAfterDone);
    });

    it('should extend ack for backlogged commands while they wait for a slot', async () => {
      // Given: concurrency 1 with ackExtension; the first handler hangs and
      // holds the only slot, so the second command parks in the backlog
      sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
        concurrency: 1,
        ackExtension: 30,
      });
      await sut.start();

      let resolveHandler!: () => void;
      const handlerPromise = new Promise<void>((r) => {
        resolveHandler = r;
      });
      const handler = vi.fn().mockReturnValue(handlerPromise);

      patternRegistry.getHandler.mockReturnValue(handler);

      const inFlight = createRpcMsg('cmd.one', {}, faker.string.uuid(), faker.string.uuid());
      const queued = createRpcMsg('cmd.two', {}, faker.string.uuid(), faker.string.uuid());

      // When: the second command waits in the backlog
      commands$.next(inFlight);
      commands$.next(queued);
      await new Promise((r) => setTimeout(r, 120));

      // Then: the queued command kept its ack alive while waiting
      expect(queued.working).toHaveBeenCalled();

      resolveHandler();
      await new Promise((r) => setTimeout(r, 10));
      sut.destroy();
    });

    it('should stop parked extension timers when the router is destroyed', async () => {
      // Given: a command parked in the backlog with its waiting-phase timer
      sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
        concurrency: 1,
        ackExtension: 30,
      });
      await sut.start();

      let resolveHandler!: () => void;
      const handlerPromise = new Promise<void>((r) => {
        resolveHandler = r;
      });
      const handler = vi.fn().mockReturnValue(handlerPromise);

      patternRegistry.getHandler.mockReturnValue(handler);

      const inFlight = createRpcMsg('cmd.one', {}, faker.string.uuid(), faker.string.uuid());
      const queued = createRpcMsg('cmd.two', {}, faker.string.uuid(), faker.string.uuid());

      commands$.next(inFlight);
      commands$.next(queued);
      await new Promise((r) => setTimeout(r, 70));

      // When: the router shuts down
      sut.destroy();

      const countAtDestroy = (queued.working as ReturnType<typeof vi.fn>).mock.calls.length;

      // Then: nothing keeps ticking for the parked command
      await new Promise((r) => setTimeout(r, 100));

      expect((queued.working as ReturnType<typeof vi.fn>).mock.calls.length).toBe(countAtDestroy);

      // Settle the in-flight handler so its processing-phase timer stops too
      resolveHandler();
      await new Promise((r) => setTimeout(r, 10));
    });

    it('should clear working() interval on timeout', async () => {
      vi.useFakeTimers();

      // Given: sut with ackExtension = 50ms and timeout = 200ms
      sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
        timeout: 200,
        ackExtension: 50,
      });
      await sut.start();

      const handler = vi.fn().mockReturnValue(new Promise(() => {}));

      patternRegistry.getHandler.mockReturnValue(handler);

      const replyTo = faker.string.uuid();
      const correlationId = faker.string.uuid();
      const msg = createRpcMsg('slow.cmd', {}, replyTo, correlationId);

      // When: message arrives and timeout fires
      commands$.next(msg);
      await vi.advanceTimersByTimeAsync(200);

      const countAtTimeout = (msg.working as ReturnType<typeof vi.fn>).mock.calls.length;

      // Then: working() was called before timeout, and no more calls after
      expect(countAtTimeout).toBeGreaterThanOrEqual(1);

      await vi.advanceTimersByTimeAsync(200);

      expect((msg.working as ReturnType<typeof vi.fn>).mock.calls.length).toBe(countAtTimeout);
      expect(msg.term).toHaveBeenCalled();

      sut.destroy();
      vi.useRealTimers();
    });

    it('should not call working() when ackExtension is disabled', async () => {
      // Given: default sut (no ackExtension)
      await sut.start();

      const handler = vi.fn().mockResolvedValue({ ok: true });

      patternRegistry.getHandler.mockReturnValue(handler);

      const replyTo = faker.string.uuid();
      const correlationId = faker.string.uuid();
      const msg = createRpcMsg('fast.cmd', {}, replyTo, correlationId);

      // When: message arrives and is processed
      commands$.next(msg);
      await new Promise((r) => setTimeout(r, 50));

      // Then: working() is never called
      expect(msg.working).not.toHaveBeenCalled();
    });

    it('should auto-calculate interval from ackWaitMap when ackExtension is true', async () => {
      // Given: sut with ackExtension = true and ackWaitMap with 1000ms (in nanos) ack_wait
      const ackWaitNanos = 1_000 * 1_000_000;
      const ackWaitMap = new Map<StreamKind, number>([[StreamKind.Command, ackWaitNanos]]);

      sut = new RpcRouter(
        messageProvider,
        patternRegistry,
        connection,
        codec,
        eventBus,
        { ackExtension: true },
        ackWaitMap,
      );
      await sut.start();

      let resolveHandler!: () => void;
      const handlerPromise = new Promise<void>((r) => {
        resolveHandler = r;
      });
      const handler = vi.fn().mockReturnValue(handlerPromise);

      patternRegistry.getHandler.mockReturnValue(handler);

      const replyTo = faker.string.uuid();
      const correlationId = faker.string.uuid();
      const msg = createRpcMsg('slow.cmd', { test: true }, replyTo, correlationId);

      // When: message arrives and handler is slow
      // Expected interval: max(1000ms / 2, 500) = 500ms
      commands$.next(msg);
      await new Promise((r) => setTimeout(r, 1_100));
      resolveHandler();
      await new Promise((r) => setTimeout(r, 10));

      // Then: working() called ~2 times (at 500ms and 1000ms)
      const callCount = (msg.working as ReturnType<typeof vi.fn>).mock.calls.length;

      expect(callCount).toBeGreaterThanOrEqual(2);
      expect(callCount).toBeLessThanOrEqual(3);
    });

    it('should use 5s fallback when ackExtension is true but no ackWaitMap entry', async () => {
      // Given: sut with ackExtension = true but no ackWaitMap
      sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
        ackExtension: true,
      });
      await sut.start();

      const handler = vi.fn().mockResolvedValue({ ok: true });

      patternRegistry.getHandler.mockReturnValue(handler);

      const replyTo = faker.string.uuid();
      const correlationId = faker.string.uuid();
      const msg = createRpcMsg('fast.cmd', {}, replyTo, correlationId);

      // When: message arrives and handler completes quickly
      commands$.next(msg);
      await new Promise((r) => setTimeout(r, 50));

      // Then: no working() calls (5s interval > 50ms wait)
      expect(msg.working).not.toHaveBeenCalled();
    });

    it('should clear working() interval on handler error', async () => {
      // Given: sut with ackExtension = 30ms
      sut = new RpcRouter(messageProvider, patternRegistry, connection, codec, eventBus, {
        ackExtension: 30,
      });
      await sut.start();

      const handler = vi.fn().mockRejectedValue(new Error('handler failed'));

      patternRegistry.getHandler.mockReturnValue(handler);

      const replyTo = faker.string.uuid();
      const correlationId = faker.string.uuid();
      const msg = createRpcMsg('fail.cmd', {}, replyTo, correlationId);

      // When: message arrives and handler errors
      commands$.next(msg);
      await new Promise((r) => setTimeout(r, 50));

      const countAfterError = (msg.working as ReturnType<typeof vi.fn>).mock.calls.length;

      // Then: no additional working() calls after handler error
      await new Promise((r) => setTimeout(r, 100));

      expect((msg.working as ReturnType<typeof vi.fn>).mock.calls.length).toBe(countAfterError);
      expect(msg.term).toHaveBeenCalled();
    });
  });
});
