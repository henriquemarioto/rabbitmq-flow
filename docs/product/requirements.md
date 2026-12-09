---
title: Requirements
description: Functional and non-functional requirements with stable IDs, the features that satisfy them and how each is verified.
audience: everyone
sources:
  - src/domain/access/access-policy.ts
  - src/application/access/access-guard.ts
  - src/server/http
  - src/application/connections
  - src/domain/connections
  - e2e/dashboard.spec.ts
  - e2e/connections.spec.ts
  - e2e/tools.spec.ts
last_reviewed: 2026-12-08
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
| FR-01 | The system shall display the exchanges, queues and bindings of the active connection's vhost as a graph that refreshes at least every 2 s. | Must | F-01 | E2E `adds a scenario…`; `topology-view.test.ts` |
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
| FR-22 | Users shall peek at 1–100 messages without consuming them; other counts are rejected. | Should | F-07 | `route-handler.test.ts` (peek treated as a write); `schemas.test.ts` |
| FR-23 | Users shall move up to 10 000 messages from a queue to their original queue (from `x-death`) or a chosen queue; a message shall leave the source only after the broker confirms the publish. | Must | F-10 | `message-mover.test.ts`; `move.test.ts`; E2E `dead letters can be moved back…` |

### Simulation

| ID | Requirement | Priority | Features | Verified by |
| --- | --- | --- | --- | --- |
| FR-30 | Users shall create producers that publish from a template (`{{n}}`, `{{rand}}`, `{{ts}}`, `{{uuid}}`) in bursts or continuously at 0.1–50 msg/s. | Must | F-11 | `producer-service.test.ts`; `simulation.test.ts` |
| FR-31 | Users shall create consumers with prefetch, processing time, auto-ack and a failure rate that rejects or requeues. | Must | F-12 | `consumer-service.test.ts`; `simulation.test.ts` |
| FR-32 | Running producers and consumers shall resume after a process restart, after their connection is activated again, and consumers after an AMQP reconnection. | Must | F-11, F-12 | `producer-service.test.ts`; `consumer-service.test.ts` (`suspendAll`); review of `ApplicationLifecycle` |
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
| FR-53 | Every write request, every denied attempt and every environment diff shall produce an audit entry with the active connection and vhost, without payloads, bodies or query strings. | Must | F-26 | `route-handler.test.ts`; `json-audit-log.test.ts` |
| FR-54 | The system shall expose a public liveness probe and a readiness probe that, with an active connection, returns 503 unless AMQP and the Management API are both available. | Must | F-27 | Docker `HEALTHCHECK`; review |
| FR-55 | Viewers shall not activate, deactivate, test or manage connections, nor use the health panel, definitions export or environment diff. | Must | F-24, F-29, F-36–F-38 | `route-handler.test.ts`; E2E `the viewer cannot activate connections`, `the environment diff compares…` |

### Connections

| ID | Requirement | Priority | Features | Verified by |
| --- | --- | --- | --- | --- |
| FR-60 | Admins shall save, edit and delete connections (AMQP endpoint, Management URL, TLS, environment, protections); passwords and CA certificates shall never be returned by the API. | Must | F-29 | `connection-service.test.ts`; `secrets.test.ts`; E2E `a pasted URL creates a tested connection…` |
| FR-61 | Exactly one connection shall be active per process; users shall switch connection or vhost without a restart, and state shall be kept per connection and vhost. | Must | F-29 | `active-connection-manager.test.ts`; `state-paths.test.ts` |
| FR-62 | A broker write shall be refused (409 `CONNECTION_CHANGED`) when the connection, vhost or session the client names is not the active one. | Must | F-29 | `route-handler.test.ts`; E2E `writes for a connection that is no longer active are refused` |
| FR-63 | A new `prod` connection shall start read-only; global `READ_ONLY` shall make every connection read-only and global protected names shall apply to every connection. | Must | F-30 | `effective-access.test.ts`; `protection.test.ts`; E2E `a production connection opens read-only` |
| FR-64 | Testing a connection shall report AMQP and Management results separately, with a classified failure and a redacted detail, within 5 s each. | Should | F-29 | `connection-failure.test.ts`; `management-probe.test.ts`; `connection-service.test.ts` |
| FR-65 | A saved password shall only be sent to the endpoint and TLS settings it was saved with; changing them shall require the password again. | Must | F-29 | `connection-service.test.ts` |
| FR-66 | With `ALLOW_CONNECTION_MANAGEMENT=false`, only the environment connection shall be usable. | Should | F-29 | `connection-service.test.ts` |
| FR-67 | The last active connection and vhost shall be restored after a restart; on the first boot the environment connection, if configured, shall be activated. | Should | F-29 | `active-connection-manager.test.ts` |

### Tools

