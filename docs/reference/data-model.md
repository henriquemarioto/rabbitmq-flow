---
title: Data model
description: Domain entities, DTOs exchanged with the UI, the persisted state file and the topology export format.
audience: contributors
sources:
  - src/domain
  - src/shared/contracts.ts
  - src/infrastructure/persistence/json-state-file.ts
  - src/domain/broker/snapshot.ts
last_reviewed: 2026-12-07
---

# Data model

The app owns very little data: most of what it shows lives in RabbitMQ and is read on demand. What it owns is the
simulation (producers, consumers), canvas positions and the registry of resources it created, persisted in one
JSON file. This page describes those entities, the DTOs the API returns and the export file format.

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

Exchanges, queues and bindings live in the broker; producers, consumers, layout and the registry live in
`state.json`. References between them are **by name** (or id for producers/consumers), never by object.

## Broker entities (read from RabbitMQ)

| Type | Key fields | File |
| --- | --- | --- |
| `Exchange` | `name, type, durable, autoDelete, internal, alternateExchange, rateIn, rateOut` | `domain/broker/exchange.ts` |
| `Queue` | `name, type (classic\|quorum), state, durable, autoDelete, exclusive, arguments, policy, deadLetterExchange, deadLetterRoutingKey, messageTtl, maxLength, ready, unacked, messages, consumers, ratePublish, rateDeliver, rateAck, rateRedeliver` | `domain/broker/queue.ts` |
| `Binding` | `source, destination, destinationType (queue\|exchange), routingKey, arguments, propertiesKey` | `domain/broker/binding.ts` |
| `PeekedMessage` | `payload, routingKey, exchange, redelivered, headers, deaths[]` | `domain/broker/message.ts` |
| `DeathRecord` | `reason, queue, count` (from `x-death`) | `domain/broker/message.ts` |
| `ClientApp` | `id, name, hosts[], user, product, connections, publishRate, consumes[{ queue, consumers, prefetch, manualAck }]` | `domain/broker/client.ts` |
| `BrokerOverview` | `version, node, totals { messages, ready, unacked }, publishRate, deliverRate` | `domain/broker/overview.ts` |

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

### Layout (`domain/layout`)

`Record<nodeId, { x, y }>` where `nodeId = <kind>:<key>` and kind ∈ `producer | exchange | queue | consumer |
client` (key = resource name, producer/consumer id or client group id). Default columns are at x = 0, 420, 840, 1260
with 280 px rows.

### App event (`domain/events/app-event.ts`)

`{ id (increasing), ts (ms), type, source, message: Message, payload? (≤ 300 chars) }`, type ∈ `published, consumed,
acked, rejected, requeued, returned, info, error`. Kept in memory only (last 500).

## Persisted state (`state.json`)

Location: `DATA_DIR/state.json` (`/app/data/state.json` in Docker). Written atomically (temp + rename, `0600`),
debounced 300 ms, flushed on shutdown.

```json
{
  "producers": [ { "id": "k3f9a", "name": "checkout-1", "target": { "type": "exchange", "name": "payments-1" },
                   "routingKey": "payment", "payload": "{\"payment\": {{n}}}", "headers": {}, "persistent": true,
                   "priority": null, "expiration": null, "rate": 2, "published": 120, "autoStart": true } ],
  "consumers": [ { "id": "p0q2z", "name": "processor-1", "queue": "payments-1", "prefetch": 1, "processingMs": 300,
                   "autoAck": false, "failRate": 30, "failAction": "reject", "running": true,
                   "stats": { "received": 118, "acked": 80, "rejected": 38, "requeued": 0 } } ],
  "layout": { "queue:payments-1": { "x": 840, "y": 0 } },
  "managed": { "exchange": { "payments-1": 1764950400000 }, "queue": { "payments-1": 1764950400000 } }
}
```

`managed` maps each created resource name to its creation time (ms); the time protects in-flight creations from
being pruned. Loading is tolerant: an unreadable file starts empty; missing fields get defaults (older versions
keep working).

## Export format (`TopologySnapshot`)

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
| `bindings` | `BindingSpec[]` (≤ 20000) | Visible bindings whose destination is also exported |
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

## Message headers added by the app

| Header | Added when | Purpose |
| --- | --- | --- |
| `x-demo-producer` | Every publish by the app | Name of the producer (or `manual`), shown for returned messages |
| `x-flow-moved-from` | Every moved message | Source queue, for traceability |

AMQP properties set on publish: `persistent`, `mandatory`, `contentType: application/json`, `timestamp`,
`messageId` (UUID), optional `priority` and `expiration`.

## Related documents

- [HTTP API](api.md)
- [Backend architecture](../architecture/backend.md)
- [ADR-0004: JSON file state](../architecture/decisions/0004-json-file-state.md)
