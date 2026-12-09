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
  - src/server/session-factory.ts
  - src/server/container.ts
last_reviewed: 2026-12-08
---

# Backend architecture

The backend is everything that runs on the server: pure rules (`domain`), use cases (`application`), adapters
(`infrastructure`) and the HTTP delivery layer (`server`, `app/api`). This document lists every module, what it is
responsible for and what it depends on, so you know where a change belongs.

## Domain (`src/domain`)

Pure functions and types. No I/O, no framework imports, no global time or randomness.

| Module | Responsibility |
| --- | --- |
| `access/access-policy.ts` | `modifyDenial`, `deleteDenial`, `readOnlyDenial` (message depends on `readOnlySource`), `isProtectedName`, `isConfirmed`: return a translatable reason or `null`. Shared by server (enforces) and client (disables buttons). |
| `access/session.ts` | Roles `admin`/`viewer`, `Session`, `ANONYMOUS`. |
| `broker/exchange.ts`, `queue.ts`, `binding.ts` | Specs (input) and views (with rates/counts), exchange/queue types, overflow policies, `normalizeQueueSpec`, DLQ naming (`<q>.dlx`, `<q>.dlq`), `DLX_POLICY_PREFIX = 'demo-dlx.'`. |
| `broker/message.ts` | `OutgoingMessage`, `PeekedMessage`, `DeathRecord`, `readDeaths()` (parses `x-death`). |
| `broker/move.ts` | `MoveTarget`, `MoveResult`, `moveDestination()`, `MOVE_LIMIT`, `MOVED_FROM_HEADER`. |
| `broker/alerts.ts` | `queueAlerts()` and thresholds (80 % of max-length, backlog 1000). |
| `broker/client.ts` | `buildClientApps()`: groups real connections/channels/consumers into applications. |
| `broker/topology-view.ts` | `selectView()`: applies visibility globs, search (with neighbours), scope and the canvas cap. |
| `broker/snapshot.ts` | Export format, `toQueueSpec()` (rebuild a spec from arguments), `findImportConflicts()`. |
| `broker/overview.ts` | `BrokerOverview` shape. |
| `broker/routing.ts` | `simulateRouting()`: default/direct/fanout/topic (DP matcher)/headers rules, exchange-to-exchange chains with cycle protection, alternate exchanges, failure reason and near misses (Levenshtein via `shared/strings.ts`). |
| `broker/queue-trend.ts` | `QueueSample`, `estimateDrain()` (least-squares slope over 5 min, ≥ 3 samples spanning 30 s). |
| `broker/diagnosis.ts` | `diagnoseQueue()`: the six queue diagnosis kinds. |
| `broker/policy.ts` | `Policy` shape. |
| `broker/definitions.ts` | `toDefinitions()` (RabbitMQ `definitions.json` with exclusions), `bindingKey`, `stableStringify`. |
| `broker/diff.ts` | `diffDefinitions()`: missing/extra/different per section, 200 names per list. |
| `broker/health.ts` | `BrokerDiagnostics`, `evaluateHealth()` with thresholds (`HEALTH_THRESHOLDS`). |
| `connections/connection.ts` | `ConnectionProfile`, `ConnectionSecret`, `ConnectionSettings`, environments and colors, `ENV_CONNECTION_ID`, `CONNECTION_ID_PATTERN`, `defaultSettings()` (prod → read-only), `ActiveConnectionInfo` (with `epoch`). |
| `connections/amqp-url.ts` | `parseAmqpUrl`, `buildAmqpUrl`, `defaultManagementUrl`, `redactCredentials` (hides passwords in URLs inside any text). |
| `connections/effective-access.ts` | `effectiveAccess(global, settings)`: global `READ_ONLY` wins, protected patterns are a union, `readOnlySource`. |
| `connections/connection-failure.ts` | Failure categories, `classifyAmqpError`, `classifyManagementStatus`, `CheckResult`/`ConnectionTestResult`. |
| `simulation/producer.ts` | `Producer`, `createProducer`, `applyProducerPatch`, `nextMessage()`, rate clamp 0.1–50. |
| `simulation/consumer.ts` | `Consumer`, `createConsumer`, `applyConsumerPatch` (+ `needsRestart`), `decideOutcome()`, stats. |
| `simulation/payload-template.ts`, `routing-key.ts`, `randomness.ts` | Template variables, `a|b|c` picker, injectable `Randomness`. |
| `events/app-event.ts` | `AppEvent` types and payload preview length (300). |
| `layout/*` | Node ids `<kind>:<key>`, `Position`, grid columns and row height. |
| `shared/errors.ts` | `AppError` (global symbol brand so `isAppError` works across bundle copies), codes including `NO_CONNECTION` and `CONNECTION_CHANGED`, `isConnectionClosed`. |
| `shared/patterns.ts` | Glob → RegExp, `parsePatternList`, `searchMatcher`. |