| ID | Requirement | Priority | Features | Verified by |
| --- | --- | --- | --- | --- |
| FR-70 | The system shall predict which queues a message would reach for every exchange type, following exchange-to-exchange bindings and alternate exchanges, and explain why nothing matched. | Should | F-31 | `routing.test.ts`; `routing-tester.test.ts`; E2E `the routing tester shows…` |
| FR-71 | The system shall keep a per-queue history (10 s samples, 1 h) while the dashboard is open and estimate when a queue drains. | Could | F-32 | `queue-trend.test.ts`; `queue-history.test.ts`; E2E `the queue inspector shows the diagnosis and the trend` |
| FR-72 | The system shall diagnose the six queue conditions listed in F-33. | Should | F-33 | `diagnosis.test.ts` (domain and UI model) |
| FR-73 | Users shall search, group by death reason and export (NDJSON) up to 100 peeked messages, and republish an edited copy subject to the publish protections. | Should | F-34 | `message-browser.test.ts`; E2E `the message browser reads, groups, exports and republishes…` |
| FR-74 | The system shall generate declaration code in five languages with the exact broker arguments and without policy-applied settings. | Could | F-35 | `codegen.test.ts`; E2E `the declaration code uses the exact queue arguments` |
| FR-75 | Admins shall see read-only health checks of the broker and vhost with the thresholds of F-36. | Should | F-36 | `health.test.ts`; `health-service.test.ts`; E2E `the health panel explains the checks…` |
| FR-76 | Admins shall export the vhost as a RabbitMQ `definitions.json` limited to `VISIBLE_RESOURCES`. | Should | F-37 | `definitions.test.ts`; `definitions-export.test.ts`; E2E `the health panel explains the checks and definitions.json exports the vhost` |
| FR-77 | Admins shall compare the active vhost with another saved connection or vhost using only Management API reads. | Should | F-38 | `diff.test.ts`; `topology-diff-service.test.ts`; E2E `the environment diff compares…` |
| FR-78 | Opt-in browser notifications shall fire only for new queue alerts, with a 5-minute cooldown and at most 3 per refresh. | Could | F-39 | `alert-transitions.test.ts` |
| FR-79 | A keyboard command palette shall find canvas queues and exchanges and run the main actions. | Could | F-40 | `command-palette.test.ts`; E2E `the command palette finds a queue and opens it (Ctrl+K)` |

## Non-functional requirements

| ID | Category | Requirement | Verified by |
| --- | --- | --- | --- |
| NFR-01 | Safety | Default configuration must not be able to delete, purge, consume from or publish to resources it did not create. | `access-policy.test.ts`, `protection.test.ts` |
| NFR-02 | Security | API writes must require the `X-Requested-With: rabbitmq-flow` header; pages must not be frameable (`X-Frame-Options: DENY`, `frame-ancestors 'none'`). | `request-guard.test.ts`; `next.config.ts` |
| NFR-03 | Security | Credential comparison must be constant-time and evaluate user and password independently. | `request-guard.test.ts` |
| NFR-04 | Security | Unexpected server errors must return a generic message; internal details only go to server logs. | `route-handler.test.ts` |
| NFR-05 | Security | Secrets must never be logged or returned: AMQP/HTTP URLs in logs and error details are redacted, connection passwords are write-only, audit entries contain no payloads, bodies or query strings. | `env.test.ts`; `amqp-url.test.ts`; `secrets.test.ts`; `route-handler.test.ts` |
| NFR-06 | Reliability | The AMQP connection must retry until the broker is available and reconnect automatically after loss, resuming consumers. | Review of `AmqpMessageBus`; `consumer-service.test.ts` |
| NFR-07 | Reliability | Persisted files must be written atomically (unique temp file + `fsync` + rename, mode `0600`) and tolerate missing or older-format files. | `encrypted-connection-vault.test.ts`; `app-state-file.test.ts`; `state-migration.test.ts`; review of `JsonStateFile` |
| NFR-08 | Reliability | Invalid configuration must stop the process at startup with a clear message. | `env.test.ts` |
| NFR-09 | Performance | Concurrent dashboard tabs must share Management API reads (TTL cache, default 1 s); writes invalidate it. | `ttl-cache.test.ts` |
| NFR-10 | Performance | The canvas must stay usable on large vhosts through visibility globs and the resource cap (default 300). | `topology-view.test.ts` |
| NFR-11 | Maintainability | Code follows Clean Architecture: `domain` has no I/O or framework imports; `application` depends only on `domain` and ports. | Review; [Conventions](../development/conventions.md) |
| NFR-12 | Maintainability | TypeScript strict mode (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`…), ESLint clean, all tests green on every PR. | CI job `check` |
| NFR-13 | Portability | Runs on Node.js 22+ and as a multi-arch (amd64/arm64) container image running as a non-root user. | `Dockerfile`; `release.yml` |
| NFR-14 | Operability | One replica per `DATA_DIR`; state, vault and key in a persistent volume at `/app/data`; graceful shutdown flushes state and closes AMQP on SIGTERM/SIGINT. | Review of `boot.ts`; `active-connection-manager.test.ts` |
| NFR-15 | Usability | All interface text comes from the i18n dictionaries; `en` and `pt` must have identical keys and placeholders. | `i18n.test.ts` |
| NFR-16 | Compatibility | Works with RabbitMQ 3.12+ and 4.x with the management plugin; CI uses `rabbitmq:4-management`. | CI job `e2e` |
| NFR-17 | Security | Saved connections must be encrypted at rest (AES-256-GCM, random IV per write, authenticated); a vault that cannot be decrypted must never be overwritten. | `vault-cipher.test.ts`; `encrypted-connection-vault.test.ts`; `vault-key.test.ts` |
| NFR-18 | Security | Outbound HTTP calls to the Management API must not follow redirects and must abort responses above 16 MB; connection probes must time out after 5 s. | `http-transport.test.ts`; `management-probe.test.ts` |

## Traceability notes

- Unit tests live next to the code (`src/**/*.test.ts`); E2E tests in `e2e/*.spec.ts`. See
  [Testing](../development/testing.md).
- A requirement marked *review* has no automated test yet; adding one is welcome.

## Related documents

- [Features](features.md)
- [Security model](../security/security-model.md)
- [Testing](../development/testing.md)
