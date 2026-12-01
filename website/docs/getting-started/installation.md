---
sidebar_position: 1
sidebar_label: "Installation"
title: "Install NestJS JetStream with NATS"
description: "Install the NestJS NATS JetStream transport, run NATS with Docker, line up peer dependencies, and check the NestJS, Node.js and NATS versions CI tests."
schema:
  type: Article
  headline: "Install NestJS JetStream with NATS"
  description: "Install the NestJS NATS JetStream transport, run NATS with Docker, line up peer dependencies, and check the NestJS, Node.js and NATS versions CI tests."
  datePublished: "2026-03-21"
  dateModified: "2026-12-01"
---

# Installation

> **Use when:** you are setting the package up for the first time, or lining up peer dependencies.
> **You get:** the install command, a local NATS through Docker, and the version ranges that matter.

Get the package installed, NATS running locally, and the peer dependencies lined up. If you already have NATS, skip straight to [Quick Start](./quick-start). Still deciding whether you need durable messaging at all? [Why JetStream?](/docs/getting-started/why-jetstream) compares it with the built-in NestJS NATS transport, and [migrating from the built-in transport](/docs/guides/migration) keeps your existing handlers.

## Install the package

```bash npm2yarn
npm install @horizon-republic/nestjs-jetstream
```

## Peer dependencies

Required, and already present in any standard NestJS project:

- `@nestjs/common`, `@nestjs/core`, `@nestjs/microservices`: `^10.2.0 || ^11.0.0 || ^12.0.0`
- `reflect-metadata` ^0.2.0
- `rxjs` ^7.8.0
- `@opentelemetry/api` ^1.9.0. The transport loads it whether or not tracing is on; without an OpenTelemetry SDK registered it does nothing. npm 7+ and pnpm install it with the package

Optional, install only for the feature that needs it:

- `msgpackr` `^1.11.0 || ^2.0.0` for the [MessagePack codec](/docs/guides/custom-codec#built-in-msgpackcodec)
- `@prometheus-io/client` ^0.16.0, or `prom-client` ^15.0.0, its previous name, for [Prometheus metrics](/docs/observability/metrics)

## Runtime requirements

- **Node.js** >= 22.0.0
- **TypeScript** >= 5.7 (required by `@nats-io/*` v3 typed array generics), with `moduleResolution` set to `node16`, `nodenext` or `bundler`: the `@nats-io/*` v3 type declarations do not resolve under the legacy `node10` setting
- **NATS Server** >= 2.10 with JetStream enabled; some features need a newer server, see below

### ES modules and CommonJS

The package ships an ES module and a CommonJS build, and so do the `@nats-io/*` packages it depends on. Load everything the same way within one application: `import` throughout, or `require` throughout, which is what a NestJS project compiled to CommonJS does. Mixing the two loads two copies of the transport and of the NATS client, and `instanceof` checks against NATS classes such as `JetStreamApiError` fail for objects created by the other copy.

## Compatibility

What the CI workflow runs on every pull request and every push to `main`:

| Component   | Supported range                | Verified in CI                                                                                                                                                                     |
| ----------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NestJS 12   | `^12.0.0`                      | Lint, type check and the full unit and integration suite with coverage, against NestJS 12.6, the release the repository develops on                                                |
| NestJS 11   | `^11.0.0`                      | Type check, build, loading the built package as CommonJS and as ES module, and the full unit and integration suite                                                                 |
| NestJS 10   | `^10.2.0`                      | Same as NestJS 11, against the latest 10.x; the `10.2.0` floor is not run separately                                                                                               |
| Node.js     | `>= 22.0.0` (`engines`)        | Lint, type check and the full suite with coverage on Node.js 26; build, loading the built package as CommonJS and as ES module, and the full suite on the latest Node.js 22 and 24 |
| NATS Server | `>= 2.10`, see the table below | Integration suites start `nats:2.15.3` per suite through Testcontainers, including a three-node cluster; version gates are checked against 2.10, 2.11 and 2.12 servers             |

What each release changed is in the [release notes](/docs/reference/release-notes), and what to do when upgrading between versions is in the [upgrading guide](/docs/reference/upgrading).

### NATS server versions

Measured against real servers. A feature used on an older server fails the boot, or the call, with a `JetstreamCapabilityError`, because those servers accept the settings and silently ignore them.

| Feature                                                                                                                  | Minimum NATS | JetStream API level |
| ------------------------------------------------------------------------------------------------------------------------ | ------------ | ------------------- |
| Events, RPC, broadcast, ordered events, dead letters, health, metrics, tracing                                           | 2.10         | none                |
| [Per-message TTL](/docs/guides/per-message-ttl): `ttl()`, `allow_msg_ttl`                                                | 2.11         | 1                   |
| [Scheduled messages](/docs/guides/scheduling): `scheduleAt()`, `allow_msg_schedules`, one-shot `client.schedule({ at })` | 2.12         | 2                   |
| [Recurring schedules](/docs/guides/recurring-schedules): cron and intervals                                              | 2.14         | 4                   |

In a cluster, upgrade every node before using a feature: the check reads the level of the server the client talks to, which says nothing about a stream leader still on an older node.

#### Server upgrades that need a config change

- **NATS 2.15** caps a stream at 1000 consumers unless its config or the account sets `max_consumers` (server option `jetstream.limits.default_max_consumers`). Streams this library creates set `max_consumers` explicitly; a stream you [provision yourself](/docs/guides/external-infrastructure) falls under the cap.
- **NATS 2.16** switches acknowledgements to a new subject format. Subject permissions or account imports and exports that name `$JS.ACK.<stream>.>` or `$JS.FC.<stream>.>` stop matching: change them to `$JS.ACK.>` and `$JS.FC.>` before upgrading. The library reads acks through the client, so its code needs no change. See the [NATS 2.15 upgrade notes](https://docs.nats.io/release-notes/upgrade-to-2.15).

## Run NATS locally

The fastest way to get a JetStream-enabled NATS server running is with Docker:

```bash
docker run -d --name nats -p 4222:4222 nats:2.15 -js
```

This starts NATS on `localhost:4222` with JetStream enabled (`-js` flag).

To verify it's running:

```bash
docker logs nats | head -5
```

<details>
<summary>NATS via Docker Compose for local development</summary>

```yaml title="docker-compose.yml"
services:
  nats:
    image: nats:2.15
    command: -js
    ports:
      - "4222:4222"
      - "8222:8222" # monitoring
```

The monitoring port (`8222`) gives you access to the [NATS monitoring endpoint](https://docs.nats.io/running-a-nats-service/configuration/monitoring) for debugging.

</details>

## What's next?

Once you have the package installed and NATS running, head to the [Quick Start](/docs/getting-started/quick-start) to wire up your first handlers.
