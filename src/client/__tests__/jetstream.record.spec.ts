import { faker } from '@faker-js/faker';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RecordErrorReason } from '../../errors';
import { JetstreamHeader, RESERVED_HEADERS } from '../../jetstream.constants';
import { JetstreamRecord, JetstreamRecordBuilder } from '../jetstream.record';

describe(JetstreamRecord, () => {
  describe('happy path', () => {
    describe('when constructed with all fields', () => {
      it('should store data, headers, and timeout', () => {
        // Given: construction args
        const data = { id: faker.number.int() };
        const headers = new Map([['x-tenant', faker.lorem.word()]]);
        const timeout = faker.number.int({ min: 1000, max: 30000 });

        // When: created
        const sut = new JetstreamRecord(data, headers, timeout);

        // Then: all fields accessible
        expect(sut.data).toEqual(data);
        expect(sut.headers).toBe(headers);
        expect(sut.timeout).toBe(timeout);
      });
    });

    describe('when constructed with schedule', () => {
      it('should store schedule options', () => {
        // Given: schedule options
        const schedule = { at: new Date(Date.now() + 60_000) };

        // When: created with schedule
        const sut = new JetstreamRecord({ id: 1 }, new Map(), undefined, undefined, schedule);

        // Then: schedule accessible
        expect(sut.schedule).toEqual(schedule);
      });
    });
  });

  describe('edge cases', () => {
    describe('when timeout is omitted', () => {
      it('should be undefined', () => {
        const sut = new JetstreamRecord('data', new Map());

        expect(sut.timeout).toBeUndefined();
      });
    });

    describe('when the record comes from another copy of the package', () => {
      afterEach(() => {
        vi.resetModules();
      });

      it('should still pass instanceof', async () => {
        // Given: a second module instance, as with the CJS and ESM builds loaded side by side
        vi.resetModules();
        const other = await import('../jetstream.record');
        const record = new other.JetstreamRecordBuilder({ id: faker.number.int() }).build();

        // When / Then: the record is recognised by this copy's class
        expect(other.JetstreamRecord).not.toBe(JetstreamRecord);
        expect(record instanceof JetstreamRecord).toBe(true);
      });

      it('should keep ordinary instanceof semantics for subclasses', () => {
        // Given
        class TaggedRecord extends JetstreamRecord {}
        const base = new JetstreamRecord(faker.lorem.word(), new Map());
        const tagged = new TaggedRecord(faker.lorem.word(), new Map());

        // When / Then: a subclass matches its own instances only
        expect(base instanceof TaggedRecord).toBe(false);
        expect(tagged instanceof TaggedRecord).toBe(true);
        expect(tagged instanceof JetstreamRecord).toBe(true);
      });

      it('should not match plain objects shaped like a record', () => {
        // Given: an object with the same fields
        const lookalike = { data: faker.lorem.word(), headers: new Map() };

        // When / Then
        expect(lookalike instanceof JetstreamRecord).toBe(false);
      });
    });
  });
});

