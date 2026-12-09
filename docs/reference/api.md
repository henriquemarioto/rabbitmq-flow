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
  - src/shared/api/headers.ts
  - src/shared/api/http-client.ts
last_reviewed: 2026-12-09
---

# HTTP API

The dashboard's own UI uses this JSON API, and it can also be scripted. All endpoints live under `/api`, are
implemented as Next.js Route Handlers in `src/app/api/**/route.ts`, validate input with the zod schemas in
`src/shared/api/schemas.ts` and return the DTOs in `src/shared/contracts.ts`.

## Conventions

| Topic | Rule |
| --- | --- |
| Authentication | HTTP Basic when `AUTH_USERNAME`/`AUTH_PASSWORD` are set; every endpoint except `/api/health` and `/api/ready`. 401 with `WWW-Authenticate` otherwise. |
| CSRF | Every non-`GET`/`HEAD`/`OPTIONS` request, and every admin-only, audited or write-declared `GET` (definitions, diagnostics, diff, message peek), must send `X-Requested-With: rabbitmq-flow`, otherwise 403. |
| Profiles | **viewer** gets 403 on every write and on admin-only reads (health, definitions, diff). **admin** is subject to the protections. |
| Active connection | Broker endpoints (everything except *Probes*, *Connections* and *Events*) work on the active connection's vhost; without one they answer 409 with `code: "NO_CONNECTION"`. |
| Connection binding | Broker **writes** must send `X-Connection-Id`, `X-Connection-Vhost` (URL-encoded with `encodeURIComponent`) and `X-Connection-Session` (the epoch in `Topology.settings.connection.epoch` or in the activation response). Missing or different values → 409 with `code: "CONNECTION_CHANGED"`. The UI's `http-client.ts` adds them automatically after the first topology. |
| Write | A non-safe method, or a `GET` declared `writes: true` (peek). Broker writes are refused with 403 when the active connection is read-only (global or per connection) unless marked *allowed in read-only*; every write is audited. |
| Confirmation | Destructive endpoints require `?confirm=<exact resource name>`; missing or wrong → 409. |
| Path parameters | Resource names are URL-encoded path segments (`/api/queues/orders%2Fin`). |
| Body | JSON. Unknown fields are ignored; empty strings in optional fields become `null`. |
| Success | `200` with a JSON body; endpoints without a result return `{ "ok": true }`. |
| Language | Error messages follow the `flow-locale` cookie (`en` default, `pt`). |

### Errors

