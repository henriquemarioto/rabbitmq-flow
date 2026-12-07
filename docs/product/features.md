---
title: Features
description: Catalog of every user-facing feature, how it behaves, its limits and the code that implements it.
audience: everyone
sources:
  - src/features/playground
  - src/application
  - src/app/api
last_reviewed: 2026-12-07
---

# Features

Each feature has a stable ID (`F-xx`) referenced by [Requirements](requirements.md). For every feature you get the
behavior, the limits, the protections that apply and the main code entry points. Protections are summarized here
and specified in the [Security model](../security/security-model.md).

| ID | Feature | Main code |
| --- | --- | --- |
| F-01 | [Live topology canvas](#f-01-live-topology-canvas) | `GetTopology`, `use-playground-graph.ts`, `flow-canvas.tsx` |
| F-02 | [Create resources from the palette](#f-02-create-resources-from-the-palette) | `use-creation-commands.ts`, `ExchangeService`, `QueueService` |
| F-03 | [Connect nodes](#f-03-connect-nodes) | `connection-rules.ts`, `use-connection-command.ts` |
| F-04 | [Remove resources](#f-04-remove-resources) | `use-removal-commands.tsx`, `AccessGuard.assertCanDestroy` |
| F-05 | [Inspector](#f-05-inspector) | `components/inspector/*` |
| F-06 | [Publish messages manually](#f-06-publish-messages-manually) | `MessagePublisher`, `/api/exchanges/[name]/publish`, `/api/queues/[name]/publish` |
| F-07 | [Peek at messages](#f-07-peek-at-messages) | `QueueService.peek`, `queue-messages.tsx` |
| F-08 | [Purge a queue](#f-08-purge-a-queue) | `QueueService.purge` |
| F-09 | [Dead-letter configuration and DLQ shortcut](#f-09-dead-letter-configuration-and-dlq-shortcut) | `QueueService.setDeadLetter`, `createDeadLetterQueue` |
| F-10 | [Move messages (DLQ reprocessing)](#f-10-move-messages-dlq-reprocessing) | `MessageMover`, `AmqpMessageBus.moveMessages` |
| F-11 | [Simulated producers](#f-11-simulated-producers) | `ProducerService`, `domain/simulation/producer.ts` |
| F-12 | [Simulated consumers](#f-12-simulated-consumers) | `ConsumerService`, `ConsumerWorker` |
| F-13 | [Ready-made scenarios](#f-13-ready-made-scenarios) | `ScenarioService`, `ScenarioInstaller`, `catalog.ts` |
| F-14 | [Clear what I created (reset)](#f-14-clear-what-i-created-reset) | `ScenarioService.reset`, `BrokerReset` |
| F-15 | [Real applications](#f-15-real-applications) | `buildClientApps`, `client-node.tsx` |
| F-16 | [Queue alerts](#f-16-queue-alerts) | `domain/broker/alerts.ts`, `alerts-menu.tsx` |
| F-17 | [Search and scope filter](#f-17-search-and-scope-filter) | `view-filter.ts`, `topology-view.ts` |
| F-18 | [Export and import](#f-18-export-and-import) | `TopologyTransfer`, `domain/broker/snapshot.ts` |
| F-19 | [Event log](#f-19-event-log) | `InMemoryEventLog`, `use-event-feed.ts`, `event-log.tsx` |
| F-20 | [Broker statistics](#f-20-broker-statistics) | `/api/overview`, `broker-stats.tsx` |
| F-21 | [Layout persistence](#f-21-layout-persistence) | `LayoutService`, `/api/layout` |
| F-22 | [Language switch (EN/PT)](#f-22-language-switch-enpt) | `src/i18n` |
| F-23 | [In-app help](#f-23-in-app-help) | `components/help/*` |
| F-24 | [Authentication and profiles](#f-24-authentication-and-profiles) | `request-guard.ts`, `proxy.ts` |
| F-25 | [Safety protections](#f-25-safety-protections) | `domain/access/access-policy.ts`, `AccessGuard` |
| F-26 | [Audit log](#f-26-audit-log) | `JsonAuditLog`, `route-handler.ts` |
| F-27 | [Health and readiness probes](#f-27-health-and-readiness-probes) | `/api/health`, `/api/ready` |
| F-28 | [Large vhost handling](#f-28-large-vhost-handling) | `VISIBLE_RESOURCES`, `MAX_CANVAS_RESOURCES`, `TtlCache` |

## F-01 Live topology canvas

- Draws exchanges, queues, bindings (edges with routing key / header labels), simulated producers and consumers and
  real client applications, laid out in columns: producers → exchanges → queues → consumers/applications.
- The browser polls `GET /api/topology` every **1.5 s**. Queue counts for **managed** queues come from AMQP
  (`checkQueue`) plus the local consumers' in-flight count, because the Management API only refreshes every few
  seconds; other queues use Management statistics.
- Rates (msg/s) are computed server-side from Management counters with a monotonic clock (`CounterRateTracker`).
- A connection indicator shows whether the AMQP connection is up. Nodes created outside the app carry an
  *external* badge. System exchanges are hidden unless requested (`?system=1`).
- *Fit* re-centers the canvas.

## F-02 Create resources from the palette

- Drag (or click) *Producer*, *Exchange*, *Queue* or *Consumer* from the sidebar palette; a form dialog asks for the
  settings.
- **Exchange:** name, type (`direct`/`fanout`/`topic`/`headers`), durable, auto-delete, internal, alternate
  exchange.
- **Queue:** name, type (`classic`/`quorum`), durable, auto-delete, message TTL, max length, overflow policy, max
  priority, delivery limit (quorum), single active consumer, expires, dead-letter exchange/routing key, and an
  *auto DLQ* option that also creates `<queue>.dlx` + `<queue>.dlq`. Quorum queues are forced durable,
  non-auto-delete and without priority (`normalizeQueueSpec`).
- Creating a name that already exists in the broker is refused unless `ALLOW_UNMANAGED_WRITES=true`: the app never
  "adopts" an existing queue. New resources are recorded as **managed**.

## F-03 Connect nodes

Drag from a node's output handle to another node's input (`isValidConnection`):

| From → To | Result |
| --- | --- |
| Producer → Exchange | Sets the producer target (asks for routing key; headers for `headers` exchanges) |
| Producer → Queue | Producer publishes through the default exchange (routing key = queue name) |
| Exchange → Queue | Creates a binding (binding key for `direct`/`topic`; `x-match` + headers for `headers`) |
| Exchange → Exchange | Exchange-to-exchange binding |
| Queue → Consumer | The consumer starts consuming from the queue |
| Queue (red DLX handle) → Exchange | Sets the queue's dead-letter exchange (through a policy) |

Any other combination is rejected by the canvas. Both ends of a binding must be modifiable.

## F-04 Remove resources

Select a node or edge and press `Delete`/`Backspace`. Queues and exchanges require typing the exact name; the
server enforces the same confirmation (`?confirm=<name>`). Removing an edge removes the binding, detaches the
consumer, clears the producer target or removes the DLX, depending on the edge. System exchanges can never be
deleted.

## F-05 Inspector

Clicking a node or edge opens a side panel:

- **Queue:** type, state, ready/unacked, arguments, origin (managed/external), alerts, publish, peek, purge,
  create DLQ, remove DLX, move messages, remove.
- **Exchange:** type, origin, in/out rates, bindings, publish, remove.
- **Producer:** target, rate, persistence, priority, published count, publish 1/10/100, start/stop continuous,
  edit, remove.
- **Consumer:** queue, processing time, failure rate and action, statistics (received/acked/rejected/requeued),
  start/stop, edit, remove.
- **Application (client):** hosts, user, product, connections, publish rate, consumed queues with prefetch and ack
  mode. Read-only.
- **Edge:** binding key/arguments or relationship, with remove.

Actions that the current profile or the protections would refuse are disabled in the UI (the same pure rules run in
the browser via `features/playground/model/access.ts`), and the server re-checks everything.

## F-06 Publish messages manually

Publish to an exchange (with routing key) or directly to a queue (default exchange), with payload, headers,
persistence, priority (0–255), expiration (ms) and a count of 1–1000. Messages are published with `mandatory`, so
unroutable ones appear as **returned** in the event log. Publishing to an external resource requires
`ALLOW_UNMANAGED_WRITES`.

## F-07 Peek at messages

Reads 1–100 messages (default 10) from a queue with *get + requeue* via the Management API, showing payload,
routing key, exchange, headers, `x-death` and the redelivered flag. Because requeueing marks messages
`redelivered` and may reorder them, peeking is treated as a **write**: denied to viewers, refused on external
queues by default and audited.

## F-08 Purge a queue

Removes every ready message. Requires the typed name (`?confirm=<name>`) and modify permission on the queue.

## F-09 Dead-letter configuration and DLQ shortcut

- The DLX is set through a broker **policy** named `demo-dlx.<queue>`, which (unlike `x-arguments`) can be changed
  after the queue exists ([ADR-0003](../architecture/decisions/0003-dlx-through-policies.md)).
- If the queue already has another policy, setting a DLX is refused, because RabbitMQ applies only one policy per
  queue and the app's would replace it.
- *Create DLQ* creates `<queue>.dlx` (fanout) and `<queue>.dlq`, binds them and sets the DLX on the queue.
- When the DLX target already exists and is external, it must be modifiable (messages would be diverted to it).

## F-10 Move messages (DLQ reprocessing)

- In a queue's inspector, *Move messages…* takes up to `max` messages (1–10 000, default 100) and republishes each:
  - **to its original queue** – the most recent `x-death` entry; or
  - **to a chosen queue**.
- Messages are published through the default exchange straight to the destination queue (not the original
  exchange, which would fan copies out to other queues), with `mandatory` and publisher confirms, preserving
  properties and adding the `x-flow-moved-from` header.
- A message is acked on the source **only after** the broker confirms it. Messages without a destination
  (no `x-death`, protected/external destination, or — in *original* mode — a destination equal to the source) are
  *skipped*; choosing the source itself as target queue is rejected (400); messages the broker
  cannot route are *returned*. Both stay in the source.
- Requires the source queue name typed as confirmation. Result: `{ moved, skipped, returned }`.

## F-11 Simulated producers

- Target: an exchange (with routing key) or a queue. Payload template variables: `{{n}}` (sequence), `{{rand}}`
  (0–999), `{{ts}}` (ISO time), `{{uuid}}`. A routing key `a|b|c` picks one option at random per message.
- Headers, persistence, priority and expiration per message.
- **Burst:** publish 1, 10 or 100 (API accepts 1–1000). **Continuous:** `rate` msg/s, clamped to 0.1–50.
- Continuous producers resume after a restart (`autoStart`). A producer targeting a deleted queue is disconnected.
- Each message carries the `x-demo-producer` header with the producer name (used to attribute returned messages).

## F-12 Simulated consumers

- Settings: queue, prefetch (0–1000), processing time (0–600 000 ms), auto-ack, failure rate (0–100 %) and
  failure action: `reject` (nack without requeue → DLX) or `requeue`.
- Each delivery is logged with its outcome; dead-lettered messages show their `x-death` history.
- Statistics: received, acked, rejected, requeued.
- Changing queue, prefetch or auto-ack restarts the AMQP channel. Consumers that were running resume on boot and
  after reconnection. Consuming removes messages, so it requires modify permission on the queue.

## F-13 Ready-made scenarios

Six scenarios (Work Queue, Pub/Sub, Topic, Dead Letter Queue, Retry with TTL + DLX, Headers) create a full topology
and start its producers and consumers. Scenarios are **additive**: they never delete anything; all names get the
same numeric suffix (`orders-1`, `orders-2`…) and the nodes are placed below the current canvas. Details in
[Scenarios](scenarios.md).

## F-14 Clear what I created (reset)

Stops the simulation, forgets producers, consumers and layout, and deletes from the broker **only** the
queues/exchanges the app created (except protected ones), plus the DLX policies of those queues. External resources
are never touched. Unavailable in read-only mode.

## F-15 Real applications

- Connections of other applications in the vhost are read from the Management API and grouped into *Application*
  nodes: by `connection_name` when set, otherwise by client product + host. The dashboard's own connection is
  excluded.
- Each application shows hosts, user, product, connection count, publish rate and the queues it consumes from
  (consumer count, highest prefetch, manual ack). Edges link applications to those queues. Up to 100 applications
  are shown (those consuming more queues first).
- Seeing other users' connections requires the `monitoring` tag on the Management API user.

## F-16 Queue alerts

Computed per queue from data already in the topology (`queueAlerts`):

| Alert | Condition | Severity |
| --- | --- | --- |
| `deadLetters` | A dead-letter queue has messages | danger |
| `nearMaxLength` | `messages ≥ 80 %` of `max-length` | danger |
| `noConsumers` | Messages waiting and no consumer (not raised for DLQs) | warning |
| `backlogGrowing` | More than 1000 messages and publish rate > deliver rate | warning |

Alerts appear on the queue node and in the top-bar counter; clicking an alert selects the queue on the canvas.

## F-17 Search and scope filter

The search box accepts comma-separated terms: plain terms match a fragment of the name (case-insensitive), terms
with `*`/`?` are globs over the whole name. Matching resources are shown with their direct neighbours. *Only created
here* hides external resources (`scope=managed`). The filter is applied server-side (`filter`, `scope` query
parameters) and is debounced in the UI (300 ms).

## F-18 Export and import

- **Export** downloads the visible topology (respecting search and scope, ignoring the canvas limit) as versioned
  JSON: exchanges, queues (spec rebuilt from arguments and the app's own DLX policy), bindings, producers,
  consumers and positions. Exclusive and `amq.gen-*` queues are skipped.
- **Import** recreates a file in this vhost or broker. It only creates **new** resources: every conflict (existing
  name, protected name, system exchange, duplicate, missing reference, reference to an external resource that cannot
  be modified) is detected **before** anything is created, and the request fails with 409 listing them. Imported
  producers and consumers arrive stopped. Limits: 5000 exchanges, 5000 queues, 20 000 bindings, 500 producers,
  500 consumers. Format: [Data model](../reference/data-model.md#export-format-topologysnapshot).

## F-19 Event log

A shared, in-memory ring buffer of the last 500 events (`published`, `consumed`, `acked`, `rejected`, `requeued`,
`returned`, `info`, `error`) with payload previews (300 characters). The UI polls incrementally every 1 s, keeps up
to 500 events, highlights new errors with a toast and can clear the log (allowed in read-only mode, denied to
viewers). Events are translatable messages, so each user reads them in their own language.

## F-20 Broker statistics

The canvas header shows broker version, node, total/ready/unacked messages, publish/deliver rates, and counts of
queues and applications (`GET /api/overview`).

## F-21 Layout persistence

Dragging nodes saves their positions (`PUT /api/layout`) in `state.json`. Saving positions is allowed in read-only
mode because it does not touch the broker, but viewers cannot do it.

## F-22 Language switch (EN/PT)

English by default; the top-bar switch changes the whole interface, API error messages and event log text to
Brazilian Portuguese. The choice is stored in the `flow-locale` cookie. See [Internationalization](../reference/i18n.md).

## F-23 In-app help

A help dialog explains the canvas, connections, simulation, protections and scenarios, with the same images as the
README. The sidebar also holds a legend of node and edge types.

## F-24 Authentication and profiles

Optional HTTP Basic authentication with two profiles: **admin** (`AUTH_USERNAME`/`AUTH_PASSWORD`) and **viewer**
(`AUTH_VIEWER_*`, read-only). Without credentials every visitor is an anonymous admin and the server warns at
startup. `/api/health` and `/api/ready` stay public.

## F-25 Safety protections

Layered controls: external resources read-only by default, `PROTECTED_RESOURCES` globs, `READ_ONLY` mode, typed
confirmation for destructive operations, system exchanges never deleted, DLX refused over foreign policies,
CSRF header on API writes and anti-framing headers. Specified in the [Security model](../security/security-model.md).

## F-26 Audit log

Every request that changes (or could change) the broker or app state — including attempts denied by the profile, read-only mode or protections — writes one JSON
line to stdout (and optionally to `AUDIT_LOG_FILE`) with timestamp, user, role, method, path, outcome and status.
Payloads and query strings are never logged. See [Observability](../operations/observability.md#audit-log).

## F-27 Health and readiness probes

`GET /api/health` (liveness, `{ ok, amqp }`) and `GET /api/ready` (200 only if AMQP is connected and the Management
API answers, otherwise 503). Both are public. See [Observability](../operations/observability.md).

## F-28 Large vhost handling

- `VISIBLE_RESOURCES` limits the dashboard to matching names.
- `MAX_CANVAS_RESOURCES` (default 300) caps queues + exchanges on the canvas; above it the view is truncated
  (managed resources and queues with more messages first) and the UI asks the user to refine the filter.
- Management listings are cached for `RABBITMQ_MGMT_CACHE_MS` (default 1 s) and shared between tabs; any write
  invalidates the cache.
- Live AMQP counts are only queried for managed queues.

## Related documents

- [Requirements](requirements.md)
- [Scenarios](scenarios.md)
- [HTTP API](../reference/api.md)
- [Security model](../security/security-model.md)
