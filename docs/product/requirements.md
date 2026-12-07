---
title: Requirements
description: Functional and non-functional requirements with stable IDs, the features that satisfy them and how each is verified.
audience: everyone
sources:
  - src/domain/access/access-policy.ts
  - src/application/access/access-guard.ts
  - src/server/http
  - e2e/dashboard.spec.ts
last_reviewed: 2026-12-07
---

# Requirements

These are the guarantees the project makes. Each requirement has a stable ID, links to the [features](features.md)
that deliver it and names how it is verified (unit test, E2E test, CI job or review). When a change would break a
requirement, the requirement is updated explicitly in the same pull request.

Priority uses **MoSCoW**: *Must*, *Should*, *Could*.

## Functional requirements

### Topology and visualization

| ID | Requirement | Priority | Features | Verified by |
| --- | --- | --- | --- | --- |
| FR-01 | The system shall display the exchanges, queues and bindings of the configured vhost as a graph that refreshes at least every 2 s. | Must | F-01 | E2E `adds a scenario…`; `topology-view.test.ts` |
| FR-02 | The system shall show per-queue ready/unacked/total counts and consumer counts, and per-exchange/queue message rates. | Must | F-01 | `counter-rate-tracker.test.ts` |
| FR-03 | The system shall mark every queue/exchange not created by the app as *external*. | Must | F-01, F-25 | E2E `queues created outside the dashboard are read-only` |
| FR-04 | The system shall show real applications connected to the vhost and which queues they consume. | Should | F-15 | `client.test.ts` |
| FR-05 | The system shall raise the queue alerts `deadLetters`, `nearMaxLength`, `noConsumers` and `backlogGrowing` as specified in F-16. | Should | F-16 | `alerts.test.ts` (domain and UI model) |
| FR-06 | The system shall filter the canvas by name fragments or globs and by scope (all / created here), including direct neighbours of matches. | Should | F-17 | E2E `the search filter narrows the canvas`; `view-filter.test.ts` |
| FR-07 | The system shall cap the number of queues + exchanges on the canvas (`MAX_CANVAS_RESOURCES`) and report how many were hidden. | Should | F-28 | `topology-view.test.ts` |

### Resource management

| ID | Requirement | Priority | Features | Verified by |
| --- | --- | --- | --- | --- |
| FR-10 | Users shall create exchanges (4 types) and queues (classic/quorum) with the arguments listed in F-02. | Must | F-02 | `protection.test.ts`; `schemas.test.ts` |
| FR-11 | Users shall create and delete bindings exchange→queue and exchange→exchange, including headers bindings. | Must | F-03 | E2E scenario flows; review |
| FR-12 | Users shall set and remove a queue's dead-letter exchange; the system shall refuse when the queue already has a foreign policy. | Must | F-09 | `protection.test.ts` |
| FR-13 | Deleting or purging a queue/exchange shall require the exact resource name as confirmation, both in the UI and in the API. | Must | F-04, F-08 | E2E `deleting a queue requires typing its name`; `protection.test.ts` |
| FR-14 | Creating a resource whose name already exists in the broker shall be refused unless unmanaged writes are allowed. | Must | F-02 | `protection.test.ts` |

### Messages

| ID | Requirement | Priority | Features | Verified by |
| --- | --- | --- | --- | --- |
| FR-20 | Users shall publish 1–1000 messages to an exchange or queue with payload, headers, persistence, priority and expiration. | Must | F-06 | `schemas.test.ts` |
| FR-21 | Unroutable published messages shall be reported as *returned* in the event log. | Must | F-06, F-19 | Review of `AmqpMessageBus` / `ApplicationLifecycle` |
| FR-22 | Users shall peek at 1–100 messages without consuming them. | Should | F-07 | `route-handler.test.ts` (peek treated as a write) |
| FR-23 | Users shall move up to 10 000 messages from a queue to their original queue (from `x-death`) or a chosen queue; a message shall leave the source only after the broker confirms the publish. | Must | F-10 | `message-mover.test.ts`; `move.test.ts`; E2E `dead letters can be moved back…` |

### Simulation

| ID | Requirement | Priority | Features | Verified by |
| --- | --- | --- | --- | --- |
| FR-30 | Users shall create producers that publish from a template (`{{n}}`, `{{rand}}`, `{{ts}}`, `{{uuid}}`) in bursts or continuously at 0.1–50 msg/s. | Must | F-11 | `producer-service.test.ts`; `simulation.test.ts` |
| FR-31 | Users shall create consumers with prefetch, processing time, auto-ack and a failure rate that rejects or requeues. | Must | F-12 | `consumer-service.test.ts`; `simulation.test.ts` |
| FR-32 | Running producers and consumers shall resume after a process restart and consumers after an AMQP reconnection. | Must | F-11, F-12 | Review of `ApplicationLifecycle`; `consumer-service.test.ts` |
| FR-33 | The system shall offer the six scenarios of the catalog; loading one shall never delete or modify existing resources and shall suffix all its names with the lowest free instance number. | Must | F-13 | `catalog.test.ts`; `scenario-installer.test.ts`; E2E `scenarios are additive…` |
| FR-34 | *Clear* shall remove only resources created by the app (and not protected) plus their DLX policies, and forget the simulation and layout. | Must | F-14 | `protection.test.ts` |

