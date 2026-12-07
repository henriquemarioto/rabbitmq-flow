---
title: Frontend architecture
description: Structure of the playground UI feature (api, model, commands, hooks, components), the UI kit and how the client stays in sync with the server.
audience: contributors
sources:
  - src/features/playground
  - src/ui
  - src/app/layout.tsx
  - src/app/page.tsx
  - src/i18n/react.tsx
last_reviewed: 2026-12-07
---

# Frontend architecture

The UI is a single client-side feature, `features/playground`, rendered by `src/app/page.tsx`. It draws the canvas
with React Flow (`@xyflow/react`), keeps itself in sync with the server by polling, and turns user gestures into API
calls through a small command layer. Pure logic lives in `model/` so it can be unit-tested without a browser.

## Entry points

- `src/app/layout.tsx` (server component) reads the `flow-locale` cookie, sets `<html lang>`, loads fonts and global
  styles and wraps the app in `LocaleProvider`.
- `src/app/page.tsx` renders `<Playground />` (`features/playground/index.ts`).
- `components/playground.tsx` composes everything: providers (`ReactFlowProvider`, `ToastProvider`,
  `AccessContext`, `CommandsContext`), hooks and the layout (top bar, sidebar, canvas, inspector, event log).

## Feature structure

```text
features/playground/
├── api/          http-client.ts (fetch wrapper: X-Requested-With header, JSON, ApiError)
│                 playground-api.ts (typed client for every endpoint)
├── model/        Pure functions: graph building, connection rules, queue roles, alerts, access view,
│                 form specs, view filter, selection, formatting, theme colors
├── commands/     User actions as hooks: creation, connection, entity actions, removal, scenarios, import
│                 + contexts (CommandsContext, AccessContext)
├── hooks/        use-polling, use-playground-graph, use-event-feed, use-view-filter, use-scenarios,
│                 use-command-runner
└── components/   canvas (nodes, edges, filter bar, broker stats), inspector, sidebar (palette, scenarios,
                  legend), top-bar (alerts menu, export/import, language, help), event-log, dialogs, help
```

| Layer | Rule |
| --- | --- |
| `api/` | The only place that calls `fetch`. Types come from `shared/contracts` and `shared/api/schemas` (input types), never from server modules. |
| `model/` | Pure and framework-free (tested with Vitest in Node). |
| `commands/` | Orchestrate dialogs → API call → toast/refresh through `use-command-runner`. Components never call the API directly. |
| `hooks/` | State synchronization and side effects. |
| `components/` | Rendering and wiring; text through `useI18n().t(key)`; styles in CSS Modules. |

## Synchronization with the server

```mermaid
sequenceDiagram
  participant UI as Playground
  participant G as use-playground-graph
  participant E as use-event-feed
  participant API as /api
  loop every 1.5 s (no overlap)
    G->>API: GET /api/topology?filter&scope&clients=1
    API-->>G: Topology (resources, simulation, clients, layout, session, settings)
    G->>UI: buildNodes() + buildEdges() (saved positions kept)
  end
  loop every 1 s (no overlap)
    E->>API: GET /api/events?after=lastId
    API-->>E: { events, last }
    E->>UI: append (keep 500), toast on new error
  end
```

- `usePolling` runs the task immediately and then on an interval, skipping a tick while the previous one is still
  running.
- If the server restarts, `last` is lower than the client's last id and the feed starts over.
- After every command the graph is refreshed immediately instead of waiting for the next tick.
- Dragging nodes saves positions with `PUT /api/layout`.

## Graph model

- **Node ids** are `<kind>:<key>` (`exchange:orders`, `queue:orders`, `producer:<id>`, `consumer:<id>`,
  `client:<group id>`), shared with the saved layout.
- `buildNodes()` and `buildEdges()` (`model/graph.ts`) convert a `Topology` into React Flow nodes and edges: binding edges (with key or
  header labels), publish edges (producer → target), consume edges (queue → consumer / application), dead-letter
  edges (queue's red DLX handle → exchange) and alternate-exchange edges. Nodes without a saved position get the
  first free slot in their column.
- `classifyQueues()` (`model/queue-roles.ts`) infers each queue's role — `main`, `deadLetter` or `retry` — from how
  messages reach it, so DLQs and retry queues are drawn and alerted correctly.
- `isValidConnection()` (`model/connection-rules.ts`) is the single rule set for drag-to-connect.
- `collectAlerts()` sorts queue alerts (danger first) for the top-bar menu.

## Access in the browser

`model/access.ts` builds an `AccessView` from the topology's `settings.access`, the managed lists and the session,
using the **same** `domain/access` functions as the server. Components read it through `useAccess()` to disable
actions and explain why (read-only, viewer, external, protected). The server always re-checks.

## Forms and dialogs

Form fields are declared as data (`model/form-spec.ts`, `model/forms.ts`) with i18n keys as labels and rendered by
`components/dialogs/form-dialog.tsx`. `dialog-provider.tsx` offers promise-based dialogs to the commands:
`ask(form)` resolves with the values (or `null`), `confirm({ requireText })` can demand the typed resource name.

## UI kit (`src/ui`)

Reusable, feature-agnostic components: `Button`, `Badge`, form controls (`Field`, `Input`, `Textarea`, `Select`, `Checkbox`),
`Modal`, `Toast` (`ToastProvider`, `useToast`), data display helpers, icons, and `cn()` for class names. Design
tokens (colors, spacing, fonts) are CSS custom properties in `src/app/globals.css`; canvas colors that SVG needs as
concrete values are mirrored in `model/theme.ts`.

## Internationalization in the UI

`LocaleProvider` (`src/i18n/react.tsx`) exposes, through `useI18n()`, `t(key, params)`, `f(message)` and
`setLocale()`, which writes the `flow-locale` cookie (one year). Server-provided messages (events, scenario titles) arrive as `{ key, params }` and
are formatted on the client. See [Internationalization](../reference/i18n.md).

## Related documents

- [Architecture overview](overview.md)
- [Features](../product/features.md)
- [HTTP API](../reference/api.md)
- [Testing](../development/testing.md)
