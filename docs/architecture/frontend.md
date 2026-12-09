---
title: Frontend architecture
description: Structure of the UI features (connections home screen and playground canvas), the shared HTTP client, the UI kit and how the client stays in sync with the server.
audience: contributors
sources:
  - src/features/playground
  - src/features/connections
  - src/shared/api/http-client.ts
  - src/ui
  - src/app/layout.tsx
  - src/app/page.tsx
  - src/app/canvas/page.tsx
  - src/i18n/react.tsx
last_reviewed: 2026-12-09
---

# Frontend architecture

The UI has two client-side features: `features/connections` (the home screen at `/`) and `features/playground`
(the canvas and tools at `/canvas`). The canvas is drawn with React Flow (`@xyflow/react`), keeps itself in sync
with the server by polling, and turns user gestures into API calls through a small command layer. Pure logic lives
in `model/` so it can be unit-tested without a browser.

## Entry points

- `src/app/layout.tsx` (server component) reads the `flow-locale` cookie, sets `<html lang>`, loads fonts and global
  styles and wraps the app in `LocaleProvider`.
- `src/app/page.tsx` renders `<ConnectionsHome />` (`features/connections`): connection cards, the connection form
  dialog, vault and permission banners, the language switch.
- `src/app/canvas/page.tsx` renders `<Playground />` (`features/playground/index.ts`).
- `components/playground.tsx` composes the canvas: providers (`ReactFlowProvider`, `ToastProvider`,
  `DialogProvider`, `AccessContext`, `CommandsContext`, `ToolsContext`), hooks and the layout (top bar, sidebar,
  canvas, inspector, event log, routing tester panel, health panel, diff dialog, command palette). A `Workspace`
  component holds everything that depends on the connection and is remounted (via a `key`) when the viewed
  connection changes.

## Connections feature

```text
features/connections/
├── api/          connections-api.ts (typed client for /api/connections/*)
├── model/        connection-form.ts (pure: URL → fields, derived Management URL, create/patch inputs,
│                 test result → i18n keys; hasEndpoint() narrows a summary to an EditableConnection,
│                 the only kind formFromSummary() accepts)
├── commands/     use-connection-commands.ts (create, edit, delete with typed name, test, list vhosts,
│                 open → activate + router.push('/canvas'), deactivate)
├── hooks/        use-connections.ts (GET /api/connections)
└── components/   connections-home, connection-form-dialog, vhost-picker (used by the canvas top bar)
```

A pasted AMQP URL is parsed in the browser (`parseAmqpUrl`), so a URL with a password never reaches the API as one
string. The password input uses `type="password"` and `autoComplete="new-password"`; an empty password on edit is
omitted (keeps the saved one). The playground imports `VhostPicker` and `connectionsApi` from this feature (the
diff dialog lists saved connections).

## Feature structure

```text
features/playground/
├── api/          playground-api.ts (typed client for every broker endpoint)
├── model/        Pure functions: graph building, connection rules, queue roles, alerts, access view,
│                 form specs, view filter, selection, formatting, theme colors, routing highlight,
│                 diagnosis input, message browser, codegen/ (5 languages), alert transitions,
│                 command palette search
├── commands/     User actions as hooks: creation, connection, entity actions, removal, scenarios, import,
│                 message republish + contexts (CommandsContext, AccessContext, ToolsContext)
├── hooks/        use-polling, use-playground-graph, use-event-feed, use-view-filter, use-scenarios,
│                 use-command-runner, use-viewed-connection, use-routing-tester, use-queue-history,
│                 use-health-report, use-environment-diff, use-alert-notifications, use-hotkey
└── components/   canvas (nodes, edges, filter bar, broker stats), inspector (queue trend, diagnosis,
                  message browser, code dialog), sidebar (Resources palette, collapsible Playground section
                  with producer/consumer palette, scenarios and reset; legend), top-bar (connection badge,
                  vhost picker, Tools menu, palette button, notifications toggle, alerts menu, export/import,
                  language, help), routing, health, diff, command-palette, event-log, dialogs, help
```

| Layer | Rule |
| --- | --- |
| `api/` | Typed clients built on `request()` from `src/shared/api/http-client.ts`. Only `api/` modules and `http-client.ts` call `fetch`. Types come from `shared/contracts` and `shared/api/schemas` (input types), never from server modules. |
| `model/` | Pure and framework-free (tested with Vitest in Node). |
| `commands/` | Orchestrate dialogs → API call → toast/refresh through `use-command-runner`. Components never call the API directly. |
| `hooks/` | State synchronization and side effects. |
| `components/` | Rendering and wiring; text through `useI18n().t(key)`; styles in CSS Modules. |

## Shared HTTP client and connection binding

`src/shared/api/http-client.ts` sends `X-Requested-With: rabbitmq-flow`, JSON and `no-store`, and throws `ApiError`
(`status`, `code`). After the first topology arrives, `useViewedConnection` records the connection id, vhost and
epoch from `settings.connection` (`setViewedConnection`), and every later request carries them in
`X-Connection-Id`, `X-Connection-Vhost` and `X-Connection-Session`. When the server answers with a `code`, the
listener installed by `Playground` reacts:

- `NO_CONNECTION` → `router.replace('/')` (back to the home screen);
- `CONNECTION_CHANGED` → remount the workspace and show a toast naming the connection now active and its
  environment (error style for `prod`).

A topology from another connection, vhost or epoch (for example after a vhost switch in another tab) also remounts
the workspace, so the canvas, event cursor and history start over for the new connection.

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
- If the server restarts or the session changes, `last` is lower than the client's last id and the feed starts
  over.
- The queue inspector polls `GET /api/queues/{name}/history` every 10 s while it is open.
- Notifications (`useAlertNotifications`) compare the alerts of consecutive topologies (`alertTransitions`).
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
- `collectAlerts()` sorts queue alerts (danger first) for the top-bar menu and feeds notifications.
- `highlightFromRouting()` (`model/routing-highlight.ts`) turns a routing result into node and edge ids; nodes and
  edges carry `highlighted`/`dimmed` flags while the routing tester shows a result.

## Tools and keyboard

- The top bar's **Tools** menu (`top-bar/tools-menu.tsx`) is fed by `toolItems` in `playground.tsx`: health,
  routing tester, environment diff, definitions export. Admin-only items are disabled for viewers.
- `ToolsContext` (`commands/tools-context.tsx`) lets the inspector and the palette open the routing tester,
  health panel and diff dialog.
- `useModHotkey('k', …)` opens the command palette with Ctrl/Cmd+K; `buildPaletteItems` and `searchPalette`
  (`model/command-palette.ts`) are pure. The routing tester panel uses the canvas `panel` slot; health and diff
  use `Modal` with `size="lg"`.
- Browser-only preferences: `flow-playground-open` (Playground section open) and `flow-notify` (notifications) in
  `localStorage`; `flow-locale` cookie.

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
`Modal` (sizes, including `lg`), `Toast` (`ToastProvider`, `useToast`), `Sparkline` (SVG polyline), `LocaleSwitch`
(EN/PT buttons), data display helpers, icons, and `cn()` for class names. Design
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
