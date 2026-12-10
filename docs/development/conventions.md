---
title: Coding conventions
description: The rules every change must follow - architecture boundaries, safety, validation, errors, i18n, TypeScript, React, styling, naming and comments.
audience: contributors
sources:
  - CONTRIBUTING.md
  - eslint.config.mjs
  - tsconfig.json
  - src/server/http/route-handler.ts
  - src/shared/api/schemas.ts
  - src/shared/api/http-client.ts
last_reviewed: 2026-12-10
---

# Coding conventions

These rules keep the code consistent and the dashboard safe. CONTRIBUTING.md has the short version; this page
explains each rule and shows where it is applied. Reviewers (human or agent) check changes against this list.

## Architecture boundaries

| Rule | Detail |
| --- | --- |
| Dependencies point inwards | `domain` ← `application` ← `infrastructure`/`server`/`app`. `domain` imports nothing from other layers (only `@/i18n` message helpers). |
| No I/O or globals in `domain` | No `fetch`, `fs`, timers, `Date.now()`, `Math.random()`, `process.env`. Inject `Clock`, `Randomness`, `IdGenerator`, `Scheduler`. |
| Application depends on ports | Use cases take interfaces from `application/ports`, never concrete adapters. |
| One composition root | Only `server/container.ts` instantiates adapters and services. |
| Thin routes | A route file parses input, calls one service method and returns. No business logic. |
| Client/server separation | `features/` and `ui/` import only types, schemas and pure functions from server-side folders. Server modules that must never reach the client import `'server-only'`. |
| Feature structure | Frontend logic goes to `model/` (pure), side effects to `hooks/`, user actions to `commands/`, rendering to `components/`; only `api/` modules and `src/shared/api/http-client.ts` call `fetch` (the client adds the CSRF and connection-binding headers). |
| Session-scoped services | Anything that depends on the broker is built per activation in `server/session-factory.ts` and reached through `ctx.conn`; process-wide services live in `server/container.ts` ([ADR-0012](../architecture/decisions/0012-active-connection-context.md)). |

## Safety rules (non-negotiable)

1. Every broker change goes through `AccessGuard` (`assertWritable`, `assertCanModify`, `assertCanDestroy`,
   `assertCanPublish`, `assertCanTarget`, `beforeCreate`/`commit`).
2. New resources are created via `beforeCreate()` so they are registered as managed only after the broker accepts
   them.
3. Destructive operations require `?confirm=<name>` (checked by `assertCanDestroy`).
4. Routes that change anything use POST/PUT/PATCH/DELETE or `route(…, { writes: true })`; `allowInReadOnly` only
   for app state that does not touch the broker.
5. Every new protected operation gets tests in the style of `src/application/broker/protection.test.ts`
   (read-only, external, protected patterns, confirmation).
6. Never log payloads, credentials or query strings; never return internal error details to clients. Pass error
   text that may contain URLs through `redactCredentials`; never return passwords or CA PEMs.
7. Broker routes use `route()` (connection-bound writes); routes that do not touch the broker use `appRoute()`.
   Admin-only reads use `adminOnly`, and reads that use another connection's credentials also `audit`.
8. Listings and exports respect `VISIBLE_RESOURCES` (`application/topology/visible-resources.ts`).

See the [Security model](../security/security-model.md).

## Validation and errors

- Validate all HTTP input with zod schemas in `src/shared/api/schemas.ts`, with explicit limits (lengths, ranges,
  array sizes). Custom messages are i18n keys.
- Optional form fields: use `nullable()` for create, `patchable()` for PATCH (absent stays absent).
- Throw `AppError` with the right code: `validation` (400), `notFound` (404), `precondition` (409), `forbidden`
  (403), `upstream` (502), `noConnection` / `connectionChanged` (409 with a `code` the UI reacts to). Anything else
  becomes a generic 500.
- Use `isAppError()` instead of `instanceof` (modules can be loaded twice by Next.js).

## Internationalization

- No hard-coded user-facing text: add the key to `src/i18n/en.ts` **and** `src/i18n/pt.ts` with the same
  placeholders (`i18n.test.ts` enforces it).
- Server code passes `Message` values (`msg(key, params)`, `raw(text)` for names); translation happens at the edge.
- See [Internationalization](../reference/i18n.md).

## TypeScript

- Strict mode with `noUncheckedIndexedAccess`: handle `undefined` from indexing instead of using `!` (allowed only
  when an invariant is evident from the surrounding code).
- `import type` for type-only imports (`verbatimModuleSyntax`, lint rule `consistent-type-imports`).
- Unused variables are errors; prefix intentionally unused parameters with `_`.
- Prefer `readonly` arrays/properties for inputs, `as const` tuples for enums (`EXCHANGE_TYPES`), and derive types
  from them.
- Path alias `@/` for imports across folders; relative imports inside a module.

## React and UI

- Client components start with `'use client'`; pages and layout stay server components.
- Shared state through context (`AccessContext`, `CommandsContext`); no global state library.
- Styles in CSS Modules next to the component, using the tokens (custom properties) in `src/app/globals.css`.
  Canvas colors used by SVG are mirrored in `model/theme.ts`.
- Reuse `src/ui` components (Button, Badge, Field, Modal, Toast) before creating new ones.
- Disable actions using `useAccess()` and show the reason; the server re-checks anyway.

## Naming and files

| Item | Convention | Example |
| --- | --- | --- |
| Files | `kebab-case.ts(x)` | `queue-service.ts`, `flow-canvas.tsx` |
| Classes, types, components | `PascalCase` | `QueueService`, `PeekedMessage`, `QueueInspector` |
| Functions, variables | `camelCase` | `assertCanDestroy`, `nextFreeRow` |
| Constants | `UPPER_SNAKE_CASE` | `MOVE_LIMIT`, `DLX_POLICY_PREFIX` |
| Hooks | `use-*.ts`, `useSomething` | `use-event-feed.ts` |
| Tests | `*.test.ts` next to the code (`*.test.mts` in `scripts/`) | `access-policy.test.ts` |
| i18n keys | `area.camelCase` | `inspector.removeQueue` |

## Comments and language

- Code comments and test names are in **Portuguese**; identifiers, commit messages, PRs and docs are in
  **English**.
- Comment the *why* (a RabbitMQ quirk, a safety reason), not the *what*. Public functions and ports get a short
  JSDoc.

## Git

Conventional Commits, branch per change, PR to `main`, maintainer merges. Details in [Workflow](workflow.md).

## Related documents

- [Architecture overview](../architecture/overview.md)
- [Testing](testing.md)
- [Workflow and agents](workflow.md)
- [Security model](../security/security-model.md)
