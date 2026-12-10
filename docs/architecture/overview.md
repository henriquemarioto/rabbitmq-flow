---
title: Architecture overview
description: System context, runtime model, layers, dependency rule and source tree of RabbitMQ Flow.
audience: contributors
sources:
  - src
  - src/server/container.ts
  - src/server/session-factory.ts
  - src/application/connections/active-connection-manager.ts
  - src/instrumentation.ts
  - src/proxy.ts
last_reviewed: 2026-12-10
---

# Architecture overview

RabbitMQ Flow is **one Next.js 16 (App Router) process** that serves the React UI and a JSON API (Route Handlers)
and also holds the active broker connection (AMQP connection, Management client, producer timers, consumer
channels). The code follows **Clean Architecture**: business rules in `domain`, use cases and ports in
`application`, adapters in `infrastructure`, and a thin delivery layer (`server`, `app`) that wires everything
together. Everything that depends on the broker lives in a **connection session** rebuilt on every activation
([ADR-0012](decisions/0012-active-connection-context.md)).

## System context

```mermaid
flowchart LR
  user(["User<br/>(admin or viewer)"])
  proxy["Optional reverse proxy<br/>(TLS, SSO)"]
  subgraph process["RabbitMQ Flow process (Node.js 22)"]
    ui["React UI<br/>(features/connections, features/playground)"]
    api["Route Handlers<br/>(src/app/api)"]
    core["Application + Domain"]
    infra["Infrastructure adapters"]
  end
  broker[("Active connection<br/>RabbitMQ vhost")]
  mgmt["Management HTTP API"]
  other["Other saved connections<br/>(test, vhosts, diff)"]
  disk[("DATA_DIR<br/>vault, app state, state files")]
  logs[["stdout<br/>(logs + audit)"]]
  apps["Other applications"]

  user --> proxy --> ui
  ui -- "fetch /api/* (polling)" --> api --> core --> infra
  infra -- "HTTP (fetch or node:https)" --> mgmt --> broker
  infra -. "Management API / AMQP probes" .-> other
  infra -- "AMQP 0-9-1 (amqplib)" --> broker
  infra --> disk
  infra --> logs
  apps -- AMQP --> broker
```

Two channels reach the broker on purpose ([ADR-0002](decisions/0002-management-api-plus-amqp.md)):

- **Management HTTP API** for topology (list/declare/delete), policies (DLX), statistics, client connections,
  peek (get + requeue) and the overview.
- **AMQP** for publishing (with confirms and `mandatory`), consuming (simulated consumers), live queue counts
  (`checkQueue`) and moving messages.

## Runtime model

| Moment | What happens | Code |
| --- | --- | --- |
| Process start | `register()` runs once on the Node.js runtime and calls `bootSimulation()` | `src/instrumentation.ts`, `src/server/boot.ts` |
| Container creation | `loadConfig()` validates the environment (invalid → exit 1); the legacy `state.json` is migrated; the global container (audit, app state, vault, `ConnectionService`, `ActiveConnectionManager`, `TopologyDiffService`) is built once and stored on `globalThis` | `src/server/container.ts` |
| Restore | `active.restore()` reactivates the last active connection and vhost, or the environment connection on the first boot; failures leave the app with no session. Requests wait for it (`Container.ready`) | `ActiveConnectionManager` |
| Activation | Serialized: resolve the target (profile, secret, vhost, effective access; an unknown id or locked vault leaves the current session untouched) → dispose the current session → `SessionFactory.create()` → `session.start()` in the background → save `app-state.json` | `ActiveConnectionManager`, `src/server/session-factory.ts` |
| Session start | Connects AMQP with retries, then resumes running consumers and producers (skipped when read-only) | `src/application/lifecycle.ts` |
| Every request | `proxy.ts` authenticates and checks CSRF; `route()`/`appRoute()` resolve the user session and the active connection session, enforce viewer, admin-only, connection binding and read-only rules, run the handler, map errors and audit writes | `src/proxy.ts`, `src/server/http/*` |
| Connection loss | Consumer workers are forgotten (their intent `running` is kept), an error event is logged, the bus reconnects after 2 s and consumers resume | `AmqpMessageBus`, `ApplicationLifecycle` |
| Session dispose | The lifecycle is stopped (a pending boot resumes nothing), producers and consumers are suspended (intent kept), the state file is flushed and closed (late writes are dropped) and AMQP is closed (the retry loop stops) | `session-factory.ts` |
| Shutdown | SIGTERM/SIGINT dispose the active session and flush the audit log; `exit` flushes the state synchronously | `src/server/boot.ts` |

