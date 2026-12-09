---
title: "ADR-0003: Dead-letter exchanges through policies"
description: Why the DLX of a queue is set with a broker policy instead of x-arguments, and the guard against overriding foreign policies.
audience: contributors
sources:
  - src/application/broker/queue-service.ts
  - src/infrastructure/rabbitmq/management-broker-admin.ts
  - src/domain/broker/queue.ts
last_reviewed: 2026-12-07
---

# ADR-0003: Dead-letter exchanges through policies

## Status

Accepted.

## Context

On the canvas, users connect a queue's DLX handle to an exchange after the queue already exists, and may remove or
change it later. Queue `x-arguments` are immutable after declaration; changing them requires deleting and
re-declaring the queue, which loses messages.

## Decision

Set the DLX with a per-queue policy named `demo-dlx.<queue>` (`DLX_POLICY_PREFIX`) whose pattern matches only that
queue. If the queue already has a policy that is not one of ours, refuse with a precondition error, because RabbitMQ
applies only one policy per queue and ours would silently replace the existing one (TTL, limits, HA…).
A DLX given at creation time is also applied through the policy. Exports rebuild the DLX from arguments or from our
own policy only.

## Consequences

- DLX can be added, changed and removed at any time without losing messages.
- The Management user needs the `policymaker` tag.
- Queues governed by other policies cannot get a DLX from the dashboard.
- Reset and queue deletion also remove our policies.

## Related documents

- [Features – F-09](../../product/features.md#f-09-dead-letter-configuration-and-dlq-shortcut)
- [Security model](../../security/security-model.md)
