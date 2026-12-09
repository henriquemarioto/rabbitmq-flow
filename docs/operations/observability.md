---
title: Observability
description: Health and readiness probes, the in-app health panel, server logs, the audit log and the in-app event log, with formats and how to use them.
audience: operators
sources:
  - src/app/api/health/route.ts
  - src/app/api/ready/route.ts
  - src/server/boot.ts
  - src/infrastructure/audit/json-audit-log.ts
  - src/infrastructure/events/in-memory-event-log.ts
  - src/server/http/route-handler.ts
  - src/application/health/health-service.ts
  - src/domain/broker/health.ts
last_reviewed: 2026-12-08
---

# Observability

The app exposes two HTTP probes about **the process**, an in-app health panel about **the broker**, writes
human-readable server logs and machine-readable audit lines to stdout, and keeps an in-memory event log for users.
There is no metrics endpoint; broker metrics belong to RabbitMQ's own monitoring (Prometheus plugin, Management
UI).

## Probes

| Endpoint | Purpose | Success | Failure |
| --- | --- | --- | --- |
| `GET /api/health` | Liveness: the Node process serves requests | `200 { "ok": true, "amqp": true\|false, "connected": true\|false, "warnings": [] }` | No answer → restart |
| `GET /api/ready` | Readiness. With an active connection: AMQP connected **and** Management API answering (`overview()` call). Without one: ready (the home screen works) | `200 { "ready": true, "amqp": …, "management": …, "connection": true\|false }` | `503` with the failing part `false` |

Both are public (no auth), cheap and contain no connection names or hosts. `amqp: false` and `connected: false` in
the liveness response are informational: the process stays alive and keeps reconnecting. `warnings` contains
`vaultKeyGenerated` when the vault key was generated in `DATA_DIR` instead of coming from
`CONNECTIONS_ENCRYPTION_KEY`.

## Health panel vs. probes

| | Probes (`/api/health`, `/api/ready`) | Health panel (`GET /api/diagnostics`) |
| --- | --- | --- |
| Answers | Is this process alive and connected? | Is the active broker and vhost healthy? |
| Audience | Orchestrators (Docker, Kubernetes) | Admins in the UI |
| Access | Public | Admin only, needs `X-Requested-With` |
| Content | Booleans | Memory/disk alarms, descriptor and socket use, blocked connections, channel leaks, churn, queues without consumers or limits or DLX, exchanges without bindings, classic mirroring policies, version, missing permissions ([F-36](../product/features.md#f-36-health-panel)) |
| When | Polled by the platform | On demand (read when opened or refreshed, not cached) |

The panel is not an alerting system: use RabbitMQ's monitoring for alerts. Queue alerts and opt-in browser
notifications ([F-39](../product/features.md#f-39-browser-notifications)) only work while a tab is open.

## Server logs (stdout/stderr)

Startup summary (`boot.ts`):

```text
Environment connection: amqp://guest:***@localhost:5672/%2F?heartbeat=30 | Management API: http://localhost:15672 | vhost "/"
Protections: READ_ONLY=false ALLOW_UNMANAGED_WRITES=false PROTECTED_RESOURCES=[]
⚠️  AUTH_USERNAME/AUTH_PASSWORD not set: the dashboard has NO authentication. Do not expose this port publicly.
⚠️  Connections key generated at DATA_DIR/connections.key; on servers set CONNECTIONS_ENCRYPTION_KEY.
Audit log: stdout
AMQP connected to amqp://guest:***@localhost:5672/%2F?heartbeat=30
```

Without `RABBITMQ_URL` the first line is `No environment connection (RABBITMQ_URL not set): choose or add a
connection on the home screen`, and variables that need it are reported as ignored.

Other notable lines: `Waiting for RabbitMQ at … (reason)...` (every 5th retry), `AMQP connection error`,
`AMQP publish channel error`, `Failed to save state`, `Failed to save app state`, `Failed to write audit log`,
`Legacy state moved from … to …`, `Generated a connections encryption key at …`, a permission warning for the key
file, `Connection vault … is locked (reason); it will not be overwritten`, `Could not restore connection "<id>"`,
`Connection "<id>" failed to start`, `ALLOW_CONNECTION_MANAGEMENT=false: …`, a warning when
`ALLOW_UNMANAGED_WRITES=true`, and stack traces of unexpected API errors (the client only gets a generic message).
URLs in every line are redacted.

## Audit log

Every request treated as a write — non-safe methods (including connection management, test and activation) and
`GET /api/queues/{name}/messages` — and every environment diff (`GET /api/diff`) produces one JSON line after it
completes, whatever the outcome, including requests denied by the profile, read-only mode, protections or
connection binding.

```json
{"type":"audit","ts":"2026-12-07T14:03:11.512Z","user":"admin","role":"admin","method":"DELETE","path":"/api/queues/orders-1","outcome":"ok","status":200,"connection":"env","vhost":"/"}
{"type":"audit","ts":"2026-12-07T14:03:40.090Z","user":"viewer","role":"viewer","method":"POST","path":"/api/queues/orders-1/purge","outcome":"denied","status":403}
```

| Field | Meaning |
| --- | --- |
| `type` | Always `audit` (filter on it) |
| `ts` | ISO timestamp |
| `user`, `role` | Authenticated user (`anonymous`/`admin` without auth) and profile |
| `method`, `path` | HTTP method and decoded path **without query string** (it may carry typed confirmations) |
| `outcome` | `ok` (< 400), `denied` (401/403/409), `error` (other ≥ 400) |
| `status` | HTTP status returned |
| `connection`, `vhost` | Active connection id and vhost when the request started (absent without an active connection) |
| target connection and vhost | Environment diff only: the connection and vhost it was compared with |

Payloads and bodies are never recorded. Requests rejected by the proxy (401 bad credentials, 403 missing CSRF
header) do not reach the route layer and are not audited. With `AUDIT_LOG_FILE` the same lines are appended, in
order, to that file.

## Event log (in the UI)

A shared ring buffer of the last 500 events of the active connection (`InMemoryEventLog`, emptied on a switch), read by browsers through `GET /api/events` and
cleared with `DELETE /api/events`. It shows publishes, deliveries and their outcome, returned (unroutable)
messages, admin actions (created/deleted/purged/moved…) and broker connection loss/restoration. It is lost on
restart and is meant for humans, not for auditing.

## What to alert on

| Signal | Source |
| --- | --- |
| Readiness failing for more than a few minutes | `/api/ready` |
| Repeated `denied` audit outcomes from one user | Audit lines |
| `Failed to save state` | Server log (disk full, permissions) |
| Broker-side issues (DLQ growth, no consumers, alarms) | Health panel, in-app alerts or RabbitMQ monitoring |
| `Connection vault … is locked` | Server log (wrong `CONNECTIONS_ENCRYPTION_KEY`) |

## Related documents

- [Deployment](deployment.md)
- [Security model](../security/security-model.md)
- [Features – F-19, F-26, F-27, F-36](../product/features.md)