The container is a **per-process singleton** kept on `globalThis` because Next.js may load the module several
times (instrumentation, route bundles, HMR) and the active connection must exist only once. Only one connection
session exists at a time. This is also why the app must run as a **single replica per `DATA_DIR`**
([ADR-0012](decisions/0012-active-connection-context.md)).

```mermaid
flowchart TB
  subgraph global["Global container (one per process)"]
    config["AppConfig"]
    audit["JsonAuditLog"]
    appstate["AppStateFile"]
    vault["EncryptedConnectionVault"]
    conns["ConnectionService"]
    manager["ActiveConnectionManager"]
    diff["TopologyDiffService"]
  end
  subgraph session["ConnectionSession (rebuilt per activation)"]
    guard["AccessGuard"]
    admin["ManagementBrokerAdmin"]
    bus["AmqpMessageBus"]
    services["Broker, simulation, topology,<br/>routing, history, health, definitions"]
    store["StateStore<br/>state/&lt;id&gt;/&lt;vhostKey&gt;.json"]
  end
  manager -- "current()" --> session
  conns -- "resolve()" --> manager
  conns --> vault
  diff -- "other connection, Management API only" --> conns
```

## Layers and dependency rule

```mermaid
flowchart TB
  app["app/ (Next.js pages + Route Handlers)"] --> server
  server["server/ (composition root, HTTP adapter, auth/CSRF)"] --> application
  server --> infrastructure
  features["features/connections, features/playground (React UI)"] --> shared
  features --> domain
  infrastructure["infrastructure/ (adapters)"] --> application
  application["application/ (use cases + ports)"] --> domain["domain/ (pure rules)"]
  shared["shared/ (DTOs + zod schemas)"] --> domain
  i18n["i18n/"]:::cross
  ui["ui/ (component kit)"]:::cross
  classDef cross fill:#eee,stroke:#999
```

- **`domain`** depends on nothing but `i18n` message helpers: no I/O, no framework, no `Date.now()` or
  `Math.random()` (time, ids and randomness are injected).
- **`application`** depends on `domain` and on its own **ports** (`src/application/ports`): `BrokerAdmin`,
  `MessageBus`, repositories, `EventLog`, `AuditLog`, `Scheduler`, `Clock`, `IdGenerator`, and for connections
  `ConnectionVault`, `ConnectionProbe`, `AppStateRepository`, `SessionFactory`, `ConnectionResolver`,
  `DefinitionsReaderFactory`.
- **`infrastructure`** implements the ports (Management API client and HTTP transports, amqplib bus, probes, vault,
  JSON state, audit, timers, config).
- **`server`** is the only place that knows concrete classes (`container.ts` for global services,
  `session-factory.ts`, `management-admin.ts` and `definitions-reader-factory.ts` for per-connection adapters) and
  adapts use cases to HTTP (`route-handler.ts`, `request-guard.ts`).
- **`app/api`** route files are one-liners: parse input with a zod schema, call one service, return the result.
- **`features/connections`** and **`features/playground`** (client) talk to the server only through HTTP
  (`shared/api/http-client.ts`) and share **types** and pure rules (`domain/access`, `domain/connections`,
  `domain/broker`, `shared/contracts`, `shared/api/schemas`), never server code.

The reasoning is recorded in [ADR-0001](decisions/0001-clean-architecture.md).

## Design principles

- **Single responsibility:** each service or component has one reason to change; for example `ConsumerWorker`
  only handles deliveries, while `ConsumerService` orchestrates the consumer lifecycle.
- **Dependency inversion and open/closed:** use cases depend on ports (`BrokerAdmin`, `MessageBus`, `Scheduler`…),
  so replacing the Management API with another source, or the JSON state with a database, does not touch them. New
  scenarios are data in the catalog (`src/application/scenarios/catalog.ts`).
- **Interface segregation:** small role interfaces next to their users (`InflightTracker`,
  `QueueDeletionListener`; see [Backend](backend.md)).