## Application (`src/application`)

Use cases orchestrate domain rules and ports. Each service receives its dependencies through the constructor.

### Ports (`application/ports`)

| Port | Purpose | Implemented by |
| --- | --- | --- |
| `BrokerAdmin` | Topology, policies (`listPolicies`), stats, peek, client activity, overview, `diagnostics()` (nodes, connections, churn; `null` parts when not permitted) | `ManagementBrokerAdmin` |
| `MessageBus` | Connect, publish, consume, live counts, move messages, close | `AmqpMessageBus` |
| `ProducerRepository`, `ConsumerRepository`, `LayoutRepository`, `ManagedResourceRegistry` | State | `StateStore` repositories |
| `EventLog` | Shared event ring buffer | `InMemoryEventLog` |
| `AuditLog` | Audit entries | `JsonAuditLog` |
| `Scheduler`, `Clock`, `IdGenerator`, `Randomness` | Time, ids, randomness | `NodeScheduler`, `systemClock`, `shortIdGenerator`, `mathRandomness` |
| `ConnectionVault` | Saved connections with secrets; `status()` ok/empty/locked | `EncryptedConnectionVault` |
| `ConnectionProbe` | Test AMQP and Management, list vhosts (never activates) | `testAmqpConnection` + `ManagementProbe` (`createConnectionProbe`) |
| `AppStateRepository` | Active connection, last use and last vhost | `AppStateFile` |
| `SessionFactory` | Builds a `ConnectionSession` for a `ResolvedConnection` | `createSessionFactory` (`server/session-factory.ts`) |
| `ConnectionResolver` | Id (+ vhost) → profile, secret, vhost, effective access | `ConnectionService` |
| `DefinitionsReaderFactory` | Reads `definitions.json` of another connection (Management API only, no cache) | `createDefinitionsReaderFactory` |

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
| `ApplicationLifecycle` | Connects the bus once, wires connection-lost/reconnected/returned callbacks to events and resumes the simulation; `stop()` prevents a pending boot from resuming anything after the session is disposed. | bus, guard, events, producers, consumers |
| `RoutingTester` | Runs `simulateRouting` over the whole vhost and hides names outside `VISIBLE_RESOURCES` (`hidden` count). | admin, visible globs |
| `QueueHistory` | In-memory samples per queue (10 s interval, 1 h, ≤ 1000 queues, LRU eviction), fed by `GetTopology`; `view()` adds the drain estimate. | clock |
| `HealthService` | `report()`: diagnostics + visible resources → `evaluateHealth`. | admin, visible globs, clock |
| `DefinitionsExport` | `read()`: visible resources → `toDefinitions`. Also a `DefinitionsReader` for the diff. | admin, vhost, visible globs |

### Connections (`application/connections`)

| Module | Responsibility | Depends on |
| --- | --- | --- |
| `ConnectionService` | Home-screen page, list (env first, then by last use), create/update/delete (typed name), test and list vhosts (5 s, redacted details, saved password only for the saved endpoint and TLS), activate/deactivate, `resolve()` for the manager. Honors `ALLOW_CONNECTION_MANAGEMENT`. | vault, env connection, global access, app state, probe, ids, clock, active manager, `deleteState` |
| `ActiveConnectionManager` | Holds the one `ConnectionSession`; serialized `activate`, `deactivate`, `restore`, `reloadIfActive`, `dispose`, `flush`. | session factory, resolver, app state, clock |
| `ConnectionSession` | Interface of everything per activation: `id`, `connection` (`ActiveConnectionInfo`), `vhost`, guard, admin, bus, events, broker/simulation services, topology, transfer, routing, health, definitions, history, scenarios, lifecycle, `start`/`dispose`/`flush`. | — |
| `TopologyDiffService` | `compare(active, { with, vhost })`: refuses the same connection and vhost, reads both sides' definitions in parallel and diffs them. | resolver, definitions reader factory |

