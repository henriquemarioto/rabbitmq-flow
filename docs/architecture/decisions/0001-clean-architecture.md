---
title: "ADR-0001: Clean Architecture with ports and adapters"
description: Why the code is split into domain, application, infrastructure and delivery layers with dependencies pointing inwards.
audience: contributors
sources:
  - src/domain
  - src/application/ports
  - src/server/container.ts
last_reviewed: 2026-12-07
---

# ADR-0001: Clean Architecture with ports and adapters

## Status

Accepted.

## Context

The app mixes several concerns that change for different reasons: RabbitMQ protocol details (Management API,
amqplib), safety rules that must be identical on server and client, a simulation driven by timers and randomness,
persistence and HTTP delivery. The safety rules in particular must be easy to test exhaustively, and the broker
integration should be replaceable (e.g. another statistics source, a database instead of a JSON file).

## Decision

- `domain` holds pure rules and types, with no I/O, frameworks, global clock or randomness.
- `application` holds use cases and declares **ports** (interfaces) for everything external.
- `infrastructure` implements the ports.
- `server/container.ts` is the only composition root; route handlers are thin controllers.
- Dependencies always point inwards. The client imports only types, schemas and pure domain functions.

## Consequences

- Protection rules are plain functions reused by the browser to disable actions (`features/playground/model/access.ts`).
- Services are unit-tested with in-memory fakes (`src/test`) and deterministic time/randomness.
- More files and indirection than a "fat route handler" design; new contributors must learn where things go
  ([Backend architecture](../backend.md#adding-a-backend-capability)).

## Related documents

- [Architecture overview](../overview.md)
- [Coding conventions](../../development/conventions.md)