- **Validation at the edge:** every HTTP input goes through the zod schemas in `src/shared/api/schemas.ts`; domain
  errors (`AppError`) become HTTP status codes (see [Cross-cutting concerns](#cross-cutting-concerns)).
- **Messages as data:** errors and log events carry a translation key plus parameters, translated at the edge into
  the user's language ([Internationalization](../reference/i18n.md)).
- **Testability:** time, randomness and ids are injected, and services are tested with the doubles in `src/test`
  ([Testing](../development/testing.md)).

## Source tree

```text
src/
├── domain/              Pure business rules
│   ├── access/            Protection policy (managed × external, read-only, protected globs), sessions/roles
│   ├── broker/            Exchange, Queue, Binding, messages, x-death, move, alerts, client apps, snapshots, view selection,
│   │                      routing simulation, queue trend, diagnosis, policies, definitions, diff, health checks
│   ├── connections/       Connection profile, AMQP URL parsing/redaction, effective access, failure classification
│   ├── simulation/        Producer, Consumer, payload template, routing-key picker, randomness port
│   ├── events/            App events (log entries)
│   ├── layout/            Node ids, positions, grid
│   └── shared/            AppError, glob patterns, math and string helpers
├── application/         Use cases + ports
│   ├── ports/             Interfaces implemented by infrastructure
│   ├── access/            AccessGuard
│   ├── connections/       ConnectionService, ActiveConnectionManager, ConnectionSession, TopologyDiffService
│   ├── health/            HealthService
│   ├── broker/            ExchangeService, QueueService, BindingService, MessageMover, BrokerReset
│   ├── simulation/        ProducerService, ConsumerService, ConsumerWorker, MessagePublisher
│   ├── topology/          GetTopology, TopologyTransfer, RoutingTester, QueueHistory, DefinitionsExport
│   ├── scenarios/         Catalog, ScenarioBuilder, ScenarioInstaller, ScenarioService
│   ├── layout/            LayoutService
│   └── lifecycle.ts       Boot and reconnection
├── infrastructure/      Adapters
│   ├── rabbitmq/          ManagementClient, HTTP transports, ManagementBrokerAdmin, AmqpMessageBus, probes,
│   │                      CounterRateTracker, TtlCache
│   ├── connections/       Vault cipher and key, EncryptedConnectionVault, AppStateFile
│   ├── persistence/       JsonStateFile, StateStore (repositories), atomic writes, state paths, legacy migration
│   ├── audit/             JsonAuditLog
│   ├── events/            InMemoryEventLog
│   ├── system/            NodeScheduler, clock, ids, randomness
│   └── config/            env.ts (zod-validated configuration)
├── server/              container.ts, session-factory.ts, management-admin.ts, definitions-reader-factory.ts,
│                        boot.ts, http/route-handler.ts, http/request-guard.ts
├── shared/              contracts.ts (DTOs), api/schemas.ts (zod input schemas), api/http-client.ts, api/headers.ts
├── app/                 layout.tsx, page.tsx (home), canvas/page.tsx, globals.css, api/**/route.ts
├── features/connections/ Home screen and connection form (api, model, commands, hooks, components)
├── features/playground/ Canvas and tools (api, model, commands, hooks, components)
├── i18n/                en/pt dictionaries, translation core, React provider
├── ui/                  Reusable components (Button, Badge, Form, Modal, Toast, icons…)
├── test/                Test doubles (fake broker admin, fakes, in-memory repository)
├── instrumentation.ts   Boot hook
└── proxy.ts             Per-request auth + CSRF (Next.js proxy)
```

Outside `src/`: `e2e/` (Playwright), `scripts/` (media capture, docs check, license notices, image check),
`rabbitmq/` (demo broker config), `docs/`, Docker and CI files.

## Cross-cutting concerns

| Concern | Approach | Where |
| --- | --- | --- |
| Validation | zod at the edges: env vars, HTTP bodies/queries, import files, persisted state, vault content | `infrastructure/config/env.ts`, `shared/api/schemas.ts`, `json-state-file.ts`, `encrypted-connection-vault.ts` |
| Errors | `AppError` with a code (`VALIDATION`, `NOT_FOUND`, `PRECONDITION`, `FORBIDDEN`, `UPSTREAM`, `NO_CONNECTION`, `CONNECTION_CHANGED`) mapped to 400/404/409/403/502/409/409; anything else → generic 500 | `domain/shared/errors.ts`, `route-handler.ts` |
| Authorization | Profile and admin-only checks and connection binding in `route()`/`appRoute()`, resource rules in `AccessGuard` | [Security model](../security/security-model.md) |
| Secrets | Passwords only in the vault and the connection session; URLs redacted in logs and error details (`redactCredentials`) | `domain/connections/amqp-url.ts`, `ConnectionService` |
| Auditing | Every write request (and admin reads flagged `audit`, like the environment diff) recorded after it completes, with the active connection and vhost | `route-handler.ts`, `JsonAuditLog` |
| i18n | `{ key, params }` messages translated at the edge | [Internationalization](../reference/i18n.md) |
| Testability | Injected clock/random/ids/scheduler, ports with in-memory fakes | `src/test` |

## Related documents

- [Backend architecture](backend.md)
- [Frontend architecture](frontend.md)
- [Data flows](data-flows.md)
- [Architecture decisions](decisions/README.md)
- [Technology stack](../technology/stack.md)
