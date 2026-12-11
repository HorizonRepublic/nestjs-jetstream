# Changelog

## [3.3.1](https://github.com/HorizonRepublic/nestjs-jetstream/compare/nestjs-jetstream-v3.3.0...nestjs-jetstream-v3.3.1) (2026-12-11)


### Bug Fixes

* **docs:** point Markdown copies at their HTML page with a canonical header ([d0c7709](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d0c7709bda804b5fc0bd90774df28d68517b1abe))
* **docs:** serve the docs Worker only on the custom domain ([d0c7709](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d0c7709bda804b5fc0bd90774df28d68517b1abe))

## [3.3.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/nestjs-jetstream-v3.2.0...nestjs-jetstream-v3.3.0) (2026-12-01)


### Features

* **api:** export the retry, ack extension, connection and tracing defaults ([a5de8ef](https://github.com/HorizonRepublic/nestjs-jetstream/commit/a5de8efeee1be5e661671e06b06279fbb16a95a2))


### Bug Fixes

* **ack-extension:** keep the extension interval within half of ack_wait ([9df7a7f](https://github.com/HorizonRepublic/nestjs-jetstream/commit/9df7a7fcacd069b94b3ab186025d4d60d4ce8c86))
* **ack-extension:** shorten an interval that reaches ack_wait so handlers never run twice ([a9939b3](https://github.com/HorizonRepublic/nestjs-jetstream/commit/a9939b374e9bb4858776f55bdbe62c3e36fc4aa5))
* **config:** reject concurrency and timeouts that no handler slot or timer can honour ([a9939b3](https://github.com/HorizonRepublic/nestjs-jetstream/commit/a9939b374e9bb4858776f55bdbe62c3e36fc4aa5))
* **connection:** warn when an async NATS authenticator outlives the server auth timeout ([78e7784](https://github.com/HorizonRepublic/nestjs-jetstream/commit/78e7784734043e757bd14ebbacbe487a6fec34bc))
* **otel:** never capture transport, dead-letter or x-b3 headers as span attributes ([b99b8e1](https://github.com/HorizonRepublic/nestjs-jetstream/commit/b99b8e1e872cf5b1c283388d87132c40ec87c13a))
* **routing:** keep a stalled gate quiet and linear on huge backlogs ([9df7a7f](https://github.com/HorizonRepublic/nestjs-jetstream/commit/9df7a7fcacd069b94b3ab186025d4d60d4ce8c86))
* **routing:** keep hung-handler limits past the platform timer maximum ([a9939b3](https://github.com/HorizonRepublic/nestjs-jetstream/commit/a9939b374e9bb4858776f55bdbe62c3e36fc4aa5))
* **routing:** never hand back a parked message on its final delivery ([a9939b3](https://github.com/HorizonRepublic/nestjs-jetstream/commit/a9939b374e9bb4858776f55bdbe62c3e36fc4aa5))
* **shutdown:** give up parked messages once the handler budget runs out ([9df7a7f](https://github.com/HorizonRepublic/nestjs-jetstream/commit/9df7a7fcacd069b94b3ab186025d4d60d4ce8c86))
* **site:** point index pages to their real markdown copy ([b99b8e1](https://github.com/HorizonRepublic/nestjs-jetstream/commit/b99b8e1e872cf5b1c283388d87132c40ec87c13a))


### Bumps

* **nats:** update nats.js to 3.5.0 ([78e7784](https://github.com/HorizonRepublic/nestjs-jetstream/commit/78e7784734043e757bd14ebbacbe487a6fec34bc))

## [3.2.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/nestjs-jetstream-v3.1.0...nestjs-jetstream-v3.2.0) (2026-11-02)


### Features

* **wildcard-pattern:** add subject pattern match ([#285](https://github.com/HorizonRepublic/nestjs-jetstream/issues/285)) ([e49b293](https://github.com/HorizonRepublic/nestjs-jetstream/commit/e49b29343f47bc15fe0d5c39b0907e4304cc1281))


### Bug Fixes

* **otel:** report the declared handler pattern on consume and dead-letter spans ([4b2e5be](https://github.com/HorizonRepublic/nestjs-jetstream/commit/4b2e5be94bd22c4a16243b0c1f679134da745787))
* **routing:** warn when * or &gt; sits inside a handler pattern token ([4b2e5be](https://github.com/HorizonRepublic/nestjs-jetstream/commit/4b2e5be94bd22c4a16243b0c1f679134da745787))

## [3.1.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/nestjs-jetstream-v3.0.0...nestjs-jetstream-v3.1.0) (2026-10-30)


### Features

* **dlq:** inspect, redrive and purge dead letters through JetstreamDlq, and empty the DLQ with purgeAll ([a6fb2b3](https://github.com/HorizonRepublic/nestjs-jetstream/commit/a6fb2b3ac7404a1cfa8a9e59932ad7d5a292b1ad))
* **errors:** pass typed delivery errors to onDeadLetter ([29d264c](https://github.com/HorizonRepublic/nestjs-jetstream/commit/29d264c5a448d96d05b2bdcd8919403ab275ac2a))
* **errors:** reject publishes into a full stream with JetstreamPublishError ([29d264c](https://github.com/HorizonRepublic/nestjs-jetstream/commit/29d264c5a448d96d05b2bdcd8919403ab275ac2a))
* **errors:** type every user-reachable error with a reason and an isJetstreamError guard ([29d264c](https://github.com/HorizonRepublic/nestjs-jetstream/commit/29d264c5a448d96d05b2bdcd8919403ab275ac2a))
* **provisioning:** warn about streams and the metadata bucket left on a single replica of clustered JetStream ([cd9e595](https://github.com/HorizonRepublic/nestjs-jetstream/commit/cd9e5954541b6e9ce48e5fa4ce7a2384d22883ed))


### Bug Fixes

* **client:** build forFeature clients from their connection's options ([c34e225](https://github.com/HorizonRepublic/nestjs-jetstream/commit/c34e225bcb1ffff689c03c60343477828457794e))
* **client:** keep JetStream RPC calls pending across a disconnect ([c34e225](https://github.com/HorizonRepublic/nestjs-jetstream/commit/c34e225bcb1ffff689c03c60343477828457794e))
* **client:** reject reserved headers on records built without the builder and accept Nats-Expected-* ([44a2d41](https://github.com/HorizonRepublic/nestjs-jetstream/commit/44a2d41a9f5e7758b8ebf6bc2742e573c41e83b6))
* **client:** report JetStream RPC calls abandoned by the caller as cancelled ([c34e225](https://github.com/HorizonRepublic/nestjs-jetstream/commit/c34e225bcb1ffff689c03c60343477828457794e))
* **connection:** rebuild client state after a terminal close ([c34e225](https://github.com/HorizonRepublic/nestjs-jetstream/commit/c34e225bcb1ffff689c03c60343477828457794e))
* **connection:** refuse to reconnect once shutdown has begun ([44a2d41](https://github.com/HorizonRepublic/nestjs-jetstream/commit/44a2d41a9f5e7758b8ebf6bc2742e573c41e83b6))
* **connection:** report refused NATS connections as JetstreamConnectionError ([29d264c](https://github.com/HorizonRepublic/nestjs-jetstream/commit/29d264c5a448d96d05b2bdcd8919403ab275ac2a))
* **consumers:** retry consume flows as soon as NATS reconnects ([44a2d41](https://github.com/HorizonRepublic/nestjs-jetstream/commit/44a2d41a9f5e7758b8ebf6bc2742e573c41e83b6))
* **consumers:** retry failed events for about 100 seconds before dead-lettering them ([1ee6043](https://github.com/HorizonRepublic/nestjs-jetstream/commit/1ee60436bf7798463fc29c11f559efc00208846b))
* **dead-letter:** capture JetStream commands whose only delivery was abandoned ([d50823d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d50823d6b342675e03f76828b5c1dc5c67de3461))
* **dead-letter:** let a handler running on the final delivery settle its message, and capture it on shutdown ([d50823d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d50823d6b342675e03f76828b5c1dc5c67de3461))
* **dlq:** fall back to onDeadLetter without retrying when the DLQ stream is full ([4ba1320](https://github.com/HorizonRepublic/nestjs-jetstream/commit/4ba13202411e8ebfb0ab219122b8eaa833123797))
* **dlq:** hold up to max_msgs dead letters instead of capping the single DLQ subject at 50,000 ([4ba1320](https://github.com/HorizonRepublic/nestjs-jetstream/commit/4ba13202411e8ebfb0ab219122b8eaa833123797))
* **dlq:** refuse a purge whose filter criteria are all undefined ([cf66671](https://github.com/HorizonRepublic/nestjs-jetstream/commit/cf66671cb231170abf47fd50ca3500f065a70068))
* **dlq:** reject NaN, negative or fractional sequence bounds and invalid dates in DLQ filters ([cf66671](https://github.com/HorizonRepublic/nestjs-jetstream/commit/cf66671cb231170abf47fd50ca3500f065a70068))
* **health:** report a connection down once its handlers lost it for good ([c34e225](https://github.com/HorizonRepublic/nestjs-jetstream/commit/c34e225bcb1ffff689c03c60343477828457794e))
* **health:** report consumer flows and degrade on stalled ones, with an opt-in readiness failure ([44a2d41](https://github.com/HorizonRepublic/nestjs-jetstream/commit/44a2d41a9f5e7758b8ebf6bc2742e573c41e83b6))
* **metrics:** count schedule handler errors as handler errors ([d50823d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d50823d6b342675e03f76828b5c1dc5c67de3461))
* **metrics:** label rpc_timeout_total with the declared pattern and side ([44a2d41](https://github.com/HorizonRepublic/nestjs-jetstream/commit/44a2d41a9f5e7758b8ebf6bc2742e573c41e83b6))
* **metrics:** track connection_up per named connection ([44a2d41](https://github.com/HorizonRepublic/nestjs-jetstream/commit/44a2d41a9f5e7758b8ebf6bc2742e573c41e83b6))
* **migration:** check per-subject limits before deleting the original ([5e176d0](https://github.com/HorizonRepublic/nestjs-jetstream/commit/5e176d0244cc278adfb3f272f7f6248e78912a8d))
* **migration:** give back messages sourcing moved out of a work-queue stream when a migration fails before the delete ([8b071af](https://github.com/HorizonRepublic/nestjs-jetstream/commit/8b071afbc9283fe26f14f89c17f1f4c472a4cd51))
* **migration:** keep a migration lock lost to a takeover or to silence from writing or acting on it ([cf66671](https://github.com/HorizonRepublic/nestjs-jetstream/commit/cf66671cb231170abf47fd50ca3500f065a70068))
* **migration:** keep a takeover claim from rolling back the backup's config ([cf66671](https://github.com/HorizonRepublic/nestjs-jetstream/commit/cf66671cb231170abf47fd50ca3500f065a70068))
* **migration:** lock destructive migrations with the backup stream and a heartbeat so pods never undo each other's work ([8b071af](https://github.com/HorizonRepublic/nestjs-jetstream/commit/8b071afbc9283fe26f14f89c17f1f4c472a4cd51))
* **migration:** pause work-queue consumers while a stream is copied ([5e176d0](https://github.com/HorizonRepublic/nestjs-jetstream/commit/5e176d0244cc278adfb3f272f7f6248e78912a8d))
* **migration:** refuse to migrate a non-empty stream that allows message schedules ([5e176d0](https://github.com/HorizonRepublic/nestjs-jetstream/commit/5e176d0244cc278adfb3f272f7f6248e78912a8d))
* **migration:** resume an interrupted migration of the DLQ stream ([8b071af](https://github.com/HorizonRepublic/nestjs-jetstream/commit/8b071afbc9283fe26f14f89c17f1f4c472a4cd51))
* **migration:** stop before deleting anything when the new limits cannot hold the stream's messages ([8b071af](https://github.com/HorizonRepublic/nestjs-jetstream/commit/8b071afbc9283fe26f14f89c17f1f4c472a4cd51))
* **migration:** wait for sourcing while it makes progress instead of failing after a fixed 30 seconds ([8b071af](https://github.com/HorizonRepublic/nestjs-jetstream/commit/8b071afbc9283fe26f14f89c17f1f4c472a4cd51))
* **otel:** keep consuming when a shouldTraceConsume predicate throws ([5dd6840](https://github.com/HorizonRepublic/nestjs-jetstream/commit/5dd6840a8c8a29ce882b9197f346a9060b30869e))
* **routing:** keep queued messages alive while handlers make progress, and hand them back when every handler hangs ([d50823d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d50823d6b342675e03f76828b5c1dc5c67de3461))
* **rpc:** free the concurrency slot when a JetStream RPC handler times out ([5dd6840](https://github.com/HorizonRepublic/nestjs-jetstream/commit/5dd6840a8c8a29ce882b9197f346a9060b30869e))
* **rpc:** keep JetStream commands alive until the RPC timeout ([d50823d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d50823d6b342675e03f76828b5c1dc5c67de3461))
* **schedule:** report a missing schedule stream only when the server says so ([29d264c](https://github.com/HorizonRepublic/nestjs-jetstream/commit/29d264c5a448d96d05b2bdcd8919403ab275ac2a))
* **server:** resume a recreated broadcast consumer after its ack floor ([5e176d0](https://github.com/HorizonRepublic/nestjs-jetstream/commit/5e176d0244cc278adfb3f272f7f6248e78912a8d))
* **server:** tear down a partially started connection before retrying its boot ([5dd6840](https://github.com/HorizonRepublic/nestjs-jetstream/commit/5dd6840a8c8a29ce882b9197f346a9060b30869e))
* **shutdown:** let in-flight handlers and dead-letter captures settle before a bounded drain ([5dd6840](https://github.com/HorizonRepublic/nestjs-jetstream/commit/5dd6840a8c8a29ce882b9197f346a9060b30869e))
* **streams:** reject publishes to a full event, command or DLQ stream instead of evicting unprocessed messages ([4ba1320](https://github.com/HorizonRepublic/nestjs-jetstream/commit/4ba13202411e8ebfb0ab219122b8eaa833123797))

## [3.0.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/nestjs-jetstream-v2.13.0...nestjs-jetstream-v3.0.0) (2026-10-23)


### ⚠ BREAKING CHANGES

* **provisioning:** move allowDestructiveMigration under provisioning
* **options:** take ordered consumer options in a raw consumer block
* **options:** drop subjects and description from stream overrides
* **options:** take a bare management mode on dlq and ordered
* **options:** rename the publisher-only switch to publisherOnly
* **routing:** pace handler retries with delayed naks
* **dlq:** provision the dead-letter stream by default
* require Node 22
* **streams:** right-size default stream reservations

### Features

* **client:** create, cancel and list schedules from a client ([74742a4](https://github.com/HorizonRepublic/nestjs-jetstream/commit/74742a4be2645a5c748b51bd858ab7264d01cdd1))
* **client:** reach services that consume on a custom subject prefix ([52426c7](https://github.com/HorizonRepublic/nestjs-jetstream/commit/52426c71557280709bbf9fd7af21f00c3a17e068))
* **connection:** refuse features the NATS server is too old to run ([74742a4](https://github.com/HorizonRepublic/nestjs-jetstream/commit/74742a4be2645a5c748b51bd858ab7264d01cdd1))
* **connections:** add the connectJetstreamMicroservices bootstrap helper and startup guard ([d244e6a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d244e6a15b7ba9a5436ee06eb3ce6b533606b5a8))
* **connections:** bind handlers to a connection with @JetstreamConnection and pattern extras ([d244e6a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d244e6a15b7ba9a5436ee06eb3ce6b533606b5a8))
* **connections:** connect non-critical connections lazily with background retry ([d244e6a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d244e6a15b7ba9a5436ee06eb3ce6b533606b5a8))
* **connections:** connect one service to several NATS clusters through named connections ([d244e6a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d244e6a15b7ba9a5436ee06eb3ce6b533606b5a8))
* **connections:** let forFeature clients publish on a named connection ([d244e6a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d244e6a15b7ba9a5436ee06eb3ce6b533606b5a8))
* **deps:** support NestJS 12 ([ecf05ab](https://github.com/HorizonRepublic/nestjs-jetstream/commit/ecf05ab3b4cb49ca91f2fcaeecb86987274d41fa))
* **dlq:** accept dlq: true ([82d961d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/82d961d341d1d1a1e5a21a764642681650d8be50))
* **dlq:** dead-letter messages whose deliveries ran out without the handler settling them ([731263a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/731263a30a5e2850e45840c7cf7833c540b6acad))
* **dlq:** provision the dead-letter stream by default ([7f283f4](https://github.com/HorizonRepublic/nestjs-jetstream/commit/7f283f4262c6bc8c50f9861aab1ea46f01571bb3))
* **health:** name the result type of isHealthy ([a83842a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/a83842adc57c0d964a6cf367eda573643c22803e))
* **health:** report degraded state and a per-connection breakdown ([d244e6a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d244e6a15b7ba9a5436ee06eb3ce6b533606b5a8))
* **hooks:** tag hook events with the originating connection ([d244e6a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d244e6a15b7ba9a5436ee06eb3ce6b533606b5a8))
* **metrics:** accept @prometheus-io/client alongside prom-client ([768f786](https://github.com/HorizonRepublic/nestjs-jetstream/commit/768f786f97b9c61337ec61517eb76806e0f76a16))
* **metrics:** export MetricsConfig, MetricsOption and HistogramBuckets ([4d89474](https://github.com/HorizonRepublic/nestjs-jetstream/commit/4d894741f58dfc5fd0e0e65736df547414cd4822))
* **options:** rename the publisher-only switch to publisherOnly ([82d961d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/82d961d341d1d1a1e5a21a764642681650d8be50))
* **routing:** make the ack extension limit configurable and log when it lapses ([731263a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/731263a30a5e2850e45840c7cf7833c540b6acad))
* **routing:** pace handler retries with delayed naks ([7f283f4](https://github.com/HorizonRepublic/nestjs-jetstream/commit/7f283f4262c6bc8c50f9861aab1ea46f01571bb3))
* **schedule:** cancel schedules whose ticks no handler takes ([74742a4](https://github.com/HorizonRepublic/nestjs-jetstream/commit/74742a4be2645a5c748b51bd858ab7264d01cdd1))
* **schedule:** declare cron and interval schedules on event handlers ([74742a4](https://github.com/HorizonRepublic/nestjs-jetstream/commit/74742a4be2645a5c748b51bd858ab7264d01cdd1))
* **shutdown:** drain every connection in two phases ([d244e6a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d244e6a15b7ba9a5436ee06eb3ce6b533606b5a8))
* **streams:** right-size default stream reservations ([7f283f4](https://github.com/HorizonRepublic/nestjs-jetstream/commit/7f283f4262c6bc8c50f9861aab1ea46f01571bb3))
* **streams:** stamp stream ownership to catch two connections claiming one stream ([d244e6a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d244e6a15b7ba9a5436ee06eb3ce6b533606b5a8))


### Bug Fixes

* **ack-extension:** stop extending a message after five minutes ([7f283f4](https://github.com/HorizonRepublic/nestjs-jetstream/commit/7f283f4262c6bc8c50f9861aab1ea46f01571bb3))
* **build:** load the ESM build under NestJS 10 and 11 ([731263a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/731263a30a5e2850e45840c7cf7833c540b6acad))
* **client:** accept msgpackr 2.x in the peer range ([41082c8](https://github.com/HorizonRepublic/nestjs-jetstream/commit/41082c81bf7b4e3a3c5709ee6badb95078435f68))
* **client:** compile against NestJS 10 ([a83842a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/a83842adc57c0d964a6cf367eda573643c22803e))
* **client:** recognise records built by the other module format ([731263a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/731263a30a5e2850e45840c7cf7833c540b6acad))
* **client:** schedule a broadcast under the caller's custom broadcast prefix ([52426c7](https://github.com/HorizonRepublic/nestjs-jetstream/commit/52426c71557280709bbf9fd7af21f00c3a17e068))
* **deps:** declare @opentelemetry/api as a required peer dependency ([731263a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/731263a30a5e2850e45840c7cf7833c540b6acad))
* **dlq:** stop claiming the stream name override is ignored ([82d961d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/82d961d341d1d1a1e5a21a764642681650d8be50))
* **docs:** keep the generated API reference out of the search index ([4a532ef](https://github.com/HorizonRepublic/nestjs-jetstream/commit/4a532efb0ce41cc832df5970836b98726e40f006))
* **docs:** resolve the TypeDoc markdown plugin under pnpm 11.17 ([06e9a4a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/06e9a4a958fe53eef907fe52377b1c0810dd10a0))
* **errors:** preserve the original NATS error as cause ([ecf05ab](https://github.com/HorizonRepublic/nestjs-jetstream/commit/ecf05ab3b4cb49ca91f2fcaeecb86987274d41fa))
* **health:** bound the connection probe so a stalled server cannot hang the check ([d244e6a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d244e6a15b7ba9a5436ee06eb3ce6b533606b5a8))
* **metrics:** stop importing prom-client from the published type declarations ([768f786](https://github.com/HorizonRepublic/nestjs-jetstream/commit/768f786f97b9c61337ec61517eb76806e0f76a16))
* **options:** fail at boot on options removed in v3 ([82d961d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/82d961d341d1d1a1e5a21a764642681650d8be50))
* **routing:** nak the concurrency backlog on shutdown ([7f283f4](https://github.com/HorizonRepublic/nestjs-jetstream/commit/7f283f4262c6bc8c50f9861aab1ea46f01571bb3))
* **rpc:** answer with an error when a reply fails to encode ([7f283f4](https://github.com/HorizonRepublic/nestjs-jetstream/commit/7f283f4262c6bc8c50f9861aab1ea46f01571bb3))
* **site:** read the last colours from tokens and lift muted text to AA ([5ac414d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/5ac414d45254bcc57b4284423880bb6b54800d35))


### Code Refactoring

* **options:** drop subjects and description from stream overrides ([82d961d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/82d961d341d1d1a1e5a21a764642681650d8be50))
* **options:** take a bare management mode on dlq and ordered ([82d961d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/82d961d341d1d1a1e5a21a764642681650d8be50))
* **options:** take ordered consumer options in a raw consumer block ([82d961d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/82d961d341d1d1a1e5a21a764642681650d8be50))
* **provisioning:** move allowDestructiveMigration under provisioning ([82d961d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/82d961d341d1d1a1e5a21a764642681650d8be50))


### Build System

* require Node 22 ([7f283f4](https://github.com/HorizonRepublic/nestjs-jetstream/commit/7f283f4262c6bc8c50f9861aab1ea46f01571bb3))

## [2.13.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.12.1...v2.13.0) (2026-06-15)


### Features

* **naming:** honor custom stream names, durable names, and subject prefixes ([2303add](https://github.com/HorizonRepublic/nestjs-jetstream/commit/2303add7a71210f238744426656c7d531173adb9))
* **provisioning:** bind to externally managed streams and consumers with ManagementMode.Manual ([2303add](https://github.com/HorizonRepublic/nestjs-jetstream/commit/2303add7a71210f238744426656c7d531173adb9))


### Bug Fixes

* **binder:** reject schedule-swallowing consumer filters at boot ([2303add](https://github.com/HorizonRepublic/nestjs-jetstream/commit/2303add7a71210f238744426656c7d531173adb9))
* **binder:** treat unfiltered consumers as covering handler subjects ([2303add](https://github.com/HorizonRepublic/nestjs-jetstream/commit/2303add7a71210f238744426656c7d531173adb9))
* **naming:** route self-rpc, broadcast publish, and metrics labels through the resolver ([2303add](https://github.com/HorizonRepublic/nestjs-jetstream/commit/2303add7a71210f238744426656c7d531173adb9))

## [2.12.1](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.12.0...v2.12.1) (2026-06-11)


### Bug Fixes

* **streams:** drop the self-overlapping broadcast schedule subject ([#185](https://github.com/HorizonRepublic/nestjs-jetstream/issues/185)) ([cde5fd9](https://github.com/HorizonRepublic/nestjs-jetstream/commit/cde5fd9176455f1a47ab7097e399a36800db5b5c))

## [2.12.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.11.1...v2.12.0) (2026-06-11)


### Features

* **provisioning:** boot summary, actionable errors, and opt-in storage preflight ([#175](https://github.com/HorizonRepublic/nestjs-jetstream/issues/175)) ([815fb6c](https://github.com/HorizonRepublic/nestjs-jetstream/commit/815fb6c0eaa31c5f467489172333248009e9e403))


### Bug Fixes

* **client:** apply ttl to the delivered message instead of the schedule holder ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))
* **client:** fail fast when a JetStream RPC publish is deduplicated ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))
* **client:** publish each scheduled message to a unique schedule subject ([#178](https://github.com/HorizonRepublic/nestjs-jetstream/issues/178)) ([573253b](https://github.com/HorizonRepublic/nestjs-jetstream/commit/573253b0f188a2b00c46e851b8dec9330a3f7236))
* **client:** reject scheduleAt for ordered patterns ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))
* **codec:** decode empty payloads as undefined ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))
* **dlq:** change Dead Letter Queue retention policy to Limits ([#177](https://github.com/HorizonRepublic/nestjs-jetstream/issues/177)) ([6f1b220](https://github.com/HorizonRepublic/nestjs-jetstream/commit/6f1b22057ce37d93bdccbdfeefb988366ed1928b))
* **dlq:** engage dead-letter handling when dlq is configured without onDeadLetter ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))
* **dlq:** retry the DLQ publish in-process and stop promising redelivery ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))
* **events:** capture unroutable messages in the DLQ instead of terminating them ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))
* **events:** escalate ctx.retry() on the final delivery to dead-letter handling ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))
* **headers:** block user-set NATS control headers and drop them from DLQ republish ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))
* **migration:** close the data-loss windows in destructive stream migration ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))
* **routing:** contain settlement failures on degraded connections ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))
* **routing:** keep ack extension running for backlogged messages ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))
* **server:** subscribe routers before consumers start delivering ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))
* **streams:** stop services from clobbering the shared broadcast stream ([3ece450](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3ece450a805f51f10bc14e12d51de6c2f96d7855))

## [2.11.1](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.11.0...v2.11.1) (2026-05-27)


### Bug Fixes

* **observability:** unify metrics and otel under the factory result ([#171](https://github.com/HorizonRepublic/nestjs-jetstream/issues/171)) ([70dce19](https://github.com/HorizonRepublic/nestjs-jetstream/commit/70dce19aa2a999b70a01b93530a9c410ae521784))

## [2.11.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.10.0...v2.11.0) (2026-05-27)


### Features

* **observability:** built-in Prometheus metrics ([#164](https://github.com/HorizonRepublic/nestjs-jetstream/issues/164)) ([ad32c35](https://github.com/HorizonRepublic/nestjs-jetstream/commit/ad32c353a9b01a6a225cb7d8acc580858234f50d)) — counters, histograms, and gauges covering throughput, handler / publish / RPC latency, consumer lag, dead letters, and connection health. Enabled via `forRoot({ metrics: true })`. Writes to a `prom-client` registry — pairs zero-config with `@willsoto/nestjs-prometheus` or any other `prom-client`-based exporter. `prom-client` is an optional peer; nothing is loaded when `metrics` is omitted.
* **observability:** new `TransportEvent` surface ([#164](https://github.com/HorizonRepublic/nestjs-jetstream/issues/164)) — `HandlerCompleted`, `Published`, and `RpcCompleted` join `ConsumerRecovered` as public hook signals, with `EventBus.subscribe()` supporting multiple subscribers per event so user hooks and built-in observers can coexist.
* **docs:** Diátaxis-aligned documentation refactor ([#165](https://github.com/HorizonRepublic/nestjs-jetstream/issues/165)) ([3e8e157](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3e8e157193dd5ace5cf9c66a30bf3e7c2a07e96b)) — new top-level **Observability** section (overview + tracing + metrics), `Module Configuration` and `Release Notes` moved to `/reference`, how-to guides renamed to the `How to X` form, table-heavy pages restructured into prose / definition lists / TypeScript declarations.
* **docs:** custom domain at [nestjs-jetstream.horizon-republic.dev](https://nestjs-jetstream.horizon-republic.dev) — site now served from a dedicated subdomain on Cloudflare DNS. The old GitHub Pages URL 301-redirects automatically; bookmarks and external links keep working.
* **docs:** redesign documentation site ([#149](https://github.com/HorizonRepublic/nestjs-jetstream/issues/149)) ([c4a3c87](https://github.com/HorizonRepublic/nestjs-jetstream/commit/c4a3c87071c5b3e65dd2acf877529581ab287617))


### Bug Fixes

* **routing:** fail-fast on duplicate handler patterns ([#166](https://github.com/HorizonRepublic/nestjs-jetstream/issues/166)) ([fce2b69](https://github.com/HorizonRepublic/nestjs-jetstream/commit/fce2b69a6adbb1413e02a951dcc752cc37fa562b)) — `@EventPattern()` / `@MessagePattern()` declared twice with the same pattern string now throws at bootstrap. Previously NestJS silently overwrote duplicate RPC handlers (last wins) and appended duplicate event handlers to a linked list (double-ack / double-process every message) — both manifested only in production traffic.
* **observability:** emit `ConsumerRecovered` after self-healing succeeds, not on stream end ([#154](https://github.com/HorizonRepublic/nestjs-jetstream/issues/154)) ([2609f87](https://github.com/HorizonRepublic/nestjs-jetstream/commit/2609f87c9a78f7ce7c6c79eb6857cff3df5930d6))
* **docs:** README polish — collapsed badge anchors, hardcoded NestJS peer major on landing ([61668e1](https://github.com/HorizonRepublic/nestjs-jetstream/commit/61668e101ab56a473e781e17c4fb377556a9b315), [529ed08](https://github.com/HorizonRepublic/nestjs-jetstream/commit/529ed088286eb2af810195eba2bcde979e858ae6))

## [2.10.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.9.1...v2.10.0) (2026-04-25)


### Features

* built-in OpenTelemetry distributed tracing (W3C Trace Context) ([#146](https://github.com/HorizonRepublic/nestjs-jetstream/issues/146)) ([d8f77ef](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d8f77efd60bdbcd41d891c87281407966608bc57))

## [2.9.1](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.9.0...v2.9.1) (2026-04-16)


### Bug Fixes

* post-v2.9.0 documentation sweep and public API cleanup ([#128](https://github.com/HorizonRepublic/nestjs-jetstream/issues/128)) ([341c02c](https://github.com/HorizonRepublic/nestjs-jetstream/commit/341c02cada00ac251dc565f162de05e75b2bf5d1))


### Performance Improvements

* hot-path routing optimizations + MsgpackCodec ([#135](https://github.com/HorizonRepublic/nestjs-jetstream/issues/135)) ([01e6198](https://github.com/HorizonRepublic/nestjs-jetstream/commit/01e6198ed4f36b741d190b9454bc90b7cf5b3938))

## [2.9.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.8.0...v2.9.0) (2026-04-10)


### Features

* first-class Dead Letter Queue (DLQ) ([#123](https://github.com/HorizonRepublic/nestjs-jetstream/issues/123)) ([835ec79](https://github.com/HorizonRepublic/nestjs-jetstream/commit/835ec79dbaaa81e4136da7d98117b06da68409a3))
* handler metadata registry (NATS KV) ([#110](https://github.com/HorizonRepublic/nestjs-jetstream/issues/110)) ([#121](https://github.com/HorizonRepublic/nestjs-jetstream/issues/121)) ([cd99694](https://github.com/HorizonRepublic/nestjs-jetstream/commit/cd996941615ad7db026120965ccaaa43507371df))
* per-message TTL via JetstreamRecordBuilder.ttl() ([#120](https://github.com/HorizonRepublic/nestjs-jetstream/issues/120)) ([d37fd62](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d37fd62f691485eaa43fc6961167631db72dd8a8))
* stream migration & self-healing consumer recovery ([#118](https://github.com/HorizonRepublic/nestjs-jetstream/issues/118)) ([ddef850](https://github.com/HorizonRepublic/nestjs-jetstream/commit/ddef850124877ff2964b36bc083f7dcfdda853bf))

## [2.8.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.7.1...v2.8.0) (2026-04-01)


### Features

* message scheduling (delayed jobs) ([#114](https://github.com/HorizonRepublic/nestjs-jetstream/issues/114)) ([c7f2a0a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/c7f2a0a1a2f648fdffbf62ec73b35f1b4e0fb29e))
* migrate from nats to @nats-io/* scoped packages (v3.x) ([#112](https://github.com/HorizonRepublic/nestjs-jetstream/issues/112)) ([9cf1054](https://github.com/HorizonRepublic/nestjs-jetstream/commit/9cf1054bcbd0afeec146f6e8dc54bf103063500e))


### Bug Fixes

* add scheduling guide to sidebar navigation ([723f94f](https://github.com/HorizonRepublic/nestjs-jetstream/commit/723f94f19a1e456139dbfcafc4cbac6a744089fd))

## [2.7.1](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.7.0...v2.7.1) (2026-03-30)


### Bug Fixes

* Add Export Essential Naming and Subject Helpers ([#96](https://github.com/HorizonRepublic/nestjs-jetstream/issues/96)) ([1cf5e2c](https://github.com/HorizonRepublic/nestjs-jetstream/commit/1cf5e2c7ebdb565d12777acd12c0eda857dea87f))

## [2.7.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.6.1...v2.7.0) (2026-03-30)


### Features

* handler-controlled settlement, metadata getters, and hot-path performance ([#92](https://github.com/HorizonRepublic/nestjs-jetstream/issues/92)) ([97d45e4](https://github.com/HorizonRepublic/nestjs-jetstream/commit/97d45e4be1ddf469ea40910251da7a3a38be983a))

## [2.6.1](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.6.0...v2.6.1) (2026-03-25)


### Bug Fixes

* revert typescript to 5.9 (TS 6 breaks DTS build via baseUrl deprecation) ([e3f2e36](https://github.com/HorizonRepublic/nestjs-jetstream/commit/e3f2e36eda38a29c1ce7740b252e9527da2f222d))

## [2.6.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.5.1...v2.6.0) (2026-03-25)


### Features

* performance optimization + code quality refactoring ([#83](https://github.com/HorizonRepublic/nestjs-jetstream/issues/83)) ([9c64d7d](https://github.com/HorizonRepublic/nestjs-jetstream/commit/9c64d7de3ed94237f3f4bdd091c562b75cfa0c8d))

## [2.5.1](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.5.0...v2.5.1) (2026-03-23)


### Bug Fixes

* guard subscribeToFirst error handler against post-resolve rejection ([#76](https://github.com/HorizonRepublic/nestjs-jetstream/issues/76)) ([7e69f30](https://github.com/HorizonRepublic/nestjs-jetstream/commit/7e69f30f7ac9232372990ec38d17f9fcedf8d902))

## [2.5.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.4.1...v2.5.0) (2026-03-21)


### ⚠ BREAKING CHANGES

* replace nanos() with toNanos(value, unit) ([#73](https://github.com/HorizonRepublic/nestjs-jetstream/issues/73))

### Miscellaneous Chores

* override release version ([f3e1152](https://github.com/HorizonRepublic/nestjs-jetstream/commit/f3e11528a5b127aa8d8ef17fd776cd72ba00b89e))


### Code Refactoring

* replace nanos() with toNanos(value, unit) ([#73](https://github.com/HorizonRepublic/nestjs-jetstream/issues/73)) ([49ccc93](https://github.com/HorizonRepublic/nestjs-jetstream/commit/49ccc93c0954598574e79711daffd85a17bebf42))

## [2.4.1](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.4.0...v2.4.1) (2026-03-20)


### Bug Fixes

* correct Observable&lt;void&gt; type in ordered event handler ([a489408](https://github.com/HorizonRepublic/nestjs-jetstream/commit/a48940807a663e568ce2440d1e59f1df3112f6a7))

## [2.4.0](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.3.6...v2.4.0) (2026-03-20)


### Features

* add Docusaurus documentation site ([#68](https://github.com/HorizonRepublic/nestjs-jetstream/issues/68)) ([c6a5a81](https://github.com/HorizonRepublic/nestjs-jetstream/commit/c6a5a814227b21ec8fce0873223fa1a17607fb7c))
* add ordered consumers for strict sequential event delivery ([#67](https://github.com/HorizonRepublic/nestjs-jetstream/issues/67)) ([d12e943](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d12e9438d2e852ffe6c9cdba14c21f633cf7b0a5))
* add setMessageId for custom deduplication, remove unused reserved headers ([#64](https://github.com/HorizonRepublic/nestjs-jetstream/issues/64)) ([5e4c7a7](https://github.com/HorizonRepublic/nestjs-jetstream/commit/5e4c7a7816f72eb118a6379b4becce1d88a329b7))

## [2.3.6](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.3.5...v2.3.6) (2026-03-20)


### Bug Fixes

* lower Node.js engine requirement to &gt;= 20.0.0 ([#62](https://github.com/HorizonRepublic/nestjs-jetstream/issues/62)) ([1688430](https://github.com/HorizonRepublic/nestjs-jetstream/commit/1688430d56acf6772a031b1f464ac7e4435a0cac))

## [2.3.5](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.3.4...v2.3.5) (2026-03-20)


### Bug Fixes

* catch async hook rejections in EventBus ([#56](https://github.com/HorizonRepublic/nestjs-jetstream/issues/56)) ([d361bd5](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d361bd5bd5b84b19dc975e01ed0f9e62450021ff))
* correct DLQ threshold for unlimited retries, clear jsmPromise on rejection ([#60](https://github.com/HorizonRepublic/nestjs-jetstream/issues/60)) ([d0917ad](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d0917ad2881f9aa44db1ec6298be1f6b848ee3b1))
* guard against empty broadcast patterns, fix README inaccuracies ([#61](https://github.com/HorizonRepublic/nestjs-jetstream/issues/61)) ([51dcc35](https://github.com/HorizonRepublic/nestjs-jetstream/commit/51dcc35b525631ba113d19a9e3d36a96c085e366))
* prevent shutdown race with in-flight connection, deduplicate JSM creation ([#55](https://github.com/HorizonRepublic/nestjs-jetstream/issues/55)) ([83dd12a](https://github.com/HorizonRepublic/nestjs-jetstream/commit/83dd12a0acf9721756626f2c0f55c2d8de9d4c5c))
* reinitialize MessageProvider subjects after destroy, fix backoff logic ([#57](https://github.com/HorizonRepublic/nestjs-jetstream/issues/57)) ([3d8e696](https://github.com/HorizonRepublic/nestjs-jetstream/commit/3d8e6969b022b7d82a3229a9b219fe56cd29e1c3))
* respond with error when no Core RPC handler found ([#51](https://github.com/HorizonRepublic/nestjs-jetstream/issues/51)) ([ae393a2](https://github.com/HorizonRepublic/nestjs-jetstream/commit/ae393a2b6051300a3a005dc40a72060d81c81eb8))
* unsubscribe Observable in unwrapResult to prevent memory leak ([#58](https://github.com/HorizonRepublic/nestjs-jetstream/issues/58)) ([b3367bf](https://github.com/HorizonRepublic/nestjs-jetstream/commit/b3367bf82ba101cc55a9fd85954a37f8b85eca7f))
* update existing consumers on startup, build DLQ threshold from NATS ([#53](https://github.com/HorizonRepublic/nestjs-jetstream/issues/53)) ([5310733](https://github.com/HorizonRepublic/nestjs-jetstream/commit/5310733233ce278ee038d234a685bb0e45fec220))
* use shared unwrapResult in EventRouter for consistent handler unwrapping ([#54](https://github.com/HorizonRepublic/nestjs-jetstream/issues/54)) ([de84398](https://github.com/HorizonRepublic/nestjs-jetstream/commit/de84398d7da748ca2c7acc5736a4644284d40603))

## [2.3.4](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.3.3...v2.3.4) (2026-03-20)


### Bug Fixes

* **ci:** add npm publish to release-please workflow ([#47](https://github.com/HorizonRepublic/nestjs-jetstream/issues/47)) ([d9c85ea](https://github.com/HorizonRepublic/nestjs-jetstream/commit/d9c85ea7b25c93ad4a616c83b2b74c5a0d2f7dce))

## [2.3.3](https://github.com/HorizonRepublic/nestjs-jetstream/compare/v2.3.2...v2.3.3) (2026-03-20)


### Bug Fixes

* remove default hook logging that spams application logs ([#45](https://github.com/HorizonRepublic/nestjs-jetstream/issues/45)) ([77ec386](https://github.com/HorizonRepublic/nestjs-jetstream/commit/77ec38611981056ed03762d15ead0098a16eb902))
