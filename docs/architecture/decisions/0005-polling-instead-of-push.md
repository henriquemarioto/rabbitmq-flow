---
title: "ADR-0005: Polling instead of server push"
description: Why the UI polls the topology and event log on fixed intervals instead of using WebSockets or SSE.
audience: contributors
sources:
  - src/features/playground/hooks/use-polling.ts
  - src/features/playground/hooks/use-playground-graph.ts
  - src/features/playground/hooks/use-event-feed.ts
last_reviewed: 2026-12-07
---

# ADR-0005: Polling instead of server push

## Status

Accepted.

## Context

The source data (Management API statistics) is itself sampled every few seconds, so pushing changes would not make
the canvas more accurate. Long-lived connections complicate reverse proxies, authentication and serverless-like
hosting, and Route Handlers are simplest as request/response.

## Decision

The browser polls `GET /api/topology` every 1.5 s and `GET /api/events?after=<id>` every 1 s, without overlapping
requests (`usePolling`). The event log is incremental by id. The server shares reads between tabs with a short TTL
cache, and commands trigger an immediate refresh.

## Consequences

- Simple, stateless HTTP that works behind any proxy and with Basic auth.
- Constant background load per open tab, mitigated by the cache; many tabs on a huge vhost still cost one
  Management read per cache window.
- Up to ~1.5 s latency for changes made outside the dashboard.

## Related documents

- [Frontend architecture](../frontend.md#synchronization-with-the-server)
- [Configuration](../../reference/configuration.md)
