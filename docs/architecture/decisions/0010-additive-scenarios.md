---
title: "ADR-0010: Additive, numbered scenarios"
description: Why loading a scenario adds numbered resources below the canvas instead of resetting the vhost.
audience: contributors
sources:
  - src/application/scenarios/scenario-installer.ts
  - src/application/scenarios/scenario-service.ts
last_reviewed: 2026-12-07
---

# ADR-0010: Additive, numbered scenarios

## Status

Accepted (2026-12, PR #12). Replaced the earlier behavior where loading a scenario first cleared what the app had
created.

## Context

Clearing before loading destroyed the user's work, made it impossible to combine patterns (e.g. Topic + DLQ) and was
surprising next to the "never delete what you did not ask to delete" principle of the protections.

## Decision

A scenario is described with generic names; the installer finds the lowest instance number `n` for which none of
`name-n` exists in the broker or in the registry, creates everything through the normal guarded services, places it
below the lowest node of the saved layout and starts only its own producers/consumers. Clearing is a separate,
explicit action.

## Consequences

- Scenarios never delete or modify anything and can be loaded repeatedly or combined.
- Names always carry a suffix (`tasks-1`), so docs and tests refer to numbered names.
- The canvas grows downwards; users clear explicitly with *Clear what I created*.

## Related documents

- [Scenarios](../../product/scenarios.md)