Body: `{ "error": string, "details"?: unknown, "code"?: "NO_CONNECTION" | "CONNECTION_CHANGED" }` (`details` only
for validation errors, as zod's flattened errors).

| Status | Cause |
| --- | --- |
| 400 | Invalid input (zod) or `AppError` `VALIDATION` (also Management API 4xx other than 401/403/404) |
| 401 | Missing/wrong credentials |
| 403 | CSRF header missing, viewer profile (writes and admin-only reads), read-only connection, protection rules (`FORBIDDEN`), connection management disabled, Management API 403 |
| 404 | `NOT_FOUND` (missing producer/consumer/scenario, Management API 404) |
| 409 | `PRECONDITION`: missing confirmation, policy conflict, import conflicts, producer without target, locked vault…; `NO_CONNECTION`: no active connection; `CONNECTION_CHANGED`: the write names another connection, vhost or session |
| 500 | Unexpected error; generic message, details only in the server log |
| 502 | `UPSTREAM`: Management API unreachable, timed out, 5xx, redirecting (3xx, never followed), response above 16 MB, or rejecting the connection's credentials; activation or vhost listing failures |
| 503 | `/api/ready` only: not ready |

## Probes and overview

| Method & path | Auth | Description | Response |
| --- | --- | --- | --- |
| `GET /api/health` | public | Liveness: the process answers. No names or hosts. | `{ ok: true, amqp, connected, warnings: ("vaultKeyGenerated")[] }`: `amqp` = the active connection's AMQP is up, `connected` = a connection is active |
| `GET /api/ready` | public | Readiness; `Cache-Control: no-store`. With an active connection: AMQP connected **and** Management API answering. Without one: ready (the process can be used to pick a connection). | `{ ready, amqp, management, connection }`, 200 or 503 |
| `GET /api/overview` | yes | Broker summary | `BrokerOverview` `{ version, node, totals: { messages, ready, unacked }, publishRate, deliverRate }` |

## Topology

| Method & path | Write | Description |
| --- | --- | --- |
| `GET /api/topology` | no | Full view for the canvas. Query: `system=0\|1` (include system exchanges, default 0), `filter` (≤ 500 chars, comma-separated names/globs), `scope=all\|managed`, `clients=0\|1` (default 1). Returns `Topology` (see below). |
| `GET /api/topology/export` | no | Downloads the visible topology as `rabbitmq-flow-<vhost>-<date>.json` (`Content-Disposition: attachment`). Query: `filter`, `scope`. Ignores the canvas limit. |
| `POST /api/topology/import` | yes | Body: a `TopologySnapshot`. Creates everything or nothing; 409 lists conflicts. Returns `{ exchanges, queues, bindings, producers, consumers }` counts. |
| `GET /api/topology/definitions` | no, **admin only** | Downloads RabbitMQ's `definitions.json` for the vhost as `definitions-<vhost>-<date>.json` (attachment). Only resources matching `VISIBLE_RESOURCES`. Needs `X-Requested-With` (the UI downloads it with `fetch` and a blob, not a plain link). |

`Topology` = `{ exchanges, queues, bindings, producers (with running), consumers (with active), clients, layout,
connected, managed: { exchanges[], queues[] }, hidden: { exchanges, queues }, settings: { access, connection: { id,
name, environment, source, readOnlySource, epoch }, vhost, managementUiUrl, maxResources }, session: { user, role }
}`. Reading the topology also samples the shown queues for the queue history. Field details in the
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
| `GET /api/queues/{name}/messages?count=10` | `count` 1–100 (default 10; other values → 400) | **Write** (get + requeue). Returns `PeekedMessage[]` `{ payload (first 5000 bytes), payloadEncoding: string\|base64, payloadBytes, truncated, routingKey, exchange, redelivered, headers, deaths, properties }`. |
| `GET /api/queues/{name}/history` | — | Read (in-memory history, nothing goes to the broker). Returns `{ samples: { t, ready, unacked, publishRate, deliverRate }[], drain, intervalMs }`. |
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

## Tools

| Method & path | Access | Description |
| --- | --- | --- |
| `GET /api/routing?exchange=&routingKey=&headers=` | read (viewers allowed, not audited) | Routing simulation, nothing is published. `exchange` and `routingKey` ≤ 255 chars (empty exchange = default exchange); `headers` is a JSON object (≤ 4096 chars, ≤ 50 keys, values string ≤ 1024 / number / boolean). Returns `RoutingTestResult` (queues outside `VISIBLE_RESOURCES` are only counted in `hidden`; plugin exchange types are reported as unsupported). |
| `GET /api/diagnostics` | **admin only** | Health panel: `HealthReport { generatedAt, version, checks[], permissions { nodes, connections } }`. Management API reads only. |
| `GET /api/diff?with={connectionId}&vhost=` | **admin only**, **audited** (with the target connection and vhost) | Compares the active connection and vhost with another saved connection (default: its configured vhost). Returns `TopologyDiffView`. 400 when `with` and `vhost` are the active ones; 404 for an unknown id. |

## Connections

These endpoints use `appRoute()`: they work without an active connection, do not need the connection-binding
headers and are not subject to read-only mode (they do not touch the active broker). Writes are admin-only and
audited with the path only (never the body). With `ALLOW_CONNECTION_MANAGEMENT=false`, create, edit, delete, test
and vhost listing with form fields answer 403, and only the environment connection exists.

| Method & path | Body / query | Description |
| --- | --- | --- |
| `GET /api/connections` | — | Readable by every authenticated profile. `ConnectionsPage { connections: ConnectionSummary[], activeId, activeVhost, vault: { state, keySource }, managementAllowed, session }`. Each summary's `endpoint` (scheme, host, port, username, Management URL, TLS flags) is `null` for viewers; admins (and everyone when auth is disabled) receive it. Summaries never contain passwords or the CA PEM (`hasPassword`, `endpoint.tls.hasCa`). |
| `POST /api/connections` | `{ name (1–100), scheme: amqp\|amqps = amqp, host (hostname or [IPv6], ≤ 253), port (1–65535), vhost = "/" (≤ 255), username (≤ 255), password (1–1024), managementUrl (http/https, no credentials, query or fragment, ≤ 2048), environment: dev\|staging\|prod = dev, readOnly?, allowUnmanagedWrites?, protectedPatterns? (comma-separated, ≤ 50 globs), tls? { caPem (PEM ≤ 64 KB) \| null, skipVerify = false } }` | Saves a connection in the vault. `readOnly` defaults to `true` for `prod`. Returns `ConnectionSummary`. 409 when the vault is locked. |
| `PATCH /api/connections/{id}` | Any subset of the fields above; absent fields keep their value; no `password` keeps the saved one; `tls.caPem: null` removes the CA | Updates. Without `password`, changing scheme, host, port or Management URL, enabling `skipVerify` or setting another CA → 400 (`connection.passwordRequired`). Editing the active connection recreates its session (new epoch). 403 for `env`. |
| `DELETE /api/connections/{id}?confirm={name}` | — | Deletes the connection (deactivating it first if active), its last-use data and its state files. Requires the exact connection name. 403 for `env`. |
| `POST /api/connections/test` | Same fields as `PATCH`, plus `id?` (merge with a saved connection) | Declared write (admin only, audited). Tests AMQP and the Management API in parallel (5 s each) without saving. Returns `ConnectionTestResult`; details are redacted. With `id` and no `password`, the saved password is used only for the saved endpoint and TLS settings. |
| `POST /api/connections/vhosts` | Same as test | Lists the vhost names visible to the user (`{ vhosts: string[] }`). With only `id`, lists the vhosts of that connection (also allowed when management is disabled, for the environment connection). |
| `POST /api/connections/{id}/activate` | `{ vhost? (≤ 255) }` | Makes the connection active (optionally on another vhost); the previous session is disposed first. AMQP connects in the background. Returns `ActiveConnectionInfo` (with the new `epoch`). |
| `POST /api/connections/deactivate` | — | Closes the active connection; nothing is activated on the next boot. |

## Layout and events

| Method & path | Write | Description |
| --- | --- | --- |
| `PUT /api/layout` | yes, **allowed in read-only** | Body: `{ "<kind>:<key>": { x, y }, … }` with kind in producer/exchange/queue/consumer/client. Merged into the saved layout. |
| `GET /api/events?after=0` | no | `{ events: AppEvent[], last }`: events with id > `after` (ring buffer of 500, per session). Without an active connection: `{ events: [], last: 0 }`. |
| `DELETE /api/events` | yes, **allowed in read-only** | Clears the event log (no-op without an active connection). Does not need the connection-binding headers. |

## Examples

```bash
# Activate the environment connection (auth enabled)
curl -u admin:secret -X POST http://localhost:8080/api/connections/env/activate \
  -H 'X-Requested-With: rabbitmq-flow' -H 'Content-Type: application/json' -d '{}'

# Read the topology; settings.connection has the id and epoch that writes must send
curl -u admin:secret 'http://localhost:8080/api/topology?filter=orders.*&scope=all'

# Create a queue with an automatic DLQ (bound to connection "env", vhost "/", session <epoch>)
curl -u admin:secret -X POST http://localhost:8080/api/queues \
  -H 'X-Requested-With: rabbitmq-flow' -H 'Content-Type: application/json' \
  -H 'X-Connection-Id: env' -H 'X-Connection-Vhost: %2F' -H 'X-Connection-Session: <epoch>' \
  -d '{"name":"orders","autoDlq":true}'

# Where would a message with key "order.created" go?
curl -u admin:secret -G http://localhost:8080/api/routing \
  --data-urlencode 'exchange=events' --data-urlencode 'routingKey=order.created'
```

## Related documents

- [Security model](../security/security-model.md)
- [Data model](data-model.md)
- [Backend architecture](../architecture/backend.md#server-and-http-delivery-srcserver-srcappapi-srcproxyts)
- [Features](../product/features.md)
