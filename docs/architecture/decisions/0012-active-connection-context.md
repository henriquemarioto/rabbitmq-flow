---
title: "ADR-0012: Active connection context"
description: Why the composition root splits into a global container and a per-activation connection session, with state per connection and vhost and one replica per DATA_DIR.
audience: contributors
sources:
  - src/server/container.ts
  - src/server/session-factory.ts
  - src/application/connections/active-connection-manager.ts
  - src/application/connections/connection-session.ts
  - src/server/http/route-handler.ts
  - src/infrastructure/persistence/state-paths.ts
  - src/infrastructure/persistence/state-migration.ts
  - src/infrastructure/connections/app-state-file.ts
  - src/domain/connections/effective-access.ts
last_reviewed: 2026-12-08
---

# ADR-0012: Active connection context

## Status

Accepted. Supersedes [ADR-0004](0004-json-file-state.md).

## Context

Until now the process connected to one vhost set by environment variables at boot, and the composition root built
every adapter and service once. The connection manager ([ADR-0011](0011-encrypted-connection-vault.md)) lets the
user choose a saved connection and a vhost at runtime and switch without restarting. Everything that depends on
the broker — the AMQP connection, the Management client, the rate tracker and cache, the access guard, the
simulation, the event log and the state file — must follow the chosen connection, and nothing from the previous
one may leak into the next.

## Decision

- The composition root splits in two:
  - a **global container** (`server/container.ts`): configuration, audit log, app state, vault,
    `ConnectionService`, `ActiveConnectionManager` and `TopologyDiffService`;
  - a **`ConnectionSession`** (`server/session-factory.ts`), rebuilt on every activation: guard, Management
    adapter, AMQP bus, event log, every broker and simulation service, topology, routing tester, queue history,
    health service, definitions export, scenarios, lifecycle and its own `StateStore`.
- **One active session per process.** `ActiveConnectionManager` serializes `activate`, `deactivate`, `restore`,
  `reloadIfActive` and `dispose`. The target is resolved first (a failure keeps the current session), then the old
  session is disposed before the next one is created. Disposing stops the lifecycle, suspends the simulation while
  keeping its intent (`autoStart`, `running`), flushes and closes the state file (late writes from the old session
  are dropped) and closes AMQP (the retry loop stops on close).
- Every activation gets a random **epoch**. Broker routes (`route()`) answer `409 NO_CONNECTION` without a session;
  their writes must name the connection, vhost and epoch the client is looking at
  (`X-Connection-Id`, `X-Connection-Vhost`, `X-Connection-Session`), otherwise `409 CONNECTION_CHANGED`. Routes
  that do not touch the broker (`appRoute()`: connections, health, readiness, events) work without a session.
- State is kept **per connection and vhost** in `DATA_DIR/state/<connectionId>/<sha256(vhost)[:16]>.json`, with the
  same JSON format, debounce (300 ms), atomic writes and tolerant loading as before. The old
  `DATA_DIR/state.json` is moved once to the environment connection's file. The managed-resource registry
  ([ADR-0006](0006-managed-resource-registry.md)) therefore becomes per connection and vhost; its rules do not
  change.
- `DATA_DIR/app-state.json` (no secrets) remembers the active connection and vhost and the last use of each
  connection; it is restored on boot. On the first boot (no app state yet) the environment connection, if any, is
  activated. The environment connection always restores to the vhost configured in `.env`.
- Protections are per connection, and the environment can only harden them: `READ_ONLY=true` makes every session
  read-only, `PROTECTED_RESOURCES` is added to each connection's list (`effectiveAccess`).
- Replica rule: **one replica per `DATA_DIR`**.

## Consequences

- Switching connection or vhost needs no restart, and the event log, rates, caches and queue history start empty
  for the new session.
- Requests that were running against the old session when it was disposed fail (the bus is closed); the UI
  remounts. Tabs still showing the old connection cannot write to the new one.
- Route handlers use `ctx.conn` (the session) for broker services and `ctx.app` for global ones; a missing session
  is a typed error, not a null check in every handler.
- Two processes must never share a `DATA_DIR`: they would run duplicate simulations and overwrite each other's
  vault, app state and state files.

## Related documents

- [ADR-0004: Process-local state in a JSON file](0004-json-file-state.md) (superseded)
- [ADR-0011: Encrypted connection vault](0011-encrypted-connection-vault.md)
- [Architecture overview](../overview.md#runtime-model)
- [Data model](../../reference/data-model.md#data_dir-layout)
- [Data flows](../data-flows.md#2-boot-and-connection-activation)