## Infrastructure (`src/infrastructure`)

| Adapter | Notes |
| --- | --- |
| `config/env.ts` | zod schema for every variable; builds the optional environment connection (`envConnection`), global access, AMQP/Management defaults, auth profiles, the vault key and warnings; throws `ConfigError` (never echoing the key). See [Configuration](../reference/configuration.md). |
| `rabbitmq/http-transport.ts` | `HttpTransport` over `fetch` (default) or `node:http`/`node:https` (own CA, skip verification). Redirects are never followed; responses above 16 MB are aborted; total timeout. |
| `rabbitmq/management-client.ts` | Requests through an `HttpTransport` with Basic auth and timeout; maps 404 → `NOT_FOUND`, 401 → `UPSTREAM`, 403 → `FORBIDDEN`, 3xx/5xx → `UPSTREAM`, other 4xx → `VALIDATION`. |
| `rabbitmq/management-probe.ts` | Connection test for the Management API (`/whoami`, `/overview`, vhost access check) and vhost listing, with classified failures and redacted details. |
| `rabbitmq/amqp-connection-probe.ts` | Opens and closes an AMQP connection (`rabbitmq-flow (connection test)`) with a total deadline; `createConnectionProbe` joins both probes. |
| `connections/vault-cipher.ts`, `vault-key.ts` | AES-256-GCM envelope; key from the environment or generated once in `DATA_DIR/connections.key` (atomic, never overwritten, permission warning). |
| `connections/encrypted-connection-vault.ts` | `ConnectionVault` over `connections.vault.json`: lazy load, tolerant schema, atomic writes, locked state that never overwrites. |
| `connections/app-state-file.ts` | `AppStateRepository` over `app-state.json` (tolerant, atomic). |
| `persistence/atomic-write.ts`, `state-paths.ts`, `state-migration.ts` | `writeFileAtomic` (unique temp + `fsync` + rename, `0600`), `connectionStateFile` (rejects invalid ids), one-time move of the legacy `state.json`. |
| `rabbitmq/management-broker-admin.ts` | `BrokerAdmin` over the Management API. Listings go through a `TtlCache`; every write clears it. DLX via policy `demo-dlx.<queue>`. Rates via `CounterRateTracker`. Binding and exchange arguments keep their types; plugin exchange types are kept in `brokerType`. `diagnostics()` is not cached and maps 401/403 on nodes/connections to `null`. |
| `rabbitmq/management-types.ts` | Raw Management API response types. |
| `rabbitmq/amqp-message-bus.ts` | One connection (named `RABBITMQ_CONNECTION_NAME`, optional TLS socket options) with retry (2 s) and reconnect until `close()`, which aborts the retry loop and a pending reconnect; logs only the redacted URL; a shared confirm channel for publishing (`mandatory`, `x-demo-producer` header), a shared channel for `checkQueue`, one channel per consumer, a dedicated confirm channel per move operation. |
| `rabbitmq/counter-rate-tracker.ts` | Rate = Δcounter / Δt over a 10 s window using `performance.now()`; resets when a counter goes down. |
| `rabbitmq/ttl-cache.ts` | Shares in-flight and recent reads; failures are not cached; TTL 0 disables. |
| `persistence/json-state-file.ts` | Loads the state file of one connection and vhost with a tolerant schema; debounced (300 ms) atomic writes; synchronous `flush()`; `close()` flushes and ignores later saves. |
| `persistence/state-store.ts` | In-memory state as the runtime source of truth, exposed as repositories. |
| `audit/json-audit-log.ts` | One JSON line per entry to stdout and, optionally, appended (in order) to `AUDIT_LOG_FILE`. |
| `events/in-memory-event-log.ts` | Ring buffer of 500 events with monotonically increasing ids. |
| `system/*` | `NodeScheduler` (setInterval/setTimeout), system clock, short ids, `Math.random`/`crypto.randomUUID`. |

