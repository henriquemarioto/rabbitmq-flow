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
  - src/application/connections/connection-service.ts
  - src/infrastructure/connections
  - src/infrastructure/rabbitmq/http-transport.ts
  - src/domain/connections/amqp-url.ts
  - src/shared/api/schemas.ts
  - src/application/broker/broker-reset.ts
last_reviewed: 2026-12-09
---

# Security model

RabbitMQ Flow stores RabbitMQ credentials for several brokers and can change them, so it is designed to be **safe
by default**: it keeps passwords encrypted and write-only, refuses to touch what it did not create, binds every
write to the connection the user is looking at, requires explicit confirmation for destructive actions and records
every change. It is **not** designed to be exposed to the internet without authentication and TLS. How to report a
vulnerability is described in [SECURITY.md](../../SECURITY.md).

## Assets

| Asset | Why it matters |
| --- | --- |
| Broker data (messages) | Can be lost (purge, delete, consume, move) or leaked (peek, event log, export) |
| Broker topology | Deleting/altering queues, bindings or policies breaks other applications |
| RabbitMQ credentials | Environment connection in env vars; saved connections in the vault; grant whatever each RabbitMQ user may do |
| Connection vault and key | `DATA_DIR/connections.vault.json` and (by default) `DATA_DIR/connections.key`; together they reveal every saved password |
| Dashboard credentials | Admin/viewer Basic credentials |
| State files (`DATA_DIR/state/…`) | Decide which resources are "managed" (writable) per connection and vhost |
| `app-state.json` | Decides which connection is restored as active on boot |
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
| Viewer changes something | Every write (including peek, layout, clearing the log, connection management and activation) denied to viewers | `route()`, `appRoute()` |
| Viewer reads cluster data or other brokers | Health panel, definitions export and environment diff are admin-only (`adminOnly`); saved connections' endpoints are `null` for viewers | `route-handler.ts`, `ConnectionService.list` |
| Write lands on the wrong broker (another tab switched connection or vhost, or the active connection was edited) | Broker writes must carry `X-Connection-Id`, `X-Connection-Vhost` and the session epoch `X-Connection-Session`; any mismatch → 409 `CONNECTION_CHANGED`, the UI reloads and names the active connection | `assertSameConnection`, `http-client.ts` |
| Saved passwords leak through the API | Passwords and CA PEMs never returned (`hasPassword`, `endpoint.tls.hasCa`); summaries built from an explicit field list; form password field is `new-password` | `ConnectionService.summarize`, `secrets.test.ts` |
| Saved password sent to an attacker-chosen server | Without a new password, the saved one is used only for the same scheme, host, port and Management URL, and only with TLS as strict as saved (enabling *skip verification* or changing the CA requires the password; removing the CA does not) | `assertSameEndpoint` |
| Vault file stolen or tampered | AES-256-GCM with a random IV per write and an authenticated envelope; a wrong key or modified file locks the vault, which is never overwritten | `vault-cipher.ts`, `EncryptedConnectionVault` |
| Key file overwritten or exposed | Generated once with an exclusive temporary file (`0600`), `fsync` and `link` (never replaces an existing key); warning when its permissions are wider than `0600`; startup, home-screen and `/api/health` warning to set `CONNECTIONS_ENCRYPTION_KEY` on servers; the env key is never logged or echoed in errors | `vault-key.ts`, `env.ts`, `boot.ts` |
| Path traversal through connection ids | Ids match `^[A-Za-z0-9_-]{1,64}$` (schemas, vault, app state, state paths); state files are named by a hash of the vhost | `schemas.ts`, `state-paths.ts` |
| Injection through connection fields | Host is a hostname or bracketed IPv6 only; Management URL is http(s) without credentials, query or fragment; PEM ≤ 64 KB; patterns ≤ 50 | `schemas.ts` |
| Unbounded responses or redirects from a Management URL | Redirects never followed (the `Authorization` header is not re-sent); responses above 16 MB aborted; timeouts | `http-transport.ts` |
| Broker impersonation with *skip verification* | Off by default, shown with a red warning in the form; only for test environments | `connection-form-dialog.tsx` |
| Server locked to one broker | `ALLOW_CONNECTION_MANAGEMENT=false` hides saved connections and refuses managing and testing them | `ConnectionService` |
| Damage to resources the app did not create | External resources read-only unless `ALLOW_UNMANAGED_WRITES`; creating an existing name refused; *Clear what I created* deletes only managed, non-protected resources; ready-made scenarios never delete anything | `access-policy.ts`, `AccessGuard.beforeCreate`, `BrokerReset` |
| Damage to critical resources | `PROTECTED_RESOURCES` globs never writable; system exchanges never deleted | `modifyDenial`, `deleteDenial` |
| Accidental destructive call | Typed name confirmation (`?confirm=<name>`) for delete, purge and move | `assertCanDestroy` |
| Read-only deployments changing state | `READ_ONLY` blocks writes and does not start the simulation | `assertWritable`, `ApplicationLifecycle` |
| Diverting messages to foreign resources | DLX and alternate-exchange targets must be modifiable when they exist; moving skips protected/external destinations | `assertCanTarget`, `MessageMover` |
| Overriding foreign broker policies | DLX refused when another policy applies | `QueueService.setDeadLetter` |
| Oversized inputs | zod limits: names ≤ 255, filters ≤ 500 chars, bursts ≤ 1000, move ≤ 10 000, import size caps, peek count 1–100, routing headers ≤ 4096 chars / 50 keys | `schemas.ts` |
| Information leakage in errors | Unexpected errors return a generic 500; details only in server logs | `toErrorResponse()` |
| Secrets in logs and errors | URLs are redacted (`redactCredentials`) in logs, startup lines, AMQP retry messages, 500 stack traces, activation errors and connection-test details (the typed password is also removed literally); audit has no payloads, bodies or query strings | `amqp-url.ts`, `route-handler.ts`, `ConnectionService` |
| Repudiation | Audit entry for every write request that reaches the route layer, including denials by profile, read-only mode or protections, with the active connection and vhost; the environment diff is audited with the compared connection and vhost (401/CSRF rejections by the proxy are not audited) | `JsonAuditLog` |
| Tampering with local state | Every file in `DATA_DIR` written atomically with mode `0600` (directories `0700`); image runs as non-root `app` | `atomic-write.ts`, `Dockerfile` |
| Lost state | Losing a state file makes everything external for that connection and vhost (fail closed); losing the vault key locks saved connections | [ADR-0006](../architecture/decisions/0006-managed-resource-registry.md), [ADR-0011](../architecture/decisions/0011-encrypted-connection-vault.md) |

