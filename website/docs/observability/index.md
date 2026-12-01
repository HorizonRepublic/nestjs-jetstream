---
sidebar_position: 0
sidebar_label: "Overview"
title: "Observability for NestJS NATS JetStream"
description: "Built-in OpenTelemetry tracing and Prometheus metrics for NestJS on NATS JetStream: what each answers, what it costs when off, and how to enable both."
schema:
  type: Article
  headline: "Observability for NestJS NATS JetStream"
  description: "Built-in OpenTelemetry tracing and Prometheus metrics for NestJS on NATS JetStream: what each answers, what it costs when off, and how to enable both."
  datePublished: "2026-05-27"
  dateModified: "2026-12-01"
---

# Observability

> **Use when:** you are deciding between tracing and metrics, or want both running.
> **You get:** what each surface answers, what it costs when off, and a setup that enables both.

| Surface                                            | Answers                                                    | Built on                                                                 | Default                                |
| -------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------- |
| [Distributed tracing](/docs/observability/tracing) | Where did this one request go, and where did it slow down? | OpenTelemetry spans, W3C Trace Context across services                   | on, a no-op until an SDK is registered |
| [Prometheus metrics](/docs/observability/metrics)  | Is the system healthy in aggregate, and what to alert on?  | `@prometheus-io/client` or `prom-client` counters, histograms and gauges | off until `metrics` is set             |

Use tracing to debug one request: a single trace shows `client.emit() -> consumer -> handler -> reply` across every service that touched the message. Use metrics to run the system day to day: consumer lag, p99 handler latency, error rate, throughput per kind. Most production deployments run both, traces into an APM (Sentry, Datadog, Jaeger, Tempo, Honeycomb) and metrics into Prometheus and Grafana.

## Zero overhead when disabled

- **Tracing**: with no OpenTelemetry SDK registered in the host application, every tracer call short-circuits to a no-op.
- **Metrics**: with `metrics` omitted, the metrics module is never registered and no Prometheus client is imported. Per-message overhead is one `Map.get` that finds no listener.

The two are independent; they share only the `EventBus` that carries transport events.

## Quick start

```ts
// 1. Tracing: register any OpenTelemetry SDK (Sentry, Datadog, New Relic,
// @opentelemetry/sdk-node) before AppModule loads.
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
new NodeSDK({
  serviceName: 'orders-service',
  traceExporter: new OTLPTraceExporter({ url: 'http://collector:4318/v1/traces' }),
}).start();

// 2. Metrics: enable in forRoot.
import { PrometheusModule } from '@willsoto/nestjs-prometheus';
import { JetstreamModule } from '@horizon-republic/nestjs-jetstream';

@Module({
  imports: [
    PrometheusModule.register(),
    JetstreamModule.forRoot({
      name: 'orders',
      servers: ['nats://localhost:4222'],
      metrics: true,
    }),
  ],
})
export class AppModule {}
```

The tracing half needs nothing in `forRoot()`: once an OpenTelemetry SDK is registered, `PRODUCER`, `CONSUMER`, `CLIENT` and dead-letter spans start flowing with the W3C `traceparent` header carried in every NATS message. The metrics half needs `metrics: true` and a `/metrics` exporter; `@willsoto/nestjs-prometheus` writes to the same global registry, so no further wiring is needed.

## What tracing gives you

Trace context travels in NATS message headers, so one trace follows a message from `client.emit()` through every consumer, RPC hop and dead-letter branch, across services and across languages that speak W3C Trace Context. Four span kinds are on by default:

| Trace kind      | Span       | Fires on                                                     |
| --------------- | ---------- | ------------------------------------------------------------ |
| `Publish`       | `PRODUCER` | every `client.emit()` and the publish leg of `client.send()` |
| `Consume`       | `CONSUMER` | every handler invocation, one span per delivery attempt      |
| `RpcClientSend` | `CLIENT`   | the full RPC round-trip on the caller                        |
| `DeadLetter`    | `INTERNAL` | a message that exhausts its delivery attempts                |

Connection lifecycle, self-healing, provisioning, migration and shutdown spans are opt-in through `otel.traces`. Header capture is an allowlist, `{{defaults.otel.captureHeaders}}` by default, and payload capture is off unless you turn it on. Hooks such as `consumeHook` let you add your own attributes. The span catalog and every option are on the [tracing page](/docs/observability/tracing).

## What metrics give you

Metrics answer aggregate questions: does a consumer keep up, what is the p99 handler latency for `order.created`, how many messages reached the DLQ in the last hour. Names start with `{{defaults.metrics.prefix}}` by default, and every label value is bounded, so cardinality grows with your handler count only.

| Question                        | Metric                                                                     |
| ------------------------------- | -------------------------------------------------------------------------- |
| Is a consumer falling behind?   | `jetstream_consumer_num_pending`, `jetstream_consumer_num_ack_pending`     |
| How slow are handlers?          | `jetstream_handler_duration_seconds`                                       |
| Are handlers failing?           | `jetstream_messages_processed_total` by `status`, `jetstream_errors_total` |
| Are messages being lost to DLQ? | `jetstream_messages_dead_letter_total`                                     |
| Do RPC callers give up?         | `jetstream_rpc_timeout_total` by `side`, `jetstream_rpc_duration_seconds`  |
| Is NATS reachable?              | `jetstream_connection_up`                                                  |

Gauges are polled every {{defaults.metrics.pollInterval}} by default (`metrics.pollInterval`); counters and histograms update from transport events as they happen. The full catalog, bucket layout and PromQL starters are on the [metrics page](/docs/observability/metrics).

## Beyond traces and metrics

Both surfaces are built on transport events that you can subscribe to yourself. [Lifecycle hooks](/docs/guides/lifecycle-hooks) expose the same stream, from `Connect` and `Disconnect` to `HandlerCompleted`, `RpcCompleted` and `DeadLetter`, for structured logs or a metrics backend other than Prometheus. For a readiness probe, the [health indicator](/docs/guides/health-checks) reports connection state, round-trip time and whether every consumer is live, and the [dead letter queue](/docs/guides/dead-letter-queue) keeps failed messages for inspection.

<Example dir="10-distributed-tracing">Publishes, consumes and RPC calls exporting spans to the console, so one trace can be followed across every participant.</Example>

## See also

- [Distributed tracing](/docs/observability/tracing): OpenTelemetry options, span catalog and attributes
- [Prometheus metrics](/docs/observability/metrics): the metric catalog and PromQL examples
- [Lifecycle hooks](/docs/guides/lifecycle-hooks): subscribe to transport events directly
