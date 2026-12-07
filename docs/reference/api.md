---
title: HTTP API
description: Every HTTP endpoint of RabbitMQ Flow with method, input, output, permissions, confirmation rules and errors.
audience: contributors
sources:
  - src/app/api
  - src/shared/api/schemas.ts
  - src/shared/contracts.ts
  - src/server/http/route-handler.ts
  - src/server/http/request-guard.ts
last_reviewed: 2026-12-07
---

# HTTP API

The dashboard's own UI uses this JSON API, and it can also be scripted. All endpoints live under `/api`, are
implemented as Next.js Route Handlers in `src/app/api/**/route.ts`, validate input with the zod schemas in
`src/shared/api/schemas.ts` and return the DTOs in `src/shared/contracts.ts`.

## Conventions

| Topic | Rule |
| --- | --- |
| Authentication | HTTP Basic when `AUTH_USERNAME`/`AUTH_PASSWORD` are set; every endpoint except `/api/health` and `/api/ready`. 401 with `WWW-Authenticate` otherwise. |
| CSRF | Every non-`GET`/`HEAD`/`OPTIONS` request must send `X-Requested-With: rabbitmq-flow`, otherwise 403. |
| Profiles | **viewer** gets 403 on every write. **admin** is subject to the protections. |
| Write | A non-safe method, or a `GET` declared `writes: true` (peek). Writes are refused with 403 in `READ_ONLY` mode unless marked *allowed in read-only*, and are always audited. |
| Confirmation | Destructive endpoints require `?confirm=<exact resource name>`; missing or wrong → 409. |
| Path parameters | Resource names are URL-encoded path segments (`/api/queues/orders%2Fin`). |
| Body | JSON. Unknown fields are ignored; empty strings in optional fields become `null`. |
| Success | `200` with a JSON body; endpoints without a result return `{ "ok": true }`. |
| Language | Error messages follow the `flow-locale` cookie (`en` default, `pt`). |

### Errors