### Transfer, log and UI

| ID | Requirement | Priority | Features | Verified by |
| --- | --- | --- | --- | --- |
| FR-40 | Users shall export the visible topology as a versioned JSON file and import it into another vhost/broker. | Should | F-18 | `topology-transfer.test.ts`; `snapshot.test.ts`; E2E `a topology exported…` |
| FR-41 | Import shall be all-or-nothing with respect to conflicts: if any conflict exists nothing is created and the conflicts are reported. | Must | F-18 | `topology-transfer.test.ts`; `snapshot.test.ts` |
| FR-42 | The system shall keep a shared event log of the last 500 events and let clients read it incrementally. | Must | F-19 | Review of `InMemoryEventLog` |
| FR-43 | The interface, API errors and log events shall be available in English and Brazilian Portuguese, switchable at runtime. | Must | F-22 | `i18n.test.ts`; E2E `the interface switches…` |
| FR-44 | Canvas positions shall persist across reloads and restarts. | Should | F-21 | Review of `LayoutService` / `JsonStateFile` |

### Access and audit

| ID | Requirement | Priority | Features | Verified by |
| --- | --- | --- | --- | --- |
| FR-50 | When credentials are configured, every route except `/api/health` and `/api/ready` shall require HTTP Basic authentication. | Must | F-24 | `request-guard.test.ts` |
| FR-51 | The viewer profile shall be able to read everything and change nothing (including peeking, layout and clearing the log). | Must | F-24 | `route-handler.test.ts`; E2E `the viewer profile can look…` |
| FR-52 | External resources shall be read-only unless `ALLOW_UNMANAGED_WRITES=true`; names matching `PROTECTED_RESOURCES` shall never be changed; `READ_ONLY=true` shall block every broker change. | Must | F-25 | `access-policy.test.ts`; `protection.test.ts` |
| FR-53 | Every write request and every denied attempt shall produce an audit entry without payloads or query strings. | Must | F-26 | `route-handler.test.ts`; `json-audit-log.test.ts` |
| FR-54 | The system shall expose a public liveness probe and a readiness probe that returns 503 unless AMQP and the Management API are both available. | Must | F-27 | Docker `HEALTHCHECK`; review |

## Non-functional requirements

| ID | Category | Requirement | Verified by |
| --- | --- | --- | --- |
| NFR-01 | Safety | Default configuration must not be able to delete, purge, consume from or publish to resources it did not create. | `access-policy.test.ts`, `protection.test.ts` |
| NFR-02 | Security | API writes must require the `X-Requested-With: rabbitmq-flow` header; pages must not be frameable (`X-Frame-Options: DENY`, `frame-ancestors 'none'`). | `request-guard.test.ts`; `next.config.ts` |
| NFR-03 | Security | Credential comparison must be constant-time and evaluate user and password independently. | `request-guard.test.ts` |
| NFR-04 | Security | Unexpected server errors must return a generic message; internal details only go to server logs. | `route-handler.test.ts` |
| NFR-05 | Security | Secrets must never be logged: the AMQP URL is printed with the password redacted; audit entries contain no payloads. | `env.test.ts`; review |
| NFR-06 | Reliability | The AMQP connection must retry until the broker is available and reconnect automatically after loss, resuming consumers. | Review of `AmqpMessageBus`; `consumer-service.test.ts` |
| NFR-07 | Reliability | Persisted state must be written atomically (temp file + rename, mode `0600`) and tolerate missing or older-format files. | Review of `JsonStateFile` |
| NFR-08 | Reliability | Invalid configuration must stop the process at startup with a clear message. | `env.test.ts` |
| NFR-09 | Performance | Concurrent dashboard tabs must share Management API reads (TTL cache, default 1 s); writes invalidate it. | `ttl-cache.test.ts` |
| NFR-10 | Performance | The canvas must stay usable on large vhosts through visibility globs and the resource cap (default 300). | `topology-view.test.ts` |
| NFR-11 | Maintainability | Code follows Clean Architecture: `domain` has no I/O or framework imports; `application` depends only on `domain` and ports. | Review; [Conventions](../development/conventions.md) |
| NFR-12 | Maintainability | TypeScript strict mode (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`…), ESLint clean, all tests green on every PR. | CI job `check` |
| NFR-13 | Portability | Runs on Node.js 22+ and as a multi-arch (amd64/arm64) container image running as a non-root user. | `Dockerfile`; `release.yml` |
| NFR-14 | Operability | One replica per vhost; state in a persistent volume at `/app/data`; graceful shutdown flushes state and closes AMQP on SIGTERM/SIGINT. | Review of `boot.ts` |
| NFR-15 | Usability | All interface text comes from the i18n dictionaries; `en` and `pt` must have identical keys and placeholders. | `i18n.test.ts` |
| NFR-16 | Compatibility | Works with RabbitMQ 3.12+ and 4.x with the management plugin; CI uses `rabbitmq:4-management`. | CI job `e2e` |

## Traceability notes

- Unit tests live next to the code (`src/**/*.test.ts`); E2E tests in `e2e/dashboard.spec.ts`. See
  [Testing](../development/testing.md).
- A requirement marked *review* has no automated test yet; adding one is welcome.

## Related documents

- [Features](features.md)
- [Security model](../security/security-model.md)
- [Testing](../development/testing.md)
