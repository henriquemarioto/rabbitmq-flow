---
title: Backend architecture
description: The domain, application, infrastructure and server layers in detail, with each module's responsibility and collaborators.
audience: contributors
sources:
  - src/domain
  - src/application
  - src/infrastructure
  - src/server
  - src/app/api
last_reviewed: 2026-12-07
---

# Backend architecture

The backend is everything that runs on the server: pure rules (`domain`), use cases (`application`), adapters
(`infrastructure`) and the HTTP delivery layer (`server`, `app/api`). This document lists every module, what it is
responsible for and what it depends on, so you know where a change belongs.

## Domain (`src/domain`)

Pure functions and types. No I/O, no framework imports, no global time or randomness.

| Module | Responsibility |
| --- | --- |
| `access/access-policy.ts` | `modifyDenial`, `deleteDenial`, `readOnlyDenial`, `isProtectedName`, `isConfirmed`: return a translatable reason or `null`. Shared by server (enforces) and client (disables buttons). |
| `access/session.ts` | Roles `admin`/`viewer`, `Session`, `ANONYMOUS`. |
| `broker/exchange.ts`, `queue.ts`, `binding.ts` | Specs (input) and views (with rates/counts), exchange/queue types, overflow policies, `normalizeQueueSpec`, DLQ naming (`<q>.dlx`, `<q>.dlq`), `DLX_POLICY_PREFIX = 'demo-dlx.'`. |
| `broker/message.ts` | `OutgoingMessage`, `PeekedMessage`, `DeathRecord`, `readDeaths()` (parses `x-death`). |
| `broker/move.ts` | `MoveTarget`, `MoveResult`, `moveDestination()`, `MOVE_LIMIT`, `MOVED_FROM_HEADER`. |
| `broker/alerts.ts` | `queueAlerts()` and thresholds (80 % of max-length, backlog 1000). |
| `broker/client.ts` | `buildClientApps()`: groups real connections/channels/consumers into applications. |
| `broker/topology-view.ts` | `selectView()`: applies visibility globs, search (with neighbours), scope and the canvas cap. |
| `broker/snapshot.ts` | Export format, `toQueueSpec()` (rebuild a spec from arguments), `findImportConflicts()`. |
| `broker/overview.ts` | `BrokerOverview` shape. |
| `simulation/producer.ts` | `Producer`, `createProducer`, `applyProducerPatch`, `nextMessage()`, rate clamp 0.1–50. |
| `simulation/consumer.ts` | `Consumer`, `createConsumer`, `applyConsumerPatch` (+ `needsRestart`), `decideOutcome()`, stats. |
| `simulation/payload-template.ts`, `routing-key.ts`, `randomness.ts` | Template variables, `a|b|c` picker, injectable `Randomness`. |
| `events/app-event.ts` | `AppEvent` types and payload preview length (300). |
| `layout/*` | Node ids `<kind>:<key>`, `Position`, grid columns and row height. |
| `shared/errors.ts` | `AppError` (global symbol brand so `isAppError` works across bundle copies). |
| `shared/patterns.ts` | Glob → RegExp, `parsePatternList`, `searchMatcher`. |

## Application (`src/application`)

Use cases orchestrate domain rules and ports. Each service receives its dependencies through the constructor.

### Ports (`application/ports`)

| Port | Purpose | Implemented by |
| --- | --- | --- |
| `BrokerAdmin` | Topology, policies, stats, peek, client activity, overview | `ManagementBrokerAdmin` |
| `MessageBus` | Connect, publish, consume, live counts, move messages, close | `AmqpMessageBus` |
| `ProducerRepository`, `ConsumerRepository`, `LayoutRepository`, `ManagedResourceRegistry` | State | `StateStore` repositories |
| `EventLog` | Shared event ring buffer | `InMemoryEventLog` |
| `AuditLog` | Audit entries | `JsonAuditLog` |
| `Scheduler`, `Clock`, `IdGenerator`, `Randomness` | Time, ids, randomness | `NodeScheduler`, `systemClock`, `shortIdGenerator`, `mathRandomness` |

Small role interfaces live next to their users: `InflightTracker` (consumer in-flight counts per queue),
`QueueDeletionListener` (producers detach when their queue is deleted).

### Services