Body: `{ "error": string, "details"?: unknown }` (`details` only for validation errors, as zod's flattened errors).

| Status | Cause |
| --- | --- |
| 400 | Invalid input (zod) or `AppError` `VALIDATION` (also Management API 4xx other than 401/403/404) |
| 401 | Missing/wrong credentials |
| 403 | CSRF header missing, viewer profile, `READ_ONLY`, protection rules (`FORBIDDEN`), Management API 403 |
| 404 | `NOT_FOUND` (missing producer/consumer/scenario, Management API 404) |
| 409 | `PRECONDITION`: missing confirmation, policy conflict, import conflicts, producer without target… |
| 500 | Unexpected error; generic message, details only in the server log |
| 502 | `UPSTREAM`: Management API unreachable, 5xx or rejecting the dashboard's own credentials |
| 503 | `/api/ready` only: not ready |

## Probes and overview

| Method & path | Auth | Description | Response |
| --- | --- | --- | --- |
| `GET /api/health` | public | Liveness: the process answers | `{ ok: true, amqp: boolean }` |
| `GET /api/ready` | public | Readiness: AMQP connected **and** Management API answering; `Cache-Control: no-store` | `{ ready, amqp, management }`, 200 or 503 |
| `GET /api/overview` | yes | Broker summary | `BrokerOverview` `{ version, node, totals: { messages, ready, unacked }, publishRate, deliverRate }` |

## Topology

| Method & path | Write | Description |
| --- | --- | --- |
| `GET /api/topology` | no | Full view for the canvas. Query: `system=0\|1` (include system exchanges, default 0), `filter` (≤ 500 chars, comma-separated names/globs), `scope=all\|managed`, `clients=0\|1` (default 1). Returns `Topology` (see below). |
| `GET /api/topology/export` | no | Downloads the visible topology as `rabbitmq-flow-<vhost>-<date>.json` (`Content-Disposition: attachment`). Query: `filter`, `scope`. Ignores the canvas limit. |
| `POST /api/topology/import` | yes | Body: a `TopologySnapshot`. Creates everything or nothing; 409 lists conflicts. Returns `{ exchanges, queues, bindings, producers, consumers }` counts. |

`Topology` = `{ exchanges, queues, bindings, producers (with running), consumers (with active), clients, layout,
connected, managed: { exchanges[], queues[] }, hidden: { exchanges, queues }, settings: { access, vhost,
managementUiUrl, maxResources }, session: { user, role } }`. Field details in the
[Data model](data-model.md).

## Exchanges

| Method & path | Body / query | Description |
| --- | --- | --- |
| `POST /api/exchanges` | `{ name (1–255), type: direct\|fanout\|topic\|headers = direct, durable = true, autoDelete = false, internal = false, alternateExchange? }` | Declares a new exchange and registers it as managed. Refused if the name exists (unless `ALLOW_UNMANAGED_WRITES`). |
| `DELETE /api/exchanges/{name}?confirm={name}` | — | Deletes. System exchanges never. |
| `POST /api/exchanges/{name}/publish` | `{ routingKey = "", payload = "", headers = {}, persistent = true, priority? (0–255), expiration? (ms), count = 1 (1–1000) }` | Publishes `count` messages. |

## Queues

| Method & path | Body / query | Description |
| --- | --- | --- |
| `POST /api/queues` | `{ name, type: classic\|quorum = classic, durable = true, autoDelete = false, messageTtl?, maxLength?, overflow?: drop-head\|reject-publish\|reject-publish-dlx, maxPriority? (0–255), deliveryLimit?, singleActiveConsumer = false, expires? (> 0), deadLetterExchange?, deadLetterRoutingKey?, autoDlq = false }` | Declares a queue. `deadLetterExchange` sets the DLX policy; `autoDlq` (when no DLX given) also creates `<name>.dlx` + `<name>.dlq`. |
| `DELETE /api/queues/{name}?confirm={name}` | — | Deletes the queue and its DLX policy; producers targeting it are disconnected. |
| `POST /api/queues/{name}/purge?confirm={name}` | — | Purges ready messages. |
| `GET /api/queues/{name}/messages?count=10` | count clamped 1–100 | **Write** (get + requeue). Returns `PeekedMessage[]` `{ payload (≤ 5000 chars), routingKey, exchange, redelivered, headers, deaths }`. |
| `POST /api/queues/{name}/publish` | Same as exchange publish, without `routingKey` | Publishes via the default exchange to this queue. |
| `PUT /api/queues/{name}/dead-letter` | `{ exchange, routingKey? }` | Sets the DLX policy `demo-dlx.<name>`. 409 if another policy applies. |
| `DELETE /api/queues/{name}/dead-letter` | — | Removes the DLX policy. |
| `POST /api/queues/{name}/dlq` | — | Creates `<name>.dlx` (fanout) + `<name>.dlq`, binds them and sets the DLX. |
| `POST /api/queues/{name}/move?confirm={name}` | `{ target: original\|queue = original, queue? (required when target=queue), max = 100 (1–10000) }` | Moves messages. Returns `{ moved, skipped, returned }`. |

## Bindings

| Method & path | Body | Description |
| --- | --- | --- |
| `POST /api/bindings` | `{ source, destination, destinationType: queue\|exchange = queue, routingKey = "", arguments = {} }` | Creates a binding. Both ends must be modifiable. |
| `DELETE /api/bindings` | `{ source, destination, destinationType = queue, propertiesKey }` | Deletes the binding identified by the broker's `propertiesKey`. |

## Producers

| Method & path | Body | Description |
| --- | --- | --- |
| `POST /api/producers` | `{ name (1–100), target?: { type: exchange\|queue, name } \| null, routingKey?, payload?, headers?, persistent?, priority?, expiration?, rate? (> 0, clamped 0.1–50) }` | Creates a producer (stopped). Returns the `Producer`. |
| `PATCH /api/producers/{id}` | Any subset of the fields above; absent fields are kept, empty optional fields become `null` | Updates; a running ticker restarts with the new rate. |
| `DELETE /api/producers/{id}` | — | Stops and deletes. |
| `POST /api/producers/{id}/publish` | `{ count = 1 (1–1000) }` | Burst publish. 409 without target. |
| `POST /api/producers/{id}/start` | — | Continuous mode (`autoStart = true`, resumes after restart). 409 without target; the target must be writable. |
| `POST /api/producers/{id}/stop` | — | Stops continuous mode. |

## Consumers

| Method & path | Body | Description |
| --- | --- | --- |
| `POST /api/consumers` | `{ name (1–100), queue?, prefetch? (0–1000), processingMs? (0–600000), autoAck?, failRate? (0–100), failAction?: reject\|requeue }` | Creates a consumer (stopped). Defaults: prefetch 1, 500 ms, manual ack, 0 % failure, reject. |
| `PATCH /api/consumers/{id}` | Any subset; queue/prefetch/autoAck changes restart the channel | Updates. |
| `DELETE /api/consumers/{id}` | — | Stops and deletes. |
| `POST /api/consumers/{id}/start` | — | Starts consuming (requires a queue and modify permission on it). |
| `POST /api/consumers/{id}/stop` | — | Stops consuming. |
| `POST /api/consumers/{id}/detach` | — | Stops and clears the queue. |

## Scenarios and reset

| Method & path | Description |
| --- | --- |
| `GET /api/scenarios` | `ScenarioSummary[]` `{ key, title: Message, description: Message }` |
| `POST /api/scenarios/{key}` | Installs the scenario additively and starts its producers/consumers. 404 for an unknown key. |
| `POST /api/reset` | *Clear what I created*: stops and forgets the simulation and layout, deletes managed non-protected resources and their DLX policies. |

## Layout and events

| Method & path | Write | Description |
| --- | --- | --- |
| `PUT /api/layout` | yes, **allowed in read-only** | Body: `{ "<kind>:<key>": { x, y }, … }` with kind in producer/exchange/queue/consumer/client. Merged into the saved layout. |
| `GET /api/events?after=0` | no | `{ events: AppEvent[], last }`: events with id > `after` (ring buffer of 500). |
| `DELETE /api/events` | yes, **allowed in read-only** | Clears the event log. |

## Examples

```bash
# Read the topology (auth enabled)
curl -u admin:secret 'http://localhost:8080/api/topology?filter=orders.*&scope=all'

# Create a queue with an automatic DLQ
curl -u admin:secret -X POST http://localhost:8080/api/queues \
  -H 'X-Requested-With: rabbitmq-flow' -H 'Content-Type: application/json' \
  -d '{"name":"orders","autoDlq":true}'

# Move dead letters back to where they died
curl -u admin:secret -X POST 'http://localhost:8080/api/queues/orders.dlq/move?confirm=orders.dlq' \
  -H 'X-Requested-With: rabbitmq-flow' -H 'Content-Type: application/json' -d '{"target":"original","max":500}'
```

## Related documents

- [Security model](../security/security-model.md)
- [Data model](data-model.md)
- [Backend architecture](../architecture/backend.md#server-and-http-delivery-srcserver-srcappapi-srcproxyts)
- [Features](../product/features.md)
