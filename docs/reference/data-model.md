---
title: Data model
description: Domain entities, DTOs exchanged with the UI, the persisted state file and the topology export format.
audience: contributors
sources:
  - src/domain
  - src/shared/contracts.ts
  - src/infrastructure/persistence/json-state-file.ts
  - src/infrastructure/persistence/state-paths.ts
  - src/infrastructure/persistence/state-migration.ts
  - src/infrastructure/connections/encrypted-connection-vault.ts
  - src/infrastructure/connections/vault-cipher.ts
  - src/infrastructure/connections/app-state-file.ts
  - src/domain/broker/snapshot.ts
  - src/domain/broker/definitions.ts
last_reviewed: 2026-12-09
---

# Data model

The app owns very little data: most of what it shows lives in RabbitMQ and is read on demand. What it owns is the
saved connections (encrypted), which connection is active, and — per connection and vhost — the simulation
(producers, consumers), canvas positions and the registry of resources it created. This page describes those
entities, the files in `DATA_DIR`, the DTOs the API returns and the export formats.

## Entity overview

```mermaid
erDiagram
  STATE ||--o{ PRODUCER : has
  STATE ||--o{ CONSUMER : has
  STATE ||--|| LAYOUT : has
  STATE ||--|| MANAGED_REGISTRY : has
  PRODUCER }o--o| EXCHANGE : "targets (by name)"
  PRODUCER }o--o| QUEUE : "targets (by name)"
  CONSUMER }o--o| QUEUE : "consumes (by name)"
  EXCHANGE ||--o{ BINDING : source
  BINDING }o--|| QUEUE : "destination"
  BINDING }o--|| EXCHANGE : "destination"
  QUEUE }o--o| EXCHANGE : "dead-letters to (policy)"
  MANAGED_REGISTRY ||--o{ EXCHANGE : "records names"
  MANAGED_REGISTRY ||--o{ QUEUE : "records names"
```

Exchanges, queues and bindings live in the broker; producers, consumers, layout and the registry live in the state
file of the connection and vhost. References between them are **by name** (or id for producers/consumers), never by object.

## Broker entities (read from RabbitMQ)

| Type | Key fields | File |
| --- | --- | --- |
| `Exchange` | `name, type, brokerType? (real type when it is a plugin type; `type` is then an approximation for the UI), durable, autoDelete, internal, alternateExchange, arguments (raw, typed), rateIn, rateOut` | `domain/broker/exchange.ts` |
| `Queue` | `name, type (classic\|quorum), state, durable, autoDelete, exclusive, arguments, policy, deadLetterExchange, deadLetterRoutingKey, messageTtl, maxLength, ready, unacked, messages, consumers, ratePublish, rateDeliver, rateAck, rateRedeliver` | `domain/broker/queue.ts` |
| `Binding` | `source, destination, destinationType (queue\|exchange), routingKey, arguments (raw, with the broker's types), propertiesKey` | `domain/broker/binding.ts` |
| `PeekedMessage` | `payload, payloadEncoding (string\|base64), payloadBytes, truncated, routingKey, exchange, redelivered, headers, deaths[], properties { contentType, deliveryMode, priority, messageId, correlationId, timestamp, type, appId, expiration }` (each property `null` when absent) | `domain/broker/message.ts` |
| `DeathRecord` | `reason, queue, count` (from `x-death`) | `domain/broker/message.ts` |
| `ClientApp` | `id, name, hosts[], user, product, connections, publishRate, consumes[{ queue, consumers, prefetch, manualAck }]` | `domain/broker/client.ts` |
| `BrokerOverview` | `version, node, totals { messages, ready, unacked }, publishRate, deliverRate` | `domain/broker/overview.ts` |
| `Policy` | `name, pattern, applyTo, definition, priority` | `domain/broker/policy.ts` |
| `BrokerDiagnostics` | `version, nodes[] \| null, connections[] \| null, churn \| null` (`null` = not readable, missing `monitoring` tag) | `domain/broker/health.ts` |

Binding and exchange arguments keep their original types (numbers, booleans, lists); they are turned into text
only for canvas labels, forms and the `TopologySnapshot` export.