| Service | Responsibility | Depends on |
| --- | --- | --- |
| `AccessGuard` | Enforces `domain/access` rules; `beforeCreate` reserves new names and registers them as managed on commit; `assertCanDestroy` checks typed confirmation; `assertCanTarget` for DLX/AE targets; `prune` forgets managed names that disappeared. | settings, registry, `BrokerAdmin.exists`, clock |
| `ExchangeService` | Create/delete exchanges. | admin, guard, events |
| `QueueService` | Create (with DLX or auto-DLQ), delete, purge, peek (1–100), set/remove DLX (refusing foreign policies), DLQ shortcut. | admin, guard, exchanges, bindings, events, deletion listeners |
| `BindingService` | Create/delete bindings; both ends must be modifiable. | admin, guard, events |
| `MessageMover` | Validates source/target and permissions, then delegates to `MessageBus.moveMessages` with a per-message destination function. | bus, admin, guard, events |
| `BrokerReset` | Deletes managed (non-protected) queues/exchanges and their DLX policies. | admin, guard |
| `MessagePublisher` | Checks publish permission, publishes, logs events. | bus, guard, events |
| `ProducerService` | CRUD, burst (≤ 1000), continuous tickers, resume, detach on queue deletion. | repository, publisher, guard, scheduler, events, ids, clock, random |
| `ConsumerService` | CRUD, start/stop/detach, resume, in-flight tracking, restart on channel-affecting changes. | repository, bus, guard, scheduler, events, ids, random |
| `ConsumerWorker` | Handles deliveries of one running consumer: waits `processingMs`, decides ack/reject/requeue, updates stats, logs. | — (created by `ConsumerService`) |
| `GetTopology` | Builds the full `Topology` DTO: Management listings + live AMQP counts for managed queues + in-flight counts + simulation + client apps + layout + settings; prunes stale managed names. | admin, guard, bus, producers, consumers, layout, view settings |
| `TopologyTransfer` | Export (snapshot of the visible topology) and import (conflict check first, then create in dependency order). | topology, admin, guard, exchanges, queues, bindings, producers, consumers, layout |
| `ScenarioService` / `ScenarioInstaller` / `ScenarioBuilder` | List, load (additive, numbered instances, placed below the canvas) and reset. See [Scenarios](../product/scenarios.md). | broker/simulation services, layout, reset |
| `LayoutService` | Read/merge/clear positions. | layout repository |
| `ApplicationLifecycle` | Connects the bus once, wires connection-lost/reconnected/returned callbacks to events and resumes the simulation. | bus, guard, events, producers, consumers |

## Infrastructure (`src/infrastructure`)

| Adapter | Notes |
| --- | --- |
| `config/env.ts` | zod schema for every variable; derives AMQP URL (vhost explicit, heartbeat added), Management URL/credentials, auth profiles; throws `ConfigError`. See [Configuration](../reference/configuration.md). |
| `rabbitmq/management-client.ts` | `fetch` with Basic auth, timeout, `no-store`; maps 404 → `NOT_FOUND`, 401 → `UPSTREAM`, 403 → `FORBIDDEN`, 5xx → `UPSTREAM`, other 4xx → `VALIDATION`. |
| `rabbitmq/management-broker-admin.ts` | `BrokerAdmin` over the Management API. Listings go through a `TtlCache`; every write clears it. DLX via policy `demo-dlx.<queue>`. Rates via `CounterRateTracker`. |
| `rabbitmq/management-types.ts` | Raw Management API response types. |
| `rabbitmq/amqp-message-bus.ts` | One connection (named `RABBITMQ_CONNECTION_NAME`) with infinite retry (2 s) and reconnect; a shared confirm channel for publishing (`mandatory`, `x-demo-producer` header), a shared channel for `checkQueue`, one channel per consumer, a dedicated confirm channel per move operation. |
| `rabbitmq/counter-rate-tracker.ts` | Rate = Δcounter / Δt over a 10 s window using `performance.now()`; resets when a counter goes down. |
| `rabbitmq/ttl-cache.ts` | Shares in-flight and recent reads; failures are not cached; TTL 0 disables. |
| `persistence/json-state-file.ts` | Loads `DATA_DIR/state.json` with a tolerant schema; debounced (300 ms) atomic writes (temp + rename, `0600`); synchronous `flush()`. |
| `persistence/state-store.ts` | In-memory state as the runtime source of truth, exposed as repositories. |
| `audit/json-audit-log.ts` | One JSON line per entry to stdout and, optionally, appended (in order) to `AUDIT_LOG_FILE`. |
| `events/in-memory-event-log.ts` | Ring buffer of 500 events with monotonically increasing ids. |
| `system/*` | `NodeScheduler` (setInterval/setTimeout), system clock, short ids, `Math.random`/`crypto.randomUUID`. |

## Server and HTTP delivery (`src/server`, `src/app/api`, `src/proxy.ts`)

- **`proxy.ts`** (Next.js proxy, runs before every non-static request): `checkRequest()` authenticates (Basic,
  constant-time), enforces the CSRF header on non-safe `/api/*` methods, strips client-sent session headers and
  forwards the session in `x-flow-user` / `x-flow-role`.
- **`route-handler.ts`** wraps every handler with `route(handler, { writes?, allowInReadOnly? })`:
  1. resolve the container and session (missing headers fail safe: viewer when auth is configured);
  2. trigger `lifecycle.start()` (idempotent);
  3. for writes (non-safe method or `writes: true`): deny viewers, enforce `READ_ONLY` unless `allowInReadOnly`;
  4. run the handler; a returned `Response` is passed through, anything else is JSON (`{ ok: true }` by default);
  5. map errors (`ZodError` → 400 with translated details, `AppError` → mapped status, other → 500 generic);
  6. for writes, record an audit entry with the decoded path (no query string).
- **Route files** are thin controllers. The full list is in the [HTTP API reference](../reference/api.md).

## Adding a backend capability

1. Put pure rules in `domain` (with unit tests).
2. Add or extend a service in `application`; if it needs a new external capability, add it to a port first.
3. Implement the port in `infrastructure` and wire it in `server/container.ts`.
4. Add a zod schema in `shared/api/schemas.ts`, a DTO in `shared/contracts.ts` if needed, and a route under
   `src/app/api` using `route()`. Mark non-obvious writes with `writes: true`.
5. Route every broker change through `AccessGuard` and add tests like `protection.test.ts`.
6. Add i18n keys for new messages, update the docs listed in [Workflow](../development/workflow.md).

## Related documents

- [Architecture overview](overview.md)
- [Data flows](data-flows.md)
- [HTTP API](../reference/api.md)
- [Security model](../security/security-model.md)
