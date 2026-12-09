---
title: Glossary
description: RabbitMQ and project-specific terms used throughout the documentation and the code.
audience: everyone
sources:
  - src/domain
  - src/application/connections
last_reviewed: 2026-12-08
---

# Glossary

Terms are grouped into RabbitMQ concepts (as the broker defines them) and project concepts (specific to RabbitMQ
Flow). Code identifiers are shown in backticks where a term maps to one.

## RabbitMQ concepts

| Term | Meaning |
| --- | --- |
| **vhost** | Virtual host: an isolated namespace of exchanges, queues, bindings, policies and permissions. The dashboard works on one at a time (the active connection's vhost). |
| **Exchange** | Routing entity that receives published messages and forwards them to queues/exchanges according to bindings. Types: `direct`, `fanout`, `topic`, `headers`. |
| **Default exchange** | The nameless exchange (`""`): every queue is implicitly bound to it with its own name as routing key. `DEFAULT_EXCHANGE_NAME`. |
| **System exchange** | The default exchange and every `amq.*` exchange; created by the broker. `isSystemExchange()`. |
| **Alternate exchange (AE)** | Exchange that receives messages the original exchange could not route. |
| **Queue** | Stores messages until consumed. Types supported here: `classic` and `quorum`. |
| **Binding** | Rule linking an exchange (source) to a queue or exchange (destination), with a routing key or header arguments. Identified by the broker's `propertiesKey`. |
| **Routing key / binding key** | String used by `direct` (exact) and `topic` (`*` one word, `#` zero or more words) routing. |
| **`x-match`** | Binding argument of `headers` exchanges: `all` or `any` header must match. |
| **Dead-letter exchange (DLX)** | Exchange that receives messages rejected without requeue, expired (TTL) or dropped by `max-length`. |
| **DLQ** | Queue bound to a DLX that collects dead letters. |
| **`x-death`** | Header the broker adds to a dead-lettered message, listing the queues it died in and why. `DeathRecord`. |
| **Policy** | Broker-side rule that applies arguments (like a DLX) to matching queues and can change after the queue exists. Only one policy applies per queue. |
| **TTL** | Time-to-live: per-queue (`x-message-ttl`) or per-message (`expiration`). |
| **Prefetch (QoS)** | Maximum unacknowledged deliveries a consumer channel may hold. `0` = unlimited. |
| **ack / nack / requeue** | Consumer acknowledgement; negative acknowledgement either returns the message to the queue (requeue) or dead-letters/drops it. |
| **`mandatory` / returned** | A publish flag: if no binding matches, the broker *returns* the message to the publisher instead of dropping it silently. |
| **Publisher confirms** | Broker acknowledgement that a published message was accepted. Used for publishing and for moving messages. |
| **Management API** | The HTTP API of the `rabbitmq_management` plugin (default ports 15672/15671). |
| **`definitions.json`** | RabbitMQ's export format for topology (exchanges, queues, bindings, policies), importable with the Management UI or `rabbitmqctl import_definitions`. `Definitions`. |
| **Connection name** | `connection_name` client property; shown in the broker and used here to group real applications. |

## Project concepts

| Term | Meaning |
| --- | --- |
| **Managed resource** | Queue or exchange created by this app, recorded in the managed registry of the active connection and vhost. Can be changed and deleted (subject to protections). |
| **External resource** | Any queue/exchange the app did not create. Read-only unless `ALLOW_UNMANAGED_WRITES=true`. Shown with an *external* badge. |
| **Protected resource** | Name matching a `PROTECTED_RESOURCES` glob: never changed or deleted, even with `ALLOW_UNMANAGED_WRITES`. |
| **Access guard** | `AccessGuard`, the application service that enforces every protection rule before a broker change. |
| **Read-only mode** | No broker writes and the simulation does not run. Set globally (`READ_ONLY=true`, applies to every connection) or per connection (default for `prod`). |
| **Profiles (roles)** | `admin` (can change, subject to protections) and `viewer` (sees everything, changes nothing). |
| **Connection (saved connection)** | A broker endpoint saved from the home screen: AMQP host/port/vhost/user, Management URL, TLS options, environment tag and protections. Stored in the vault. `ConnectionProfile`. |
| **Environment connection** | The read-only connection defined by `RABBITMQ_URL` (id `env`); exists only when that variable is set. |
| **Active connection** | The one connection (and vhost) the process works on at a time. Switching rebuilds the connection session. |
| **Connection session** | Everything built for one activation: guard, Management and AMQP adapters, services, simulation, event log, state. `ConnectionSession`. |
| **Epoch** | Random id of a connection session; the browser sends it with writes so a stale tab cannot write to a new session. |
| **Environment tag** | `dev`, `staging` or `prod` label of a connection; `prod` starts read-only. |
| **Vault** | Encrypted file with the saved connections (`DATA_DIR/connections.vault.json`, AES-256-GCM). *Locked* when it cannot be decrypted. |
| **Vault key** | 32-byte key from `CONNECTIONS_ENCRYPTION_KEY` or generated in `DATA_DIR/connections.key`. |
| **Playground** | Collapsible sidebar section with the simulated producers and consumers, the scenarios and *Clear what I created*. |
| **Routing tester** | Tool that predicts which queues a message would reach without publishing it. |
| **Drain estimate** | Prediction of when a queue empties, from the slope of its ready count over the last 5 minutes. |
| **Diagnosis** | Per-queue findings with a hint (no consumers, consumers slower, stuck unacked, unlimited prefetch, no DLX, unbounded). |
| **Health check** | One finding of the health panel (memory/disk alarm, descriptor use, blocked connections, channel leak…) with a severity. |
| **Environment diff** | Comparison of the active vhost's definitions with another saved connection or vhost. |
| **Message browser** | Dialog to search, group, export (NDJSON) and republish peeked messages. |
| **Command palette** | `Ctrl/Cmd+K` search over canvas resources and actions. |
| **Simulated producer** | Server-side publisher with a payload template, routing key options, rate and burst publishing. `Producer`. |
| **Simulated consumer** | Server-side consumer with prefetch, processing time, auto-ack and failure rate. `Consumer`. |
| **Client application** | A real application connected to the vhost, discovered via the Management API and drawn as a read-only *Application* node. `ClientApp`. |
| **Scenario** | Declarative recipe that creates a complete topology plus producers/consumers (Work Queue, Pub/Sub, Topic, Headers, DLQ, Retry). |
| **Layout** | Saved canvas positions per node id (`<kind>:<name or id>`). |
| **Snapshot** | Versioned JSON export of a topology (format `rabbitmq-flow`, version 1). `TopologySnapshot`. |
| **Event log** | In-memory ring buffer of the last 500 app events (published, consumed, acked, rejected, requeued, returned, info, error). |
| **Audit log** | JSON Lines record of every change attempt (who, what, outcome), without payloads. |
| **Message** (i18n) | `{ key, params }` object carried by errors and events and translated at the edge. Not to be confused with an AMQP message. |
| **Move** | Reprocessing operation that takes messages from a queue (usually a DLQ) and republishes them to their original queue or a chosen queue. |
| **Peek** | Reading messages without consuming them (get + requeue); marks them `redelivered`. |

## Related documents

- [Product overview](overview.md)
- [Data model](../reference/data-model.md)
- [Security model](../security/security-model.md)
