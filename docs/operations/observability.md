---
title: Observability
description: Health and readiness probes, server logs, the audit log and the in-app event log, with formats and how to use them.
audience: operators
sources:
  - src/app/api/health/route.ts
  - src/app/api/ready/route.ts
  - src/server/boot.ts
  - src/infrastructure/audit/json-audit-log.ts
  - src/infrastructure/events/in-memory-event-log.ts
  - src/server/http/route-handler.ts
last_reviewed: 2026-12-07
---

# Observability

The app exposes two HTTP probes, writes human-readable server logs and machine-readable audit lines to stdout, and
keeps an in-memory event log for users. There is no metrics endpoint; broker metrics belong to RabbitMQ's own
monitoring (Prometheus plugin, Management UI).

## Probes

| Endpoint | Purpose | Success | Failure |
| --- | --- | --- | --- |
| `GET /api/health` | Liveness: the Node process serves requests | `200 { "ok": true, "amqp": true\|false }` | No answer → restart |
| `GET /api/ready` | Readiness: AMQP connected **and** Management API answering (`overview()` call) | `200 { "ready": true, "amqp": true, "management": true }` | `503` with the failing part `false` |

Both are public (no auth) and cheap. `amqp: false` in the liveness response is informational: the process stays
alive and keeps reconnecting.

## Server logs (stdout/stderr)

Startup summary (`boot.ts`):

```text
RabbitMQ: amqp://guest:***@localhost:5672/%2F?heartbeat=30 | Management API: http://localhost:15672 | vhost "/"
Protections: READ_ONLY=false ALLOW_UNMANAGED_WRITES=false PROTECTED_RESOURCES=[]
⚠️  AUTH_USERNAME/AUTH_PASSWORD not set: the dashboard has NO authentication. Do not expose this port publicly.
Audit log: stdout
AMQP connected to amqp://guest:***@localhost:5672/%2F?heartbeat=30
```

Other notable lines: `Waiting for RabbitMQ at … (reason)...` (every 5th retry), `AMQP connection error`,
`AMQP publish channel error`, `Failed to save state`, `Failed to write audit log`, `Simulation boot failed`, a
warning when `ALLOW_UNMANAGED_WRITES=true`, and stack traces of unexpected API errors (the client only gets a
generic message).

## Audit log

Every request treated as a write — non-safe methods and `GET /api/queues/{name}/messages` — produces one JSON line
after it completes, whatever the outcome, including requests denied by the profile, read-only mode or protections.

```json
{"type":"audit","ts":"2026-12-07T14:03:11.512Z","user":"admin","role":"admin","method":"DELETE","path":"/api/queues/orders-1","outcome":"ok","status":200}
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

Payloads and bodies are never recorded. Requests rejected by the proxy (401 bad credentials, 403 missing CSRF
header) do not reach the route layer and are not audited. With `AUDIT_LOG_FILE` the same lines are appended, in
order, to that file.

## Event log (in the UI)

A shared ring buffer of the last 500 events (`InMemoryEventLog`), read by browsers through `GET /api/events` and
cleared with `DELETE /api/events`. It shows publishes, deliveries and their outcome, returned (unroutable)
messages, admin actions (created/deleted/purged/moved…) and broker connection loss/restoration. It is lost on
restart and is meant for humans, not for auditing.

## What to alert on

| Signal | Source |
| --- | --- |
| Readiness failing for more than a few minutes | `/api/ready` |
| Repeated `denied` audit outcomes from one user | Audit lines |
| `Failed to save state` | Server log (disk full, permissions) |
| Broker-side issues (DLQ growth, no consumers) | In-app alerts or RabbitMQ monitoring |

## Related documents

- [Deployment](deployment.md)
- [Security model](../security/security-model.md)
- [Features – F-19, F-26, F-27](../product/features.md)
