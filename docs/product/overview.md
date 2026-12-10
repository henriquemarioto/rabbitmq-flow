---
title: Product overview
description: What RabbitMQ Flow is, who it is for, its main capabilities and what it deliberately does not do.
audience: everyone
sources:
  - README.md
  - package.json
  - src/features/connections
  - src/features/playground
last_reviewed: 2026-12-10
---

# Product overview

RabbitMQ Flow (package `rabbitmq-flow`, version 1.0.1, MIT) is a **local RabbitMQ management tool with a
playground**. You save connections to your brokers (stored encrypted), open one, and work on its vhost as an
interactive canvas: inspect and change the topology, test routing, browse and republish messages, check the
broker's health and compare environments. A collapsible **Playground** section keeps the simulated producers and
consumers and the ready-made scenarios for learning and demonstrating how RabbitMQ routes messages.

## Problem

RabbitMQ's own Management UI is a set of tables: it shows resources one by one, but not how messages travel from
producers through exchanges and bindings to queues and consumers. Answering everyday questions — "where would this
message go?", "why is this queue growing?", "what is different between staging and production?", "what is in this
DLQ?" — usually means switching between the Management UI, `rabbitmqctl` and throwaway scripts, and repeating the
connection details for each broker. Pointing an admin tool at production also carries the risk of deleting or
purging the wrong queue.

## Solution in one picture

```mermaid
flowchart LR
  Browser["Browser<br/>(home screen + canvas)"] -- "HTTP JSON + polling" --> App["RabbitMQ Flow<br/>(Next.js server)"]
  App -- "Management HTTP API<br/>(topology, stats, policies, health)" --> Broker[("Active connection<br/>RabbitMQ vhost")]
  App -- "AMQP 0-9-1 (amqplib)<br/>(publish, consume, live counts, move)" --> Broker
  App -. "Management API, read-only<br/>(environment diff)" .-> Other[("Another saved<br/>connection")]
  Apps["Your applications"] -- AMQP --> Broker
  App -- "encrypted vault, app state,<br/>state per connection and vhost" --> Disk[("DATA_DIR")]
```

- The **home screen** lists saved connections (plus an optional read-only connection from `.env`), with an
  environment tag (`dev`, `staging`, `prod`), a connection test and per-connection protections. Exactly one
  connection is active at a time; switching connection or vhost needs no restart.
- The **canvas** shows exchanges, queues, bindings, the real applications connected to the vhost and, when used,
  simulated producers and consumers, with live counts and rates.
- **Tools** answer operational questions: routing tester, queue history with a drain estimate, queue diagnosis,
  message browser (search, group by death reason, NDJSON export, edit and republish), declaration code generator,
  health panel, `definitions.json` export, environment diff, browser notifications and a command palette.
- **Playground**: simulated producers and consumers run inside the server, and six scenarios build classic patterns
  with one click.
- **Protections** (managed vs. external resources, protected patterns, read-only mode per connection or global,
  typed confirmation, viewer profile, connection binding of writes, audit log) make it usable against production.

## Audiences

| Audience | Uses it to |
| --- | --- |
| Developers | Inspect and change the topology of local and shared brokers, test routing, read and republish dead letters, generate declaration code, export/import topologies |
| Operators / SREs | Watch a production vhost (health checks, alerts, real applications, rates) with read-only or tightly scoped write access; compare environments; export definitions |
| Learners and teachers | See exchange types, bindings, DLX/DLQ, TTL retries and prefetch in action with the Playground |

## Main capabilities

See [Features](features.md) for the full catalog. In short: connection manager with an encrypted vault, live
topology canvas, resource management (exchanges, queues, bindings, DLX), message publishing, peeking and browsing,
DLQ reprocessing (move and republish), routing tester, queue history and diagnosis, health panel, definitions
export and environment diff, code generator, notifications and command palette, real-application discovery, queue
alerts, search/filter, export/import, event log, EN/PT interface, layered safety controls and, in the Playground
section, simulated producers and consumers and ready-made scenarios.

## Scope and non-goals

- **One active connection at a time.** The process works on one connection and one vhost at a time; switching is
  instant but process-wide, so every tab and user sees the same active connection
  ([ADR-0012](../architecture/decisions/0012-active-connection-context.md)).
- **One replica per `DATA_DIR`.** Simulation, the vault and the state are process-local; the app is not designed to
  scale horizontally.
- **Not a replacement for the Management UI.** Users, permissions, vhost creation, cluster node management,
  federation/shovel and generic policy editing are out of scope; the top bar can link to the Management UI.
- **No key rotation or recovery for the vault.** Changing `CONNECTIONS_ENCRYPTION_KEY` locks the saved connections
  (they are never overwritten) ([ADR-0011](../architecture/decisions/0011-encrypted-connection-vault.md)).
- **No background monitoring.** Queue history and browser notifications only work while a dashboard tab is open;
  the app is not an alerting system.
- **Not a load-testing tool.** Simulated producers are capped at 50 msg/s each and bursts at 1000 messages.
- **No built-in user database or SSO.** Authentication is optional HTTP Basic with two fixed profiles; SSO is
  expected from a reverse proxy ([Security model](../security/security-model.md)).
- **Polling, not push.** The UI refreshes the topology every 1.5 s and the event log every 1 s
  ([ADR-0005](../architecture/decisions/0005-polling-instead-of-push.md)).

## Supported environments

- RabbitMQ 3.12+ or 4.x with the `rabbitmq_management` plugin (self-hosted, Kubernetes, CloudAMQP, Amazon MQ…).
  Health and application data need the `monitoring` tag on the connection's user.
- Node.js 22+ (Docker image `node:22-alpine`), or the Docker image (amd64/arm64) published to GHCR.
- Modern desktop browsers (the E2E suite runs on Chromium).

## Related documents

- [Features](features.md)
- [Requirements](requirements.md)
- [Architecture overview](../architecture/overview.md)
- [Glossary](glossary.md)
