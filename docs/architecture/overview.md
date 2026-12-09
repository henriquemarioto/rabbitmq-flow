---
title: Architecture overview
description: System context, runtime model, layers, dependency rule and source tree of RabbitMQ Flow.
audience: contributors
sources:
  - src
  - src/server/container.ts
  - src/instrumentation.ts
  - src/proxy.ts
last_reviewed: 2026-12-07
---

# Architecture overview

RabbitMQ Flow is **one Next.js 16 (App Router) process** that serves the React UI and a JSON API (Route Handlers)
and also runs the simulation (AMQP connection, producer timers, consumer channels). The code follows **Clean
Architecture**: business rules in `domain`, use cases and ports in `application`, adapters in `infrastructure`,
and a thin delivery layer (`server`, `app`) that wires everything together.

## System context

```mermaid
flowchart LR
  user(["User<br/>(admin or viewer)"])
  proxy["Optional reverse proxy<br/>(TLS, SSO)"]
  subgraph process["RabbitMQ Flow process (Node.js 22)"]
    ui["React UI<br/>(features/playground)"]
    api["Route Handlers<br/>(src/app/api)"]
    core["Application + Domain"]
    infra["Infrastructure adapters"]
  end
  broker[("RabbitMQ vhost")]
  mgmt["Management HTTP API"]
  disk[("DATA_DIR/state.json")]
  logs[["stdout<br/>(logs + audit)"]]
  apps["Other applications"]

  user --> proxy --> ui
  ui -- "fetch /api/* (polling)" --> api --> core --> infra
  infra -- "HTTP (fetch)" --> mgmt --> broker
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
| Container creation | `loadConfig()` validates the environment (invalid → exit 1), then the composition root builds every adapter and service once, stored on `globalThis` | `src/server/container.ts` |
| Lifecycle start | Connects AMQP with retries, then resumes running consumers and producers (skipped in read-only mode) | `src/application/lifecycle.ts` |
| Every request | `proxy.ts` authenticates and checks CSRF, then `route()` resolves the session, enforces viewer/read-only rules, runs the handler, maps errors and audits writes | `src/proxy.ts`, `src/server/http/*` |
| Connection loss | Consumer workers are forgotten (their intent `running` is kept), an error event is logged, the bus reconnects after 2 s and consumers resume | `AmqpMessageBus`, `ApplicationLifecycle` |
| Shutdown | SIGTERM/SIGINT flush `state.json` and close AMQP; `exit` flushes synchronously | `src/server/boot.ts` |

The container is a **per-process singleton** kept on `globalThis` because Next.js may load the module several
times (instrumentation, route bundles, HMR) and the simulation must exist only once. This is also why the app
must run as a **single replica** per vhost ([ADR-0004](decisions/0004-json-file-state.md)).

## Layers and dependency rule

```mermaid
flowchart TB
  app["app/ (Next.js pages + Route Handlers)"] --> server
  server["server/ (composition root, HTTP adapter, auth/CSRF)"] --> application
  server --> infrastructure
  features["features/playground (React UI)"] --> shared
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
  `MessageBus`, repositories, `EventLog`, `AuditLog`, `Scheduler`, `Clock`, `IdGenerator`.
- **`infrastructure`** implements the ports (Management API client, amqplib bus, JSON state, audit, timers, config).
- **`server`** is the only place that knows concrete classes (`container.ts`) and adapts use cases to HTTP
  (`route-handler.ts`, `request-guard.ts`).
- **`app/api`** route files are one-liners: parse input with a zod schema, call one service, return the result.
- **`features/playground`** (client) talks to the server only through HTTP and shares **types** and pure rules
  (`domain/access`, `shared/contracts`, `shared/api/schemas`), never server code.

The reasoning is recorded in [ADR-0001](decisions/0001-clean-architecture.md).

## Source tree

```text
src/
├── domain/              Pure business rules
│   ├── access/            Protection policy (managed × external, read-only, protected globs), sessions/roles
│   ├── broker/            Exchange, Queue, Binding, messages, x-death, move, alerts, client apps, snapshots, view selection
│   ├── simulation/        Producer, Consumer, payload template, routing-key picker, randomness port
│   ├── events/            App events (log entries)
│   ├── layout/            Node ids, positions, grid
│   └── shared/            AppError, glob patterns, math helpers
├── application/         Use cases + ports
│   ├── ports/             Interfaces implemented by infrastructure
│   ├── access/            AccessGuard
│   ├── broker/            ExchangeService, QueueService, BindingService, MessageMover, BrokerReset
│   ├── simulation/        ProducerService, ConsumerService, ConsumerWorker, MessagePublisher
│   ├── topology/          GetTopology, TopologyTransfer
│   ├── scenarios/         Catalog, ScenarioBuilder, ScenarioInstaller, ScenarioService
│   ├── layout/            LayoutService
│   └── lifecycle.ts       Boot and reconnection
├── infrastructure/      Adapters
│   ├── rabbitmq/          ManagementClient, ManagementBrokerAdmin, AmqpMessageBus, CounterRateTracker, TtlCache
│   ├── persistence/       JsonStateFile, StateStore (repositories)
│   ├── audit/             JsonAuditLog
│   ├── events/            InMemoryEventLog
│   ├── system/            NodeScheduler, clock, ids, randomness
│   └── config/            env.ts (zod-validated configuration)
├── server/              container.ts, boot.ts, http/route-handler.ts, http/request-guard.ts
├── shared/              contracts.ts (DTOs), api/schemas.ts (zod input schemas)
├── app/                 layout.tsx, page.tsx, globals.css, api/**/route.ts
├── features/playground/ UI feature (api, model, commands, hooks, components)
├── i18n/                en/pt dictionaries, translation core, React provider
├── ui/                  Reusable components (Button, Badge, Form, Modal, Toast, icons…)
├── test/                Test doubles (fake broker admin, fakes, in-memory repository)
├── instrumentation.ts   Boot hook
└── proxy.ts             Per-request auth + CSRF (Next.js proxy)
```

Outside `src/`: `e2e/` (Playwright), `scripts/` (media capture, docs check), `rabbitmq/` (demo broker config),
`docs/`, Docker and CI files.

## Cross-cutting concerns

| Concern | Approach | Where |
| --- | --- | --- |
| Validation | zod at the edges: env vars, HTTP bodies/queries, import files, persisted state | `infrastructure/config/env.ts`, `shared/api/schemas.ts`, `json-state-file.ts` |
| Errors | `AppError` with a code (`VALIDATION`, `NOT_FOUND`, `PRECONDITION`, `FORBIDDEN`, `UPSTREAM`) mapped to 400/404/409/403/502; anything else → generic 500 | `domain/shared/errors.ts`, `route-handler.ts` |
| Authorization | Profile check in `route()`, resource rules in `AccessGuard` | [Security model](../security/security-model.md) |
| Auditing | Every write request recorded after it completes | `route-handler.ts`, `JsonAuditLog` |
| i18n | `{ key, params }` messages translated at the edge | [Internationalization](../reference/i18n.md) |
| Testability | Injected clock/random/ids/scheduler, ports with in-memory fakes | `src/test` |

## Related documents

- [Backend architecture](backend.md)
- [Frontend architecture](frontend.md)
- [Data flows](data-flows.md)
- [Architecture decisions](decisions/README.md)
- [Technology stack](../technology/stack.md)
