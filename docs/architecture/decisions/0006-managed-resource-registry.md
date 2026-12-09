---
title: "ADR-0006: Managed-resource registry and safe-by-default writes"
description: Why the app records the resources it creates and treats every other resource as read-only by default.
audience: contributors
sources:
  - src/domain/access/access-policy.ts
  - src/application/access/access-guard.ts
last_reviewed: 2026-12-07
---

# ADR-0006: Managed-resource registry and safe-by-default writes

## Status

Accepted.

## Context

The dashboard is meant to be pointed at real, even production, brokers. A teaching tool that can delete, purge,
consume from or publish into any queue is a liability there. RabbitMQ itself offers no notion of "who created this
queue" that the app could rely on.

## Decision

- The app records every queue/exchange **it** creates (with the creation time) in a registry in `state.json`.
- Everything else is **external** and read-only unless `ALLOW_UNMANAGED_WRITES=true`.
- `PROTECTED_RESOURCES` globs are never writable, even with that flag; `READ_ONLY` blocks all writes.
- Creating a name that already exists is refused (the app never adopts an existing resource).
- Destructive operations require the typed resource name, enforced by the server.
- All rules are pure functions in `domain/access`, enforced by `AccessGuard` in every use case, and reused by the UI.
- Names that disappear from the broker are pruned from the registry (only entries older than the listing, so
  in-flight creations are not lost).

## Consequences

- Safe default against production; a lost `state.json` degrades to "everything external".
- Users must opt in explicitly to manage pre-existing resources.
- Every new write path must go through `AccessGuard` and be covered by protection tests.

## Related documents

- [Security model](../../security/security-model.md)
- [Requirements – NFR-01](../../product/requirements.md#non-functional-requirements)