## Authorization layers

A broker change must pass all of these, in order:

1. **Authentication** (`proxy.ts`): valid credentials when auth is configured.
2. **CSRF** (`proxy.ts` / `route()`): header present on non-safe API methods and on admin-only or audited reads.
3. **Profile** (`route()`): viewers cannot write.
4. **Active connection and binding** (`route()`): a session exists, and the write names its connection, vhost and
   epoch.
5. **Read-only mode** (`route()` / `AccessGuard.assertWritable`): the session's effective read-only (global
   `READ_ONLY` or the connection's setting) blocks writes, except the routes explicitly allowed
   (`PUT /api/layout`, `DELETE /api/events`), which do not touch the broker.
6. **Resource rules** (`AccessGuard`): system exchange, protected name (global ∪ connection), managed vs. external,
   confirmation.
7. **RabbitMQ permissions**: the connection user's tags and vhost permissions.

The browser evaluates steps 3, 5 and 6 with the same functions to disable buttons, but the server never trusts it.
Connection-management routes (`appRoute()`) go through steps 1–3 only: they do not touch the active broker.

### Resource rules in detail (`domain/access/access-policy.ts`)

| Check (in order) | Modify | Delete |
| --- | --- | --- |
| Read-only (global or connection) | denied | denied |
| System exchange (`""`, `amq.*`) | denied unless `ALLOW_UNMANAGED_WRITES` | always denied |
| Name matches a protected glob (`PROTECTED_RESOURCES` or the connection's list) | denied | denied |
| External (not managed) | denied unless unmanaged writes are allowed for the connection | denied unless unmanaged writes are allowed for the connection |
| Typed confirmation | — | required (409 if missing) |

"Modify" covers: binding/unbinding (both ends), publishing (exchange, or queue via the default exchange),
consuming, peeking, setting/removing a DLX, creating a DLQ for it. Republishing from the message browser uses the
publish endpoints, so the same rules apply.

## Connections and secrets

- **Storage**: saved connections are encrypted at rest ([ADR-0011](../architecture/decisions/0011-encrypted-connection-vault.md)).
  The environment connection's password stays in the process environment. Secrets live only in the vault, the
  `ConnectionService` and the active `ConnectionSession`.
- **Exposure**: `GET /api/connections` is readable by every authenticated profile, but the endpoint of each
  connection (`endpoint`: scheme, host, port, username, Management URL and TLS flags) is only returned to admins
  (and to everyone when auth is disabled, since that is the admin profile). Viewers get `endpoint: null` and see
  only name, environment, vhost, protections, last use and whether it is active; the decision is taken in
  `ConnectionService.list` from the session role. Passwords and the CA PEM are never returned to anyone.
  `GET /api/health` is public and exposes only `connected` and the `vaultKeyGenerated` warning, no names or hosts.
- **Accepted residual exposure**: viewers who open the canvas still see the *active* connection's Management UI
  URL (`settings.managementUiUrl` in `GET /api/topology`, used by the top bar button), the broker node name
  (`node` in `GET /api/overview`) and the AMQP usernames and source hosts of the client applications connected to
  the active broker (`GET /api/topology?clients=1`). This is limited to the active broker; other saved connections
  are never revealed.
- **Credentials per connection**: vault connections use one username and password for AMQP and the Management API.
- **Protections per connection**: new `prod` connections are read-only by default; global `READ_ONLY` overrides
  every connection; `PROTECTED_RESOURCES` is added to each connection's patterns.
- **Editing the active connection** recreates its session with a new epoch: open tabs are refused on their next
  write and reload with a notice.
- **Environment diff**: decrypts another saved connection's credentials server-side to read its topology through
  the Management API only (no AMQP, no activation, read-only). Admin-only and audited with both connections.
- **Message contents**: peek, the message browser and its NDJSON export (built in the browser), the event log and
  exports show message data to whoever uses the dashboard.

## Recommended deployment posture

- Always set `AUTH_USERNAME`/`AUTH_PASSWORD` or put an authenticating proxy (OAuth2 Proxy, Cloudflare Access, VPN)
  in front; terminate **TLS** at the proxy.
- Use a **least-privilege** RabbitMQ user: `monitoring` + read-only permissions with `READ_ONLY=true` for viewing;
  `management` + `policymaker` scoped to a prefix (e.g. `^demo\..*`) for creating and simulating.
- Keep `ALLOW_UNMANAGED_WRITES=false` on shared brokers and list critical names in `PROTECTED_RESOURCES`.
- Set `CONNECTIONS_ENCRYPTION_KEY` from a secret store on servers (otherwise the key file sits next to the vault),
  and back it up with the volume.
- Use `ALLOW_CONNECTION_MANAGEMENT=false` on shared servers that should only reach the environment connection.
- Keep `DATA_DIR` on a persistent, private volume used by one process; ship stdout (audit lines) to your log
  platform.
- Leave *skip verification* off outside test environments; prefer adding the CA certificate.
- Remember that message contents (peek, event log, exports) are visible to whoever uses the dashboard.

## Rules for contributors

- Every new operation that changes the broker goes through `AccessGuard` and has tests in the style of
  `protection.test.ts`.
- Routes that change anything use a non-safe method or `route(…, { writes: true })`; use `allowInReadOnly` only for
  state that does not touch the broker. Reads of cluster data or other connections use `adminOnly` (and `audit`
  when they use stored credentials).
- Never return a password or CA PEM; build DTOs from explicit field lists; pass error text through
  `redactCredentials`.
- Listings must respect `VISIBLE_RESOURCES` (`visible-resources.ts`).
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
- **Connection test and vhost listing are network probes (SSRF).** An admin can make the server open TCP and HTTP
  connections to any host and port (for example to scan an internal network); they are admin-only, audited (path
  only), limited to 5 s and never follow redirects. Use `ALLOW_CONNECTION_MANAGEMENT=false` where this matters.
- The vault key is stored next to the vault unless `CONNECTIONS_ENCRYPTION_KEY` is set; there is no key rotation.
- The active connection is process-wide: an admin switching it affects every user and tab.
- Browser notifications show queue and connection names outside the browser (for example on a lock screen).
- Viewers can read the active connection's Management UI URL (`GET /api/topology`) and broker node name
  (`GET /api/overview`); hosts and usernames of the other saved connections stay admin-only.

## Related documents

- [SECURITY.md](../../SECURITY.md)
- [Configuration](../reference/configuration.md)
- [ADR-0006: Managed-resource registry](../architecture/decisions/0006-managed-resource-registry.md)
- [ADR-0009: Basic auth with profiles](../architecture/decisions/0009-basic-auth-with-profiles.md)
- [ADR-0011: Encrypted connection vault](../architecture/decisions/0011-encrypted-connection-vault.md)
- [ADR-0012: Active connection context](../architecture/decisions/0012-active-connection-context.md)
- [Observability](../operations/observability.md)
