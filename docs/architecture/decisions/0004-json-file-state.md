---
title: "ADR-0004: Process-local state in a JSON file (single replica)"
description: Why simulation, layout and the managed registry live in memory and in DATA_DIR/state.json, and the single-replica constraint that follows.
audience: contributors
sources:
  - src/infrastructure/persistence/json-state-file.ts
  - src/infrastructure/persistence/state-store.ts
last_reviewed: 2026-12-08
---

# ADR-0004: Process-local state in a JSON file (single replica)

## Status

Superseded by [ADR-0012](0012-active-connection-context.md) — 2026-12-07. State is now one file per
connection and vhost, and the replica rule is one replica per `DATA_DIR`; the JSON format, debounce and atomic
writes described here still apply.

## Context

The app must remember simulated producers/consumers, canvas positions and which broker resources it created. The
data is small, written often (positions, counters) and owned by one process that also runs the simulation timers
and AMQP channels. A database would add an operational dependency for a tool that is often run with
`docker compose up`.

## Decision

Keep the state in memory as the runtime source of truth (`StateStore`) and persist it to `DATA_DIR/state.json`
with debounced (300 ms), atomic writes (temp file + rename, mode `0600`), flushed synchronously on exit. Loading is
tolerant: missing or invalid files start empty, older formats are completed with defaults. Repositories hide the
storage behind ports, so another store can replace it without touching use cases.

## Consequences

- Zero extra infrastructure; a Docker volume at `/app/data` is enough.
- **Exactly one replica per vhost**: two processes would run duplicate simulations and overwrite each other's file.
- Losing the file is safe: the app forgets what it created and treats everything as external (read-only).

## Related documents

- [ADR-0012: Active connection context](0012-active-connection-context.md)
- [Data model](../../reference/data-model.md#persisted-state-per-connection-and-vhost)
- [Deployment](../../operations/deployment.md)
