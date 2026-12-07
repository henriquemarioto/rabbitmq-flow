---
title: Product overview
description: What RabbitMQ Flow is, who it is for, its main capabilities and what it deliberately does not do.
audience: everyone
sources:
  - README.md
  - package.json
last_reviewed: 2026-12-07
---

# Product overview

RabbitMQ Flow (package `rabbitmq-flow`, version 2.0.0, MIT) is a web dashboard that draws one RabbitMQ vhost as an
interactive canvas and lets you build, operate and observe it. It serves two purposes with the same tool:
**teaching** how RabbitMQ routes messages (with simulated producers/consumers and ready-made scenarios) and
**operating** a real broker safely (read-only by default for anything it did not create).

## Problem

RabbitMQ's own Management UI is a set of tables: it shows resources one by one, but not how messages travel from
producers through exchanges and bindings to queues and consumers. Learning or explaining routing, dead-lettering
and retries usually requires writing throwaway code. Pointing an admin tool at production also carries the risk of
deleting or purging the wrong queue.

## Solution in one picture

```mermaid
flowchart LR
  Browser["Browser<br/>(canvas UI)"] -- "HTTP JSON + polling" --> App["RabbitMQ Flow<br/>(Next.js server)"]
  App -- "Management HTTP API<br/>(topology, stats, policies)" --> Broker[("RabbitMQ<br/>vhost")]
  App -- "AMQP 0-9-1 (amqplib)<br/>(publish, consume, live counts, move)" --> Broker
  Apps["Your applications"] -- AMQP --> Broker
  App -- "state.json" --> Disk[("DATA_DIR")]
```

- The **canvas** shows exchanges, queues, bindings, simulated producers/consumers and the real applications
  connected to the vhost, with live counts and rates.
- **Drag and connect** to create resources and bindings, set dead-letter exchanges and start consumers.
- **Simulation** runs inside the server: producers publish templated messages, consumers ack/nack with a configurable
  failure rate.
- **Protections** (managed vs. external resources, protected patterns, read-only mode, typed confirmation, viewer
  profile, audit log) make it usable against production.

## Audiences

| Audience | Uses it to |
| --- | --- |
| Learners and teachers | See exchange types, bindings, DLX/DLQ, TTL retries and prefetch in action |
| Developers | Prototype a topology, reproduce a routing problem, reprocess a DLQ, export/import topologies between environments |
| Operators / SREs | Watch a production vhost (alerts, real applications, rates) with read-only or tightly scoped write access |

## Main capabilities

See [Features](features.md) for the full catalog. In short: live topology canvas, resource management
(exchanges, queues, bindings, DLX), message publishing and peeking, DLQ reprocessing (move messages), simulated
producers and consumers, ready-made scenarios, real-application discovery, queue alerts, search/filter,
export/import, event log, EN/PT interface, and layered safety controls.

## Scope and non-goals

- **One vhost per process.** The dashboard connects to a single vhost (`RABBITMQ_VHOST` or the URL's vhost).
- **One replica.** Simulation and state are process-local; it is not designed to scale horizontally
  ([ADR-0004](../architecture/decisions/0004-json-file-state.md)).
- **Not a replacement for the Management UI.** Users, permissions, vhosts, cluster nodes, federation/shovel and
  generic policy editing are out of scope; the top bar can link to the Management UI (`MANAGEMENT_UI_URL`).
- **Not a load-testing tool.** Simulated producers are capped at 50 msg/s each and bursts at 1000 messages.
- **No built-in user database or SSO.** Authentication is optional HTTP Basic with two fixed profiles; SSO is
  expected from a reverse proxy ([Security model](../security/security-model.md)).
- **Polling, not push.** The UI refreshes the topology every 1.5 s and the event log every 1 s
  ([ADR-0005](../architecture/decisions/0005-polling-instead-of-push.md)).

## Supported environments

- RabbitMQ 3.12+ or 4.x with the `rabbitmq_management` plugin (self-hosted, Kubernetes, CloudAMQP, Amazon MQ…).
- Node.js 22+ (Docker image `node:22-alpine`), or the Docker image (amd64/arm64) published to GHCR.
- Modern desktop browsers (the E2E suite runs on Chromium).

## Related documents

- [Features](features.md)
- [Requirements](requirements.md)
- [Architecture overview](../architecture/overview.md)
- [Glossary](glossary.md)
