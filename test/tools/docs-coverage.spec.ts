import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { CapabilityErrorReason } from '../../src/connection/server-capabilities.types';
import { DeadLetterOrigin, DlqRedriveSkipReason } from '../../src/dlq/dlq.types';
import * as errorReasons from '../../src/errors/errors.types';
import { TransportEvent } from '../../src/interfaces';
import {
  JetstreamDlqHeader,
  JetstreamHeader,
  RESERVED_HEADERS,
} from '../../src/jetstream.constants';
import { createMetrics } from '../../src/metrics/metrics.factory';
import type { CreateMetricsOptions } from '../../src/metrics/metrics.types';
import { JetstreamTrace } from '../../src/otel/trace-kinds';
import { ScheduleErrorReason } from '../../src/schedule/schedule.types';
import { ProvisioningErrorReason } from '../../src/server/infrastructure/provisioning-error.types';

const DOCS = fileURLToPath(new URL('../../website/docs/', import.meta.url));

/** Values of `values` the page never names in inline code. */
const undocumented = (page: string, values: Iterable<string>): string[] => {
  const text = readFileSync(join(DOCS, page), 'utf8');

  return [...values].filter((value) => !text.includes(`\`${value}\``));
};

/** Every metric name the factory registers, prefix included. */
const metricNames = (): string[] => {
  const names: string[] = [];

  class Recorder {
    public constructor({ name }: { name: string }) {
      names.push(name);
    }
  }

  const runtime = { Counter: Recorder, Histogram: Recorder, Gauge: Recorder };

  createMetrics({
    register: { setDefaultLabels: (): void => undefined },
    runtime,
  } as unknown as CreateMetricsOptions);

  return names;
};

describe('documentation coverage', () => {
  it('documents every error reason', () => {
    // Given every reason enum the transport throws with
    const reasons = [
      ...Object.values(errorReasons).flatMap((value) =>
        typeof value === 'object' ? Object.values(value) : [],
      ),
      ...Object.values(ProvisioningErrorReason),
      ...Object.values(CapabilityErrorReason),
    ].filter((value): value is string => typeof value === 'string');

    // When / Then: the errors reference names each one; schedule reasons live in their own guide
    expect(undocumented('reference/errors.md', reasons)).toEqual([]);
  });

  it('documents every schedule error reason in the recurring schedules guide', () => {
    expect(
      undocumented('guides/recurring-schedules.md', Object.values(ScheduleErrorReason)),
    ).toEqual([]);
  });

  it('documents every dead-letter origin and redrive skip reason', () => {
    const values = [...Object.values(DeadLetterOrigin), ...Object.values(DlqRedriveSkipReason)];

    expect(undocumented('guides/dead-letter-queue.md', values)).toEqual([]);
  });

  it('documents every transport header', () => {
    const headers = [
      ...Object.values(JetstreamHeader),
      ...Object.values(JetstreamDlqHeader),
      ...RESERVED_HEADERS,
    ];

    expect(undocumented('reference/header-contract.md', headers)).toEqual([]);
  });

  it('documents every transport event', () => {
    // The table names events by enum member, as handlers write them
    expect(undocumented('guides/lifecycle-hooks.md', Object.keys(TransportEvent))).toEqual([]);
  });

  it('documents every metric', () => {
    expect(undocumented('observability/metrics.md', metricNames())).toEqual([]);
  });

  it('documents every trace kind', () => {
    // The table names trace kinds by enum member, as `otel.traces` lists them
    expect(undocumented('observability/tracing.md', Object.keys(JetstreamTrace))).toEqual([]);
  });
});
