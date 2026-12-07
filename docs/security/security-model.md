---
title: Security model
description: Assets, threats, trust boundaries and every security control of RabbitMQ Flow, with the rules a change must respect.
audience: everyone
sources:
  - SECURITY.md
  - src/proxy.ts
  - src/server/http/request-guard.ts
  - src/server/http/route-handler.ts
  - src/domain/access/access-policy.ts
  - src/application/access/access-guard.ts
  - src/infrastructure/audit/json-audit-log.ts
  - next.config.ts
  - Dockerfile
last_reviewed: 2026-12-07
---

# Security model

RabbitMQ Flow holds RabbitMQ credentials and can change the broker, so it is designed to be **safe by default**:
it refuses to touch what it did not create, requires explicit confirmation for destructive actions and records
every change. It is **not** designed to be exposed to the internet without authentication and TLS. How to report a
vulnerability is described in [SECURITY.md](../../SECURITY.md).

## Assets

| Asset | Why it matters |
| --- | --- |
| Broker data (messages) | Can be lost (purge, delete, consume, move) or leaked (peek, event log, export) |
| Broker topology | Deleting/altering queues, bindings or policies breaks other applications |
| RabbitMQ credentials | Held by the server in env vars; grant whatever the RabbitMQ user may do |
| Dashboard credentials | Admin/viewer Basic credentials |
| `state.json` | Decides which resources are "managed" (writable) |
| Audit trail | Evidence of who changed what |

## Trust boundaries

```mermaid
flowchart LR
  subgraph untrusted["Untrusted"]
    browser["Browser / API client"]
    other["Other sites (CSRF, framing)"]
  end
  subgraph app["RabbitMQ Flow process"]
    proxy["proxy.ts<br/>authN + CSRF"]
    route["route()<br/>profile + read-only"]
    guard["AccessGuard<br/>resource rules"]
  end
  broker[("RabbitMQ<br/>(least-privilege user)")]
  browser --> proxy --> route --> guard --> broker
  other -.blocked.-> proxy
```

Everything that arrives over HTTP is untrusted and validated with zod; the RabbitMQ user's own permissions are the
last line of defense.

## Threats and controls