Specs used to **create** resources (`ExchangeSpec`, `QueueSpec`, `BindingSpec`, `DeadLetterSpec`) are the subset
of fields the user chooses; see the [HTTP API](api.md) for their defaults.

## App-owned entities

### Producer (`domain/simulation/producer.ts`)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Short generated id |
| `name` | string | 1–100 chars, default `producer` |
| `target` | `{ type: 'exchange' \| 'queue', name }` \| null | Queue target = default exchange |
| `routingKey` | string | `a\|b\|c` picks one per message |
| `payload` | string | Template; default `{"order": {{n}}, "amount": {{rand}}, "ts": "{{ts}}"}` |
| `headers` | `Record<string, string>` | |
| `persistent` | boolean | default `true` |
| `priority` / `expiration` | number \| null | 0–255 / ms |
| `rate` | number | msg/s, clamped 0.1–50 |
| `published` | number | Counter, also used as `{{n}}` |
| `autoStart` | boolean | Was running continuously → resumes at boot |

### Consumer (`domain/simulation/consumer.ts`)

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `name` | string | default name `consumer` |
| `queue` | string \| null | |
| `prefetch` | integer ≥ 0 | default 1 |
| `processingMs` | integer ≥ 0 | default 500 |
| `autoAck` | boolean | default `false` |
| `failRate` | 0–100 | default 0 |
| `failAction` | `reject` \| `requeue` | default `reject` |
| `running` | boolean | Intent; resumed at boot and reconnection |
| `stats` | `{ received, acked, rejected, requeued }` | |

### Connection (`domain/connections/connection.ts`)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | `env` (reserved, environment connection) or a generated id matching `^[A-Za-z0-9_-]{1,64}$` (used as a directory name) |
| `name` | string | 1–100 chars |
| `source` | `vault` \| `env` | |
| `environment` | `dev` \| `staging` \| `prod` | Default `dev` |
| `scheme`, `host`, `port`, `vhost`, `username` | | AMQP endpoint; ports default to 5672 / 5671 |
| `managementUrl` | string | Management API base, without credentials, query or fragment |
| `tls` | `{ caPem: string \| null, skipVerify }` | PEM ≤ 64 KB |
| `settings` | `{ readOnly, allowUnmanagedWrites, protectedPatterns[] }` | Per-connection protections (≤ 50 globs) |
| `createdAt` | ISO string | |
| `secret` | `{ password, managementUser?, managementPassword? }` | Server-only; the separate Management credentials exist only for the environment connection |

### Layout (`domain/layout`)

`Record<nodeId, { x, y }>` where `nodeId = <kind>:<key>` and kind ∈ `producer | exchange | queue | consumer |
client` (key = resource name, producer/consumer id or client group id). Default columns are at x = 0, 420, 840, 1260
with 280 px rows.

### App event (`domain/events/app-event.ts`)

`{ id (increasing), ts (ms), type, source, message: Message, payload? (≤ 300 chars) }`, type ∈ `published, consumed,
acked, rejected, requeued, returned, info, error`. Kept in memory only (last 500), per connection session: ids
restart from 1 after a switch.

### Queue sample (`domain/broker/queue-trend.ts`)

`{ t (ms), ready, unacked, publishRate, deliverRate }`, kept in memory per session (one every 10 s per shown queue,
1 hour, up to 1000 queues). `DrainEstimate` is `empty`, `draining { seconds }`, `growing`, `stable` or
`insufficient`.

## `DATA_DIR` layout

```text
DATA_DIR/
├── connections.vault.json        saved connections, encrypted (mode 0600)
├── connections.key               only when CONNECTIONS_ENCRYPTION_KEY is unset (mode 0600)
├── app-state.json                active connection, last use (no secrets)
├── state/
│   └── <connectionId>/
│       └── <vhostKey>.json       simulation, layout, managed registry of one vhost
└── state.json                    legacy (single-vhost versions); moved once to state/env/<vhostKey>.json
```

All files are written atomically (unique temporary file, `fsync`, rename) with mode `0600`; directories are created
with mode `0700`. One process per `DATA_DIR` ([ADR-0012](../architecture/decisions/0012-active-connection-context.md)).

### Connection vault (`connections.vault.json`)

An envelope around the AES-256-GCM ciphertext ([ADR-0011](../architecture/decisions/0011-encrypted-connection-vault.md)):

