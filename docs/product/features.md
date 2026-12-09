---
title: Features
description: Catalog of every user-facing feature, how it behaves, its limits and the code that implements it.
audience: everyone
sources:
  - src/features/playground
  - src/features/connections
  - src/application
  - src/app/api
  - src/domain/broker
  - src/domain/connections
last_reviewed: 2026-12-09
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
| F-29 | [Connection manager](#f-29-connection-manager) | `ConnectionService`, `ActiveConnectionManager`, `features/connections` |
| F-30 | [Environment tag and per-connection protections](#f-30-environment-tag-and-per-connection-protections) | `domain/connections`, `effectiveAccess` |
| F-31 | [Routing tester](#f-31-routing-tester) | `domain/broker/routing.ts`, `RoutingTester`, `routing-tester-panel.tsx` |
| F-32 | [Queue history and drain estimate](#f-32-queue-history-and-drain-estimate) | `QueueHistory`, `domain/broker/queue-trend.ts`, `queue-trend.tsx` |
| F-33 | [Queue diagnosis](#f-33-queue-diagnosis) | `domain/broker/diagnosis.ts`, `queue-diagnosis.tsx` |
| F-34 | [Message browser](#f-34-message-browser) | `model/message-browser.ts`, `message-browser-dialog.tsx`, `use-message-commands.ts` |
| F-35 | [Declaration code generator](#f-35-declaration-code-generator) | `model/codegen/*`, `code-dialog.tsx` |
| F-36 | [Health panel](#f-36-health-panel) | `domain/broker/health.ts`, `HealthService`, `health-panel.tsx` |
| F-37 | [Definitions export](#f-37-definitions-export) | `domain/broker/definitions.ts`, `DefinitionsExport` |
| F-38 | [Environment diff](#f-38-environment-diff) | `domain/broker/diff.ts`, `TopologyDiffService`, `diff-dialog.tsx` |
| F-39 | [Browser notifications](#f-39-browser-notifications) | `model/alert-transitions.ts`, `use-alert-notifications.ts` |
| F-40 | [Command palette](#f-40-command-palette) | `model/command-palette.ts`, `command-palette.tsx` |

## F-01 Live topology canvas

- The canvas lives at `/canvas` and shows the **active connection's** vhost (see F-29). Without an active connection
  it sends the user back to the home screen (`/`).
- Draws exchanges, queues, bindings (edges with routing key / header labels), simulated producers and consumers and
  real client applications, laid out in columns: producers → exchanges → queues → consumers/applications.
- The browser polls `GET /api/topology` every **1.5 s**. Queue counts for **managed** queues come from AMQP
  (`checkQueue`) plus the local consumers' in-flight count, because the Management API only refreshes every few
  seconds; other queues use Management statistics.
- Rates (msg/s) are computed server-side from Management counters with a monotonic clock (`CounterRateTracker`).
- The top bar shows the active connection's name with its environment tag, a vhost picker, the read-only badge
  (with its source: global or connection), a link back to the connections, the *Tools* menu (F-31, F-36–F-38),
  the palette button (F-40) and the notifications toggle (F-39).
- A connection indicator shows whether the AMQP connection is up. Nodes created outside the app carry an
  *external* badge. System exchanges are hidden unless requested (`?system=1`).
- *Fit* re-centers the canvas.

## F-02 Create resources from the palette

- Drag (or click) *Exchange* or *Queue* from the sidebar's *Resources* palette, or *Producer* or *Consumer* from
  the *Playground* section (F-11, F-12); a form dialog asks for the settings.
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

- **Queue:** type, state, ready/unacked, arguments, origin (managed/external), alerts, history and drain estimate
  (F-32), diagnosis (F-33), publish, peek and message browser (F-07, F-34), declaration code (F-35), purge, create
  DLQ, remove DLX, move messages, remove.
- **Exchange:** type, origin, in/out rates, bindings, publish, *Test routing* (F-31), declaration code (F-35),
  remove.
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

Reads 1–100 messages (the API rejects other counts with 400; the inspector reads 10) from a queue with *get +
requeue* via the Management API, showing payload, routing key, exchange, headers, `x-death` and the redelivered
flag. Each message also carries its AMQP properties (content type, delivery mode, priority, message id,
correlation id, timestamp, type, app id, expiration), the payload encoding (`string`, or `base64` when it is not
valid UTF-8), its real size in bytes and a `truncated` flag: only the first 5000 bytes are read. Because
requeueing marks messages `redelivered` and may reorder them, peeking is treated as a **write**: denied to
viewers, refused on external queues by default and audited. The [message browser](#f-34-message-browser) builds on
it.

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

Producers and consumers belong to the collapsible **Playground** section of the sidebar (collapsed by default; the
choice is kept in the browser's `localStorage` key `flow-playground-open`). They run inside the server process over
AMQP (amqplib, `AmqpMessageBus`), not in the browser, so they keep running while no tab is open.

- Target: an exchange (with routing key) or a queue. Payload template variables: `{{n}}` (sequence), `{{rand}}`
  (0–999), `{{ts}}` (ISO time), `{{uuid}}`. A routing key `a|b|c` picks one option at random per message.
- Headers, persistence, priority and expiration per message.
- **Burst:** publish 1, 10 or 100 (API accepts 1–1000). **Continuous:** `rate` msg/s, clamped to 0.1–50.
- Continuous producers resume after a restart (`autoStart`) and when their connection is activated again
  (switching away suspends them without forgetting the intent). A producer targeting a deleted queue is
  disconnected.
- Each message carries the `x-demo-producer` header with the producer name (used to attribute returned messages).

## F-12 Simulated consumers

- Settings: queue, prefetch (0–1000), processing time (0–600 000 ms), auto-ack, failure rate (0–100 %) and
  failure action: `reject` (nack without requeue → DLX) or `requeue`.
- Each delivery is logged with its outcome; dead-lettered messages show their `x-death` history.
- Statistics: received, acked, rejected, requeued.
- Changing queue, prefetch or auto-ack restarts the AMQP channel. Consumers that were running resume on boot,
  after reconnection and when their connection is activated again. Consuming removes messages, so it requires modify permission on the queue.

## F-13 Ready-made scenarios

Six scenarios (Work Queue, Pub/Sub, Topic, Dead Letter Queue, Retry with TTL + DLX, Headers), listed in the
sidebar's **Playground** section, create a full topology and start its producers and consumers. Scenarios are **additive**: they never delete anything; all names get the
same numeric suffix (`orders-1`, `orders-2`…) and the nodes are placed below the current canvas. Details in
[Scenarios](scenarios.md).

## F-14 Clear what I created (reset)

The button sits in the sidebar's **Playground** section. It stops the simulation, forgets producers, consumers and layout, and deletes from the broker **only** the
queues/exchanges the app created (except protected ones), plus the DLX policies of those queues. External resources
are never touched. It only affects the active connection and vhost. Unavailable in read-only mode.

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

![Canvas filtered by a glob](../images/filter.png)

## F-18 Export and import

- **Export** downloads the visible topology (respecting search and scope, ignoring the canvas limit) as versioned
  JSON: exchanges, queues (spec rebuilt from arguments and the app's own DLX policy), bindings (arguments as text),
  producers, consumers and positions. Exclusive and `amq.gen-*` queues are skipped. For RabbitMQ's own format, see
  [F-37](#f-37-definitions-export).
- **Import** recreates a file in this vhost or broker. It only creates **new** resources: every conflict (existing
  name, protected name, system exchange, duplicate, missing reference, reference to an external resource that cannot
  be modified) is detected **before** anything is created, and the request fails with 409 listing them. Imported
  producers and consumers arrive stopped. Limits: 5000 exchanges, 5000 queues, 20 000 bindings, 500 producers,
  500 consumers. Format: [Data model](../reference/data-model.md#export-format-topologysnapshot).

## F-19 Event log

A shared, in-memory ring buffer per active connection (it starts empty after a switch) of the last 500 events (`published`, `consumed`, `acked`, `rejected`, `requeued`,
`returned`, `info`, `error`) with payload previews (300 characters). The UI polls incrementally every 1 s, keeps up
to 500 events, highlights new errors with a toast and can clear the log (allowed in read-only mode, denied to
viewers). Events are translatable messages, so each user reads them in their own language.

## F-20 Broker statistics

The canvas header shows broker version, node, total/ready/unacked messages, publish/deliver rates, and counts of
queues and applications (`GET /api/overview`).

## F-21 Layout persistence

Dragging nodes saves their positions (`PUT /api/layout`) in the state file of the active connection and vhost
([Data model](../reference/data-model.md#persisted-state-per-connection-and-vhost)). Saving positions is allowed in read-only
mode because it does not touch the broker, but viewers cannot do it.

## F-22 Language switch (EN/PT)

English by default; the switch on the home screen and in the top bar (`LocaleSwitch`) changes the whole interface, API error messages and event log text to
Brazilian Portuguese. The choice is stored in the `flow-locale` cookie. See [Internationalization](../reference/i18n.md).

![Canvas with the interface in Portuguese](../images/canvas-pt.png)

## F-23 In-app help

A help dialog explains the canvas, connections, simulation, protections and scenarios. The sidebar also holds a legend of node and edge types.

## F-24 Authentication and profiles

Optional HTTP Basic authentication with two profiles: **admin** (`AUTH_USERNAME`/`AUTH_PASSWORD`) and **viewer**
(`AUTH_VIEWER_*`, read-only). Without credentials every visitor is an anonymous admin and the server warns at
startup. `/api/health` and `/api/ready` stay public. Viewers can open the canvas of the active connection but
cannot activate, switch or manage connections, and the admin-only tools (F-36–F-38) are disabled for them.

## F-25 Safety protections

Layered controls: external resources read-only by default, protected-name globs (global and per connection),
read-only mode (global or per connection, F-30), typed confirmation for destructive operations, system exchanges
never deleted, DLX refused over foreign policies, writes bound to the connection the browser is showing, CSRF
header on API writes and anti-framing headers. Specified in the [Security model](../security/security-model.md).

## F-26 Audit log

Every request that changes (or could change) the broker or app state — including attempts denied by the profile, read-only mode or protections — writes one JSON
line to stdout (and optionally to `AUDIT_LOG_FILE`) with timestamp, user, role, method, path, outcome, status and
the active connection id and vhost. The environment diff (F-38) is audited too, although it is a read. Payloads,
bodies and query strings are never logged. See [Observability](../operations/observability.md#audit-log).

## F-27 Health and readiness probes

`GET /api/health` (liveness, `{ ok, amqp, connected, warnings }`) and `GET /api/ready` (with an active connection,
200 only if AMQP is connected and the Management API answers, otherwise 503; with no active connection, 200 with
`connection: false`). Both are public. They are process probes; the broker's own health is the
[health panel](#f-36-health-panel). See [Observability](../operations/observability.md).

## F-28 Large vhost handling

- `VISIBLE_RESOURCES` limits the dashboard to matching names.
- `MAX_CANVAS_RESOURCES` (default 300) caps queues + exchanges on the canvas; above it the view is truncated
  (managed resources and queues with more messages first) and the UI asks the user to refine the filter.
- Management listings are cached for `RABBITMQ_MGMT_CACHE_MS` (default 1 s) and shared between tabs; any write
  invalidates the cache.
- Live AMQP counts are only queried for managed queues.
- The routing tester, health panel, definitions export and environment diff apply `VISIBLE_RESOURCES` too: names
  outside it never leave the server.

## F-29 Connection manager

- **Home screen** (`/`): lists the environment connection (from `RABBITMQ_URL`, if set) first, then the saved
  connections by last use. Each card shows name, `scheme://host:port`, vhost, username, environment tag, read-only
  badge, last use and whether it is active. *Open* activates the connection and goes to the canvas. Viewers do not
  receive the address and username of any connection: the card says they are hidden and shows no *Edit* or
  *Delete* (see the [Security model](../security/security-model.md#connections-and-secrets)).
- **Saved connections** are created, edited and deleted from the home screen by admins. The form accepts a pasted
  AMQP URL (parsed in the browser into fields, so a URL with a password is never sent as one string), and has
  name, scheme, host, port, vhost (with *List vhosts*), username, password, Management URL (derived from the host
  unless edited), environment, protections (F-30) and TLS (CA certificate as PEM text or file, *skip verification*
  with a warning). Deleting requires typing the connection's name and also deletes its saved state.
- **Test connection** checks AMQP and the Management API in parallel (5 s timeout) and shows each result with a
  classified failure (`authFailed`, `vhostNotFound`, `missingMonitoringTag`, `tlsError`, `unreachable`, `timeout`,
  `unknown`), the redacted technical detail, the broker version and a warning when the user lacks the
  `monitoring` tag.
- **Passwords are write-only**: no response contains them (`hasPassword` instead); leaving the password empty when
  editing keeps the saved one. Changing scheme, host, port, Management URL, enabling *skip verification* or
  changing the CA requires typing the password again.
- **One active connection** per process. Activating another connection or another vhost (vhost picker in the top
  bar) rebuilds the session without a restart; the event log, rates, caches and queue history start empty, and the
  simulation of the previous connection is suspended (it resumes when that connection is activated again). The
  active connection and vhost are restored after a restart.
- **Connection binding**: the canvas sends the connection, vhost and session it shows with every request; a write
  meant for a connection that is no longer active (switched in another tab, or edited) is refused, and the canvas
  reloads with a notice naming the connection now active and its environment.
- The **environment connection** cannot be edited or deleted from the UI. `ALLOW_CONNECTION_MANAGEMENT=false`
  hides saved connections and disables creating, editing, deleting and testing, leaving only the environment
  connection. Saved connections are stored encrypted
  ([ADR-0011](../architecture/decisions/0011-encrypted-connection-vault.md)); a vault that cannot be decrypted is
  shown as locked and is never overwritten.
- Limits: viewers cannot activate or manage connections (they can open the active one); saved connections use one
  username and password for AMQP and the Management API.

## F-30 Environment tag and per-connection protections

- Each connection is tagged `dev` (green), `staging` (yellow) or `prod` (red); the tag is shown on the home screen,
  in the top bar and in notifications, and the switch notice is highlighted for `prod`.
- Each connection has its own *read-only*, *allow changes to unmanaged resources* and protected-name globs (up to
  50). A new `prod` connection starts read-only (the user can turn it off).
- The environment can only harden them: `READ_ONLY=true` makes every connection read-only, `PROTECTED_RESOURCES`
  is added to each connection's list. The read-only message says whether it comes from the server or from the
  connection's settings.
- The managed-resource registry and the simulation are kept per connection and vhost.

## F-31 Routing tester

- Opened from the *Tools* menu, the exchange inspector (*Test routing*) or the palette. Input: exchange (or the
  default exchange), routing key and message headers; nothing is published.
- Simulates RabbitMQ's rules: default exchange (queue named by the key), `direct` (equality), `fanout` (every
  binding), `topic` (`*` one word, `#` zero or more), `headers` (`x-match` `all`/`any` and the `-with-x` variants;
  `x-` keys ignored otherwise; a binding value without a value only requires the header to exist), exchange-to-
  exchange chains (with cycle protection) and the alternate exchange when no binding of an exchange matches.
- The result lists the target queues, highlights the path on the canvas and, when nothing matches, gives the reason
  (`exchangeNotFound`, `internalExchange`, `noBindings`, `noMatch`) and up to 5 near misses (closest binding keys,
  or bindings with most matching headers), searched over a bounded number of visible names only. Exchanges of a
  plugin type (for example `x-delayed-message`) are reported as unsupported instead of being simulated.
- Limits: header values are compared as text; policies, permissions and queue limits are not simulated. Queues
  outside `VISIBLE_RESOURCES` are counted (`hidden`) but not named. A read: allowed to viewers, not audited.

## F-32 Queue history and drain estimate

- While the dashboard polls the topology, the server samples every shown queue at most every 10 s (ready, unacked,
  publish and deliver rates), keeping 1 hour per queue for up to 1000 queues, in memory, per session.
- The queue inspector shows sparklines and a drain estimate: *empty*, *empties in ~N* (least-squares slope of
  `ready` over the last 5 minutes, at least 3 samples spanning 30 s), *growing*, *stable* or *insufficient data*.
- Limits: history exists only since a dashboard tab was opened and is lost on restart or switch.

## F-33 Queue diagnosis

Computed in the browser for the selected queue (`diagnoseQueue`), with a title and a hint for each finding:

| Kind | Condition | Severity |
| --- | --- | --- |
| `noConsumers` | Messages and no consumer (not for dead-letter queues) | danger |
| `consumersSlower` | Publish rate > 1.1 × deliver rate and the trend is growing | warning |
| `unackedStuck` | Unacked messages with no ack and no deliver activity | warning |
| `prefetchUnlimited` | A known consumer (real or simulated) with prefetch 0 and manual ack | warning |
| `noDeadLetter` | No dead-letter exchange (not for dead-letter queues) | info |
| `unbounded` | No message TTL, `max-length` or `max-length-bytes` | info |

It complements the queue alerts (F-16).

## F-34 Message browser

- Opened from the queue inspector. Reads 10, 50 (default) or 100 messages through peek (F-07), so it is a write:
  denied to viewers and refused on external queues by default.
- Search (case-insensitive over payload, routing key, exchange and headers), group by the newest `x-death` reason
  (`rejected`, `expired`, `maxlen`, `delivery_limit`, `other`, or none) and original queue, pretty-printed JSON
  payloads, headers and properties.
- **Download NDJSON**: one JSON line per message, built in the browser (no extra server call).
- **Edit and republish**: a form prefilled with a copy of the message (target = the queue it last died in, or its
  original exchange and routing key), without `x-death`, `x-first-death-*`, `x-last-death-*` and
  `x-flow-moved-from`, plus `x-flow-republished: true`. It is sent through the normal publish endpoints, so the
  publish protections apply. Binary (base64) or truncated payloads cannot be republished; non-text header values
  are converted to text and flagged.

## F-35 Declaration code generator

- Opened from the queue and exchange inspectors (*Declaration code*): code that declares the resource and its
  bindings in Node.js (amqplib), Python (pika), Java (Spring AMQP), Go (amqp091-go) and .NET (RabbitMQ.Client 7),
  with a copy button.
- Uses the exact broker arguments (with their types) and exchange type (including plugin types) plus durable,
  auto-delete, exclusive and internal. Settings
  applied by a policy are not emitted (a comment explains why: declaring them would make redeclaring fail with
  `PRECONDITION_FAILED`). Built in the browser from the topology.

## F-36 Health panel

Admins only (`GET /api/diagnostics`). Read-only checks of the broker and the vhost, most severe first, each with
an explanation and a suggested fix; each check lists up to 20 affected subjects plus the total.

| Check | Severity |
| --- | --- |
| `memAlarm`, `diskAlarm` (any node) | critical |
| `fdUsage`, `socketUsage` (busiest node) | warning above 80 %, critical above 90 % |
| `blockedConnections` (`blocked` or `blocking`) | critical |
| `channelLeak` (channels on one connection) | warning above 100, critical above 500 |
| `connectionChurn` (connections opened per second) | warning above 10/s |
| `queuesNoConsumers` | warning |
| `exchangesNoBindings` (no binding and no alternate exchange; system exchanges excluded) | warning |
| `classicMirroring` (`ha-mode` policies, removed in RabbitMQ 4.x) | warning |
| `unboundedQueues`, `queuesNoDlx` | info |
| `version` | info |
| `permissionsLimited` (nodes or connections not readable: missing `monitoring` tag) | info |

Node, connection and churn checks are skipped when the data is not available. Queues, exchanges and policies
outside `VISIBLE_RESOURCES` are not considered.

## F-37 Definitions export

Admins only. *Tools → Export definitions.json* downloads `definitions-<vhost>-<date>.json` in RabbitMQ's
definitions format (exchanges, queues, bindings and policies of the vhost), importable with the Management UI or
`rabbitmqctl import_definitions`. System exchanges, exclusive and `amq.gen-*` queues and default-exchange bindings
are excluded; only resources matching `VISIBLE_RESOURCES` are included. Plugin exchange types (for example
`x-delayed-message`) are exported with their real type.

## F-38 Environment diff

- Admins only. Compares the active connection and vhost with another saved connection (or another vhost of the
  same connection): exchanges, queues and policies by name (type, flags, arguments, pattern, definition,
  priority), bindings by source, destination, routing key and arguments. Shows what is missing, extra or
  different, with up to 200 names per list plus totals.
- The other connection is read through its Management API with its saved credentials, without AMQP and without
  activating it. Comparing a connection and vhost with itself is refused (400). Each comparison is audited with
  both the active and the compared connection and vhost.
- Plugin exchange types are compared with their real type. Limit: `VISIBLE_RESOURCES` applies to both sides.

## F-39 Browser notifications

Opt-in with the bell button in the top bar (stored in `localStorage` key `flow-notify`, after the browser's
permission prompt). A notification is shown when a queue gets a new alert (F-16): alerts present on the first load
do not notify, the same queue and alert notify at most every 5 minutes, and at most 3 notifications are shown per
refresh plus a summary. Notifications name the connection and the queue, so these names can appear outside the
browser (for example on a lock screen). They only work while a dashboard tab is open.

## F-40 Command palette

`Ctrl+K` (`Cmd+K` on macOS) or the palette button opens a search over the queues and exchanges currently on the
canvas and over actions (fit, routing tester, health, environment diff, language, connections). Matching ranks
substrings above subsequences; up to 50 results. Selecting a resource focuses it and opens its inspector.
Admin-only actions are shown disabled for viewers.

## Related documents

- [Requirements](requirements.md)
- [Scenarios](scenarios.md)
- [HTTP API](../reference/api.md)
- [Security model](../security/security-model.md)
