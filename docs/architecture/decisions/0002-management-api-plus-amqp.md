---
title: "ADR-0002: Management HTTP API for topology, AMQP for messages"
description: Why the app talks to RabbitMQ through two channels and what each one is used for.
audience: contributors
sources:
  - src/infrastructure/rabbitmq/management-broker-admin.ts
  - src/infrastructure/rabbitmq/amqp-message-bus.ts
last_reviewed: 2026-12-07
---

# ADR-0002: Management HTTP API for topology, AMQP for messages

## Status

Accepted.

## Context

AMQP 0-9-1 can declare and delete resources but cannot **list** them, read policies, statistics or other clients'
connections. The Management HTTP API can do all of that, but its statistics refresh only every
`collect_statistics_interval` (5 s by default), its own rates depend on the host clock (unreliable on WSL/VMs), and
it cannot hold a consumer or receive publisher confirms/returns.

## Decision

- Use the **Management API** (`BrokerAdmin` port) for listing, declaring and deleting resources, bindings, DLX
  policies, peek (get + requeue), overview and client activity.
- Use **AMQP** (`MessageBus` port, amqplib) for publishing (confirm channel, `mandatory`), consuming, live counts
  of managed queues (`checkQueue`) and moving messages (get + publish with confirm + ack).
- Compute rates in the app from cumulative counters with a monotonic clock (`CounterRateTracker`).
- Cache Management listings briefly (`TtlCache`, `RABBITMQ_MGMT_CACHE_MS`) and invalidate on every write.

## Consequences

- The `rabbitmq_management` plugin is a hard requirement, and two endpoints/credentials must be configured
  (derived from `RABBITMQ_URL` by default).
- Counts on managed queues feel live; external queues follow broker statistics.
- Readiness depends on both channels (`/api/ready`).

## Related documents

- [Backend architecture](../backend.md)
- [Configuration](../../reference/configuration.md)