```json
{
  "format": "rabbitmq-flow-vault",
  "version": 1,
  "cipher": "aes-256-gcm",
  "keyId": "1a2b3c4d",
  "iv": "<12 bytes, base64>",
  "tag": "<16 bytes, base64>",
  "data": "<ciphertext, base64>"
}
```

`keyId` is the first 8 hex characters of SHA-256 of the key; the AAD is `rabbitmq-flow-vault:1`. The plaintext is
`{ "connections": [ <Connection with secret>, … ] }`, validated with a tolerant schema (new fields get defaults;
wrong types lock the vault). A file that cannot be read or decrypted locks the vault (`format`, `keyMismatch`,
`tampered` or `unreadable`) and is never overwritten.

### App state (`app-state.json`)

```json
{
  "version": 1,
  "active": { "id": "k3f9a", "vhost": "orders" },
  "lastUsed": { "env": "2026-12-07T14:00:00.000Z", "k3f9a": "2026-12-07T15:10:00.000Z" },
  "lastVhost": { "k3f9a": "orders" }
}
```

`active: null` means the user deactivated the connection (nothing is activated on the next boot). A missing file
means first boot: the environment connection, if configured, is activated. Invalid fields fall back to empty values.

### Persisted state per connection and vhost

Location: `DATA_DIR/state/<connectionId>/<vhostKey>.json`, where `vhostKey` is the first 16 hex characters of
SHA-256 of the vhost name (`/app/data/state/…` in Docker). Debounced 300 ms, flushed when the session is disposed
and on shutdown. Deleting a saved connection deletes its `state/<connectionId>/` directory.

```json
{
  "producers": [ { "id": "k3f9a", "name": "checkout-1", "target": { "type": "exchange", "name": "payments-1" },
                   "routingKey": "payment", "payload": "{\"payment\": {{n}}}", "headers": {}, "persistent": true,
                   "priority": null, "expiration": null, "rate": 2, "published": 120, "autoStart": true } ],
  "consumers": [ { "id": "p0q2z", "name": "processor-1", "queue": "payments-1", "prefetch": 1, "processingMs": 300,
                   "autoAck": false, "failRate": 30, "failAction": "reject", "running": true,
                   "stats": { "received": 118, "acked": 80, "rejected": 38, "requeued": 0 } } ],
  "layout": { "queue:payments-1": { "x": 840, "y": 0 } },
  "managed": { "exchange": { "payments-1": 1764950400000 }, "queue": { "payments-1": 1764950400000 } },
  "vhost": "/"
}
```

`managed` maps each created resource name to its creation time (ms); the time protects in-flight creations from
being pruned. `vhost` is informative (the file name is a hash). Loading is tolerant: an unreadable file starts
empty; missing fields get defaults (older versions keep working). The legacy `DATA_DIR/state.json` has the same
format and belongs to the environment connection.

## DTOs of the connection manager and tools (`shared/contracts.ts`)

| DTO | Fields |
| --- | --- |
| `ConnectionSummary` | `id, name, source, editable, environment, endpoint: ConnectionEndpoint \| null, vhost, settings, effective { readOnly, readOnlySource }, hasPassword, lastUsedAt, lastVhost, active` (never the password or the CA PEM). `endpoint` is `null` for viewer sessions |
| `ConnectionEndpoint` | `scheme, host, port, username, managementUrl, tls { hasCa, skipVerify }` (admins only) |
| `ConnectionsPage` | `connections[], activeId, activeVhost, vault { state: ok\|empty\|locked, keySource: env\|file }, managementAllowed, session` |
| `ActiveConnectionInfo` | `id, name, environment, source, readOnlySource, epoch` (also in `Topology.settings.connection`) |
| `ConnectionTestResult` | `amqp { ok, failure, detail, latencyMs }`, `management { …, version, tags[], missingMonitoring }` |
| `RoutingTestResult` | `queues[], steps[] { from, to, toType, via: binding\|alternate\|default, bindingKey?, propertiesKey? }, reason, nearMisses[] { source, destination, destinationType, bindingKey, distance }, hidden` |
| `QueueHistoryView` | `samples[], drain, intervalMs` |
| `HealthReport` | `generatedAt, version, checks[] { id, severity, subjects[] (≤ 20), total, params }, permissions { nodes, connections }` |
| `TopologyDiffView` | `left { id, name, vhost }, right { id, name, vhost }, diff { exchanges, queues, bindings, policies }`, each section `{ missing[], extra[], different[] { name, fields[] { field, left, right } }, counts }` (lists ≤ 200) |

