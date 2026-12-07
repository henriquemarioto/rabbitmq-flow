---
title: "ADR-0007: One Next.js application for UI, API and simulation"
description: Why UI, HTTP API and the background simulation run in a single Next.js process.
audience: contributors
sources:
  - src/instrumentation.ts
  - src/server/container.ts
  - next.config.ts
  - Dockerfile
last_reviewed: 2026-12-07
---

# ADR-0007: One Next.js application for UI, API and simulation

## Status

Accepted.

## Context

The product is a dashboard plus a small API plus long-running background work (AMQP connection, timers, consumer
channels). Splitting it into separate frontend, API and worker services would multiply deployment and
configuration for a tool usually run as a single container.

## Decision

Use one Next.js 16 App Router app: React UI, Route Handlers under `src/app/api`, and the simulation started once in
`instrumentation.ts`. The container singleton lives on `globalThis` so repeated module loads share it.
`amqplib` is marked as a server external package; the Docker image uses the `standalone` output.

## Consequences

- One image, one port (3000), one configuration.
- The process must be long-lived (not suitable for serverless platforms that freeze or multiply instances).
- Server-only modules are protected with `import 'server-only'` to keep them out of client bundles.

## Related documents

- [Architecture overview](../overview.md#runtime-model)
- [Deployment](../../operations/deployment.md)