describe(JetstreamRecordBuilder, () => {
  let sut: JetstreamRecordBuilder;

  beforeEach(() => {
    sut = new JetstreamRecordBuilder();
  });

  afterEach(vi.resetAllMocks);

  describe('happy path', () => {
    describe('when using fluent API', () => {
      it('should build a record with all fields', () => {
        // Given: builder configured via fluent chain
        const data = { id: faker.number.int() };
        const headerKey = 'x-tenant';
        const headerVal = faker.lorem.word();
        const timeout = faker.number.int({ min: 1000, max: 30000 });

        // When: built
        const record = sut
          .setData(data)
          .setHeader(headerKey, headerVal)
          .setTimeout(timeout)
          .build();

        // Then: record contains all values
        expect(record.data).toEqual(data);
        expect(record.headers.get(headerKey)).toBe(headerVal);
        expect(record.timeout).toBe(timeout);
      });
    });

    describe('when using setMessageId()', () => {
      it('should set custom message ID for deduplication', () => {
        // Given: a custom message ID
        const messageId = `order-${faker.string.uuid()}`;

        // When: built with messageId
        const record = sut.setData({ id: 1 }).setMessageId(messageId).build();

        // Then: messageId is set
        expect(record.messageId).toBe(messageId);
      });
    });

    describe('when messageId is not set', () => {
      it('should be undefined', () => {
        // When: built without messageId
        const record = sut.setData({ id: 1 }).build();

        // Then: messageId is undefined
        expect(record.messageId).toBeUndefined();
      });
    });

    describe('when using setHeaders() with multiple entries', () => {
      it('should set all headers at once', () => {
        // Given: multiple headers
        const headers = { 'x-tenant': faker.lorem.word(), 'x-region': faker.lorem.word() };

        // When: built
        const record = sut.setHeaders(headers).build();

        // Then: all headers present
        expect(record.headers.get('x-tenant')).toBe(headers['x-tenant']);
        expect(record.headers.get('x-region')).toBe(headers['x-region']);
      });
    });

    describe('when data is provided in constructor', () => {
      it('should use constructor data', () => {
        // Given: data passed to constructor
        const data = faker.lorem.word();

        // When: built without setData
        const record = new JetstreamRecordBuilder(data).build();

        // Then: constructor data used
        expect(record.data).toBe(data);
      });
    });
  });

  describe('edge cases', () => {
    describe('when building creates an independent copy', () => {
      it('should not be affected by subsequent builder mutations', () => {
        // Given: a built record
        sut.setHeader('x-a', '1');
        const record = sut.build();

        // When: builder is mutated after build
        sut.setHeader('x-b', '2');

        // Then: record is unaffected
        expect(record.headers.has('x-b')).toBe(false);
      });
    });
  });

  describe('scheduleAt()', () => {
    describe('happy path', () => {
      describe('when scheduling a future date', () => {
        it('should include schedule in built record', () => {
          // Given: a future date
          const futureDate = new Date(Date.now() + 60_000);

          // When: built with scheduleAt
          const record = sut.setData({ id: 1 }).scheduleAt(futureDate).build();

          // Then: record contains schedule
          expect(record.schedule).toEqual({ at: futureDate });
        });
      });

      describe('when scheduleAt is not called', () => {
        it('should have undefined schedule in built record', () => {
          // When: built without scheduleAt
          const record = sut.setData({ id: 1 }).build();

          // Then: no schedule
          expect(record.schedule).toBeUndefined();
        });
      });
    });

    describe('error paths', () => {
      describe('when date is in the past', () => {
        it('should throw an error', () => {
          // Given: a past date
          const pastDate = new Date(Date.now() - 60_000);

          // When/Then: throws
          expect(() => sut.scheduleAt(pastDate)).toThrow(
            expect.objectContaining({
              name: 'JetstreamRecordError',
              reason: RecordErrorReason.ScheduleInPast,
              message: expect.stringMatching(/future/i),
            }),
          );
        });
      });

      describe('when date is exactly now', () => {
        it('should throw an error', () => {
          // Given: current date (use vi.useFakeTimers for determinism)
          vi.useFakeTimers();

          try {
            const now = new Date();

            // When/Then: throws (now is not in the future)
            expect(() => sut.scheduleAt(now)).toThrow(
              expect.objectContaining({
                name: 'JetstreamRecordError',
                reason: RecordErrorReason.ScheduleInPast,
                message: expect.stringMatching(/future/i),
              }),
            );
          } finally {
            vi.useRealTimers();
          }
        });
      });

      describe('when date is invalid', () => {
        it('should throw an error', () => {
          // Given: an invalid date
          const invalidDate = new Date('invalid');

          // When/Then: throws
          expect(() => sut.scheduleAt(invalidDate)).toThrow(
            expect.objectContaining({
              name: 'JetstreamRecordError',
              reason: RecordErrorReason.InvalidScheduleDate,
              message: expect.stringMatching(/invalid/i),
            }),
          );
        });
      });
    });
  });

  describe('ttl()', () => {
    it('should store TTL as Go duration string from nanoseconds', () => {
      // Given: 30 minutes in nanos
      const thirtyMinNanos = 30 * 60 * 1_000_000_000;

      // When
      const record = sut.setData({ id: 1 }).ttl(thirtyMinNanos).build();

      // Then
      expect(record.ttl).toBe('30m');
    });

    it('should convert hours correctly', () => {
      const record = sut
        .setData({ id: 1 })
        .ttl(24 * 60 * 60 * 1_000_000_000)
        .build();

      expect(record.ttl).toBe('24h');
    });

    it('should convert seconds correctly', () => {
      const record = sut
        .setData({ id: 1 })
        .ttl(10 * 1_000_000_000)
        .build();

      expect(record.ttl).toBe('10s');
    });

    it('should convert milliseconds correctly', () => {
      const record = sut
        .setData({ id: 1 })
        .ttl(500 * 1_000_000)
        .build();

      expect(record.ttl).toBe('500ms');
    });

    it('should fall back to nanoseconds for non-round values', () => {
      const record = sut.setData({ id: 1 }).ttl(12345).build();

      expect(record.ttl).toBe('12345ns');
    });

    it('should return undefined when ttl is not set', () => {
      const record = sut.setData({ id: 1 }).build();

      expect(record.ttl).toBeUndefined();
    });

    it('should throw for zero', () => {
      expect(() => sut.ttl(0)).toThrow(
        expect.objectContaining({
          name: 'JetstreamRecordError',
          reason: RecordErrorReason.InvalidTtl,
          message: expect.stringMatching(/positive/i),
        }),
      );
    });

    it('should throw for negative', () => {
      expect(() => sut.ttl(-1)).toThrow(
        expect.objectContaining({
          name: 'JetstreamRecordError',
          reason: RecordErrorReason.InvalidTtl,
          message: expect.stringMatching(/positive/i),
        }),
      );
    });

    it('should throw for NaN', () => {
      expect(() => sut.ttl(NaN)).toThrow(
        expect.objectContaining({
          name: 'JetstreamRecordError',
          reason: RecordErrorReason.InvalidTtl,
          message: expect.stringMatching(/finite/i),
        }),
      );
    });

    it('should throw for Infinity', () => {
      expect(() => sut.ttl(Infinity)).toThrow(
        expect.objectContaining({
          name: 'JetstreamRecordError',
          reason: RecordErrorReason.InvalidTtl,
          message: expect.stringMatching(/finite/i),
        }),
      );
    });
  });

  describe('setTimeout()', () => {
    it('should accept a positive timeout in milliseconds', () => {
      // When
      const record = sut.setData({ id: 1 }).setTimeout(5_000).build();

      // Then
      expect(record.timeout).toBe(5_000);
    });

    it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 31])(
      'should throw for %s, which a timer cannot wait for',
      (ms) => {
        // Given a timeout no timer can hold
        // When it is set, Then the builder rejects it
        expect(() => sut.setTimeout(ms)).toThrow(
          expect.objectContaining({
            name: 'JetstreamRecordError',
            reason: RecordErrorReason.InvalidTimeout,
            message: expect.stringMatching(/timeout/i),
          }),
        );
      },
    );
  });

  describe('error paths', () => {
    describe('when setting reserved headers via setHeader()', () => {
      it.each([...RESERVED_HEADERS])('should throw for reserved header: %s', (header) => {
        expect(() => sut.setHeader(header, 'value')).toThrow(
          expect.objectContaining({
            name: 'JetstreamRecordError',
            reason: RecordErrorReason.ReservedTransportHeader,
            message: expect.stringMatching(/reserved/i),
          }),
        );
      });

      it('should include the header name in the error message', () => {
        expect(() => sut.setHeader(JetstreamHeader.CorrelationId, 'x')).toThrow(
          expect.objectContaining({
            name: 'JetstreamRecordError',
            reason: RecordErrorReason.ReservedTransportHeader,
            message: expect.stringMatching(/x-correlation-id/),
          }),
        );
      });

      it.each(['X-Correlation-ID', 'X-Reply-To', 'X-ERROR', 'X-Correlation-Id'])(
        'should reject mixed-case casing of a reserved header (%s)',
        (header) => {
          // NATS treats header names case-insensitively, so the validator must
          // normalize before the Set lookup. Otherwise a publisher could bypass
          // the reserved-header guard by capitalizing the key.
          expect(() => sut.setHeader(header, 'value')).toThrow(
            expect.objectContaining({
              name: 'JetstreamRecordError',
              reason: RecordErrorReason.ReservedTransportHeader,
              message: expect.stringMatching(/reserved/i),
            }),
          );
        },
      );

      it.each(['Nats-Rollup', 'Nats-TTL', 'Nats-Msg-Id', 'Nats-Schedule', 'Nats-Batch-Id'])(
        'should reject the NATS server control header %s',
        (header) => {
          // Nats-* headers drive server behavior: Nats-Rollup purges every
          // pending message on the subject, Nats-TTL expires the message,
          // Nats-Msg-Id is owned by setMessageId(). All of them have dedicated
          // builder APIs or are not meant to be set on application messages.
          expect(() => sut.setHeader(header, 'value')).toThrow(
            expect.objectContaining({
              name: 'JetstreamRecordError',
              reason: RecordErrorReason.ReservedNatsHeader,
              message: expect.stringMatching(/reserved/i),
            }),
          );
        },
      );
    });

    describe('when setting optimistic concurrency headers', () => {
      it.each([
        'Nats-Expected-Stream',
        'Nats-Expected-Last-Sequence',
        'nats-expected-last-subject-sequence',
        'Nats-Expected-Last-Msg-Id',
      ])('should accept %s', (header) => {
        // Given
        const value = faker.string.numeric(3);

        // When
        const record = sut.setHeader(header, value).build();

        // Then
        expect(record.headers.get(header)).toBe(value);
      });
    });

    describe('when setting reserved headers via setHeaders()', () => {
      it('should throw when any entry is reserved', () => {
        expect(() =>
          sut.setHeaders({
            'x-tenant': 'ok',
            [JetstreamHeader.Error]: 'true',
          }),
        ).toThrow(
          expect.objectContaining({
            name: 'JetstreamRecordError',
            reason: RecordErrorReason.ReservedTransportHeader,
            message: expect.stringMatching(/x-error.*reserved/i),
          }),
        );
      });
    });
  });
});