| Threat | Control | Code |
| --- | --- | --- |
| Anyone on the network uses the dashboard | Optional HTTP Basic auth (admin/viewer); startup warning when disabled; ports bound to `127.0.0.1` in Compose | `request-guard.ts`, `boot.ts`, Compose files |
| Credential guessing via timing | SHA-256 digests compared with `timingSafeEqual`; user and password always both evaluated | `request-guard.ts` |
| Session spoofing via headers | Proxy deletes client-sent `x-flow-user`/`x-flow-role` and sets them itself; missing headers fail safe (viewer when auth is on) | `proxy.ts`, `readSession()` |
| Cross-site request forgery | Writes to `/api/*` require `X-Requested-With: rabbitmq-flow` (not sendable cross-site without CORS); no CORS headers are emitted | `checkRequest()` |
| Clickjacking | `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'` | `next.config.ts` |
| MIME sniffing / referrer leaks | `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, no `X-Powered-By` | `next.config.ts` |
| Viewer changes something | Every write (including peek, layout, clearing the log) denied to viewers | `route()` |
| Damage to resources the app did not create | External resources read-only unless `ALLOW_UNMANAGED_WRITES`; creating an existing name refused | `access-policy.ts`, `AccessGuard.beforeCreate` |
| Damage to critical resources | `PROTECTED_RESOURCES` globs never writable; system exchanges never deleted | `modifyDenial`, `deleteDenial` |
| Accidental destructive call | Typed name confirmation (`?confirm=<name>`) for delete, purge and move | `assertCanDestroy` |
| Read-only deployments changing state | `READ_ONLY` blocks writes and does not start the simulation | `assertWritable`, `ApplicationLifecycle` |
| Diverting messages to foreign resources | DLX and alternate-exchange targets must be modifiable when they exist; moving skips protected/external destinations | `assertCanTarget`, `MessageMover` |
| Overriding foreign broker policies | DLX refused when another policy applies | `QueueService.setDeadLetter` |
| Oversized inputs | zod limits: names ≤ 255, filters ≤ 500 chars, bursts ≤ 1000, move ≤ 10 000, import size caps; peek count clamped to 1–100 by `QueueService` | `schemas.ts`, `queue-service.ts` |
| Information leakage in errors | Unexpected errors return a generic 500; details only in server logs | `toErrorResponse()` |
| Secrets in logs | AMQP URL logged redacted; audit has no payloads or query strings | `env.ts`, `route-handler.ts` |
| Repudiation | Audit entry for every write request that reaches the route layer, including denials by profile, read-only mode or protections (401/CSRF rejections by the proxy are not audited) | `JsonAuditLog` |
| Tampering with local state | `state.json` written with mode `0600`; image runs as non-root `app` | `json-state-file.ts`, `Dockerfile` |
| Lost state | Losing `state.json` makes everything external (fail closed) | [ADR-0006](../architecture/decisions/0006-managed-resource-registry.md) |

## Authorization layers

A broker change must pass all of these, in order:

1. **Authentication** (`proxy.ts`): valid credentials when auth is configured.
2. **CSRF** (`proxy.ts`): header present on non-safe API methods.
3. **Profile** (`route()`): viewers cannot write.
4. **Global mode** (`route()` / `AccessGuard.assertWritable`): `READ_ONLY` blocks writes, except the two routes
   explicitly allowed (`PUT /api/layout`, `DELETE /api/events`), which do not touch the broker.
5. **Resource rules** (`AccessGuard`): system exchange, protected name, managed vs. external, confirmation.
6. **RabbitMQ permissions**: the configured user's tags and vhost permissions.

The browser evaluates steps 3–5 with the same functions to disable buttons, but the server never trusts it.

### Resource rules in detail (`domain/access/access-policy.ts`)

| Check (in order) | Modify | Delete |
| --- | --- | --- |
| `READ_ONLY` | denied | denied |
| System exchange (`""`, `amq.*`) | denied unless `ALLOW_UNMANAGED_WRITES` | always denied |
| Name matches `PROTECTED_RESOURCES` | denied | denied |
| External (not managed) | denied unless `ALLOW_UNMANAGED_WRITES` | denied unless `ALLOW_UNMANAGED_WRITES` |
| Typed confirmation | — | required (409 if missing) |

"Modify" covers: binding/unbinding (both ends), publishing (exchange, or queue via the default exchange),
consuming, peeking, setting/removing a DLX, creating a DLQ for it.

## Recommended deployment posture

- Always set `AUTH_USERNAME`/`AUTH_PASSWORD` or put an authenticating proxy (OAuth2 Proxy, Cloudflare Access, VPN)
  in front; terminate **TLS** at the proxy.
- Use a **least-privilege** RabbitMQ user: `monitoring` + read-only permissions with `READ_ONLY=true` for viewing;
  `management` + `policymaker` scoped to a prefix (e.g. `^demo\..*`) for creating and simulating.
- Keep `ALLOW_UNMANAGED_WRITES=false` on shared brokers and list critical names in `PROTECTED_RESOURCES`.
- Keep `DATA_DIR` on a persistent, private volume; ship stdout (audit lines) to your log platform.
- Remember that message contents (peek, event log, exports) are visible to whoever uses the dashboard.

## Rules for contributors

- Every new operation that changes the broker goes through `AccessGuard` and has tests in the style of
  `protection.test.ts`.
- Routes that change anything use a non-safe method or `route(…, { writes: true })`; use `allowInReadOnly` only for
  state that does not touch the broker.
- Destructive operations require `?confirm=<name>`.
- Validate every input with a zod schema with explicit limits.
- Never log payloads, credentials or query strings; never return internal error details.
- Changes in the security-sensitive paths listed in [Workflow](../development/workflow.md#security-sensitive-paths)
  get a security review (the `security-reviewer` agent).

## Known limitations

- Basic auth has no logout, lockout or rate limiting; rely on the proxy for those.
- Only two roles; no per-resource permissions for dashboard users.
- The CSRF defense relies on a custom header plus the absence of CORS; do not add permissive CORS headers.
- Peeking requeues messages, which changes their `redelivered` flag and possibly their order.

## Related documents

- [SECURITY.md](../../SECURITY.md)
- [Configuration](../reference/configuration.md)
- [ADR-0006: Managed-resource registry](../architecture/decisions/0006-managed-resource-registry.md)
- [ADR-0009: Basic auth with profiles](../architecture/decisions/0009-basic-auth-with-profiles.md)
- [Observability](../operations/observability.md)