## Export format (`TopologySnapshot`)

This is the app's own format (with producers, consumers and positions). For RabbitMQ's `definitions.json`, see
[below](#definitions-export-definitionsjson).

Produced by `GET /api/topology/export`, consumed by `POST /api/topology/import`, defined in
`domain/broker/snapshot.ts` and validated by `snapshotSchema`.

| Field | Type | Notes |
| --- | --- | --- |
| `format` | `"rabbitmq-flow"` | Required literal |
| `version` | `1` | Required literal; other versions are rejected |
| `exportedAt` | ISO string | Informative |
| `vhost` | string | Informative (import targets the configured vhost) |
| `exchanges` | `ExchangeSpec[]` (≤ 5000) | Visible exchanges; system exchanges are not part of the view |
| `queues` | `QueueSpec[]` (≤ 5000) | Rebuilt from `x-arguments`; DLX from arguments or the app's own policy; exclusive and `amq.gen-*` queues skipped |
| `bindings` | `BindingSpec[]` (≤ 20000) | Visible bindings whose destination is also exported; arguments as text |
| `producers` | `ProducerSettings[]` (≤ 500) | No id, counters or running state |
| `consumers` | `ConsumerSettings[]` (≤ 500) | Same |
| `layout` | `{ exchanges, queues, producers, consumers }` each `Record<name, {x, y}>` | Positions **by name**, since producer/consumer ids are new on import |

### Import conflicts

`findImportConflicts()` returns `{ reason, resource }` items; any item aborts the import (409):

| Reason | Meaning |
| --- | --- |
| `exists` | A queue/exchange with that name already exists (managed or not) |
| `protected` | Name matches `PROTECTED_RESOURCES` |
| `system` | System exchange name (`""`, `amq.*`) |
| `duplicate` | Same name twice in the file |
| `missing` | A binding/producer/consumer references something neither imported nor existing |
| `forbidden` | A reference points to an existing resource that cannot be modified (external without `ALLOW_UNMANAGED_WRITES`) |

## Definitions export (`definitions.json`)

Produced by `GET /api/topology/definitions` and used by the environment diff (`domain/broker/definitions.ts`).
Field names follow RabbitMQ so the file can be imported by the Management UI or `rabbitmqctl import_definitions`:

| Field | Content |
| --- | --- |
| `rabbit_version`, `rabbitmq_version` | Broker version |
| `exchanges` | `{ name, vhost, type, durable, auto_delete, internal, arguments }`, without system exchanges |
| `queues` | `{ name, vhost, durable, auto_delete, arguments }`, without exclusive and `amq.gen-*` queues |
| `bindings` | `{ source, vhost, destination, destination_type, routing_key, arguments }`, without default-exchange bindings and bindings to skipped queues |
| `policies` | `{ vhost, name, pattern, apply-to, definition, priority }` |

Only resources matching `VISIBLE_RESOURCES` are included; lists are sorted by name. Plugin exchange types (kept in
`Exchange.brokerType`) are written with their real type.

## Message headers added by the app

| Header | Added when | Purpose |
| --- | --- | --- |
| `x-demo-producer` | Every publish by the app | Name of the producer (or `manual`), shown for returned messages |
| `x-flow-moved-from` | Every moved message | Source queue, for traceability |
| `x-flow-republished` | Messages republished from the message browser (value `true`) | Marks the copy; `x-death`, `x-first-death-*`, `x-last-death-*` and `x-flow-moved-from` are removed from it |

AMQP properties set on publish: `persistent`, `mandatory`, `contentType: application/json`, `timestamp`,
`messageId` (UUID), optional `priority` and `expiration`.

## Related documents

- [HTTP API](api.md)
- [Backend architecture](../architecture/backend.md)
- [ADR-0011: Encrypted connection vault](../architecture/decisions/0011-encrypted-connection-vault.md)
- [ADR-0012: Active connection context](../architecture/decisions/0012-active-connection-context.md)