## Server and HTTP delivery (`src/server`, `src/app/api`, `src/proxy.ts`)

- **`container.ts`** builds the global services once per process: config, audit, `AppStateFile`, the vault (key
  from `resolveVaultKey`), `ConnectionService`, `ActiveConnectionManager` (its `ready` promise is the boot restore)
  and `TopologyDiffService`. It migrates the legacy `state.json` first.
- **`session-factory.ts`** builds a `ConnectionSession` for a resolved connection: scheduler, event log,
  `StateStore` on the connection/vhost state file, Management adapter (`management-admin.ts`, with the `node:https`
  transport for custom TLS), `AmqpMessageBus` (URL built from the profile and secret), guard with the effective
  access, every service, and a random `epoch`. `definitions-reader-factory.ts` builds Management-only readers for
  the diff.
- **`boot.ts`** creates the container (exit 1 on `ConfigError`), logs the startup summary (environment connection
  with redacted URL, warnings, protections, auth, vault key source, management lock, audit target) and registers
  shutdown handlers.
- **`proxy.ts`** (Next.js proxy, runs before every non-static request): `checkRequest()` authenticates (Basic,
  constant-time), enforces the CSRF header on non-safe `/api/*` methods, strips client-sent session headers and
  forwards the session in `x-flow-user` / `x-flow-role`.
- **`route-handler.ts`** has two wrappers sharing one core, both with options
  `{ writes?, allowInReadOnly?, adminOnly?, audit? }`:
  1. resolve the container and the user session (missing headers fail safe: viewer when auth is configured), wait
     for `app.ready`, take the active connection session and trigger its `lifecycle.start()` (idempotent);
  2. deny viewers on writes (non-safe method or `writes: true`) and on `adminOnly` routes; require
     `X-Requested-With` on `adminOnly`/`audit` reads;
  3. **`route()`** (broker routes): no session → `409 NO_CONNECTION`; writes must carry the matching
     `X-Connection-Id`/`X-Connection-Vhost`/`X-Connection-Session` (else `409 CONNECTION_CHANGED`) and pass
     `guard.assertWritable()` unless `allowInReadOnly`. The handler gets `ctx.conn` (the session) and `ctx.app`.
  4. **`appRoute()`** (connections, health, ready, events): `ctx.conn` may be `null`; connection read-only does not
     apply;
  5. run the handler; a returned `Response` is passed through, anything else is JSON (`{ ok: true }` by default);
  6. map errors (`ZodError` → 400 with translated details, `AppError` → mapped status plus `code` for
     `NO_CONNECTION`/`CONNECTION_CHANGED`, other → 500 generic, logged with credentials redacted);
  7. for writes and `audit` routes, record an audit entry with the decoded path (no query string) and the active
     connection id and vhost.
- **Route files** are thin controllers. The full list is in the [HTTP API reference](../reference/api.md).

## Adding a backend capability

1. Put pure rules in `domain` (with unit tests).
2. Add or extend a service in `application`; if it needs a new external capability, add it to a port first.
3. Implement the port in `infrastructure` and wire it: per-connection services in `server/session-factory.ts`
   (and the `ConnectionSession` interface), process-wide services in `server/container.ts`.
4. Add a zod schema in `shared/api/schemas.ts`, a DTO in `shared/contracts.ts` if needed, and a route under
   `src/app/api` using `route()` (broker, `ctx.conn`) or `appRoute()` (no broker). Mark non-obvious writes with
   `writes: true`, and reads of sensitive data with `adminOnly` (and `audit` when they use other credentials).
   Listings must respect `VISIBLE_RESOURCES` (see `visible-resources.ts`).
5. Route every broker change through `AccessGuard` and add tests like `protection.test.ts`.
6. Add i18n keys for new messages, update the docs listed in [Workflow](../development/workflow.md).

## Related documents

- [Architecture overview](overview.md)
- [Data flows](data-flows.md)
- [HTTP API](../reference/api.md)
- [Security model](../security/security-model.md)
