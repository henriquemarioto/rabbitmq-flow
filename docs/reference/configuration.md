---
title: Configuration
description: Every environment variable read by RabbitMQ Flow, with default, validation rules, derivation logic and examples.
audience: operators
sources:
  - src/infrastructure/config/env.ts
  - src/server/http/request-guard.ts
  - .env.example
  - e2e/support/env.ts
  - scripts/capture-media.mts
  - src/domain/connections/amqp-url.ts
  - src/infrastructure/connections/vault-key.ts
  - src/server/boot.ts
last_reviewed: 2026-12-08
---

# Configuration

RabbitMQ Flow is configured through environment variables (or `.env.local` for `npm run dev`, `.env` for
`docker-compose.external.yml`); saved connections are managed in the UI and stored in the encrypted vault. They are validated once at startup by `loadConfig()`
(`src/infrastructure/config/env.ts`); an invalid value stops the process with `Invalid configuration: …`.
`.env.example` is a commented starting point. This page is the single source of truth for the variables.

## Environment connection

These variables define the optional **environment connection** (id `env`, name *Environment (.env)*), shown first
on the home screen and read-only there. Saved connections are added in the UI instead
([Features – F-29](../product/features.md#f-29-connection-manager)).

| Variable | Default | Validation | Description |
| --- | --- | --- | --- |
| `RABBITMQ_URL` | — (no environment connection) | Valid URL, scheme `amqp` or `amqps`, with host | Source of truth for host, port, user, password and vhost. URL-encode special characters in the password; vhost `/` is `%2F` (or omit it). Without it the app starts on the home screen. |
| `RABBITMQ_VHOST` | URL vhost, else `/` | Must equal the URL vhost when the URL has a vhost other than `/` | Alternative to putting the vhost in the URL. |
| `RABBITMQ_MGMT_URL` | `http://<host>:15672`, or `https://<host>:15671` with `amqps` | Valid URL; trailing `/` removed | Management HTTP API base. May include a path prefix (`https://host/rabbitmq`). Managed services are usually `https://<host>`. |
| `RABBITMQ_USER` / `RABBITMQ_PASS` | Credentials of `RABBITMQ_URL` (or `guest`) | — | Separate credentials for the Management API (environment connection only). |
| `MANAGEMENT_UI_URL` | — (button hidden) | Valid URL | "Management UI" link in the top bar for the environment connection; must be reachable from the **browser**. Saved connections link to their own Management URL. |

`RABBITMQ_VHOST`, `RABBITMQ_MGMT_URL`, `RABBITMQ_USER`, `RABBITMQ_PASS` and `MANAGEMENT_UI_URL` are ignored, with a
startup warning, when `RABBITMQ_URL` is not set.

### Derivation rules

1. Parse `RABBITMQ_URL`; resolve the vhost (`RABBITMQ_VHOST` wins; a URL vhost other than `/` that differs from it
   is an error).
2. Credentials come from the URL (decoded), falling back to `guest/guest`; the Management API uses them unless
   `RABBITMQ_USER`/`RABBITMQ_PASS` are set.
3. The Management URL defaults to the AMQP host with port 15672 (`http`) or 15671 (`https` when `amqps`).
4. The AMQP URL is rebuilt from the parsed parts with the vhost explicit; its query parameters are kept. A
   `?heartbeat=` in the URL wins; without it, `RABBITMQ_HEARTBEAT` applies.
5. The URL is logged with the password replaced by `***`.

### Breaking change: `RABBITMQ_URL` has no default

Earlier versions used `amqp://guest:guest@localhost:5672` when `RABBITMQ_URL` was unset. Now an unset
`RABBITMQ_URL` means *no environment connection*: the app starts on the home screen with no active connection
(`/api/ready` answers 200 with `connection: false`).

To keep the previous behavior:

1. Set `RABBITMQ_URL=amqp://guest:guest@localhost:5672/%2F` (as `.env.example` and `docker-compose.yml` do), **or**
   add the broker as a saved connection on the home screen.
2. Existing state is kept: on the first start, `DATA_DIR/state.json` is moved once to the environment
   connection's state file (`DATA_DIR/state/env/<hash>.json`); nothing is overwritten if that file already exists.
3. The first boot activates the environment connection automatically; afterwards the last active connection and
   vhost are restored.

## Every connection

These apply to the environment connection and to saved connections.

| Variable | Default | Validation | Description |
| --- | --- | --- | --- |
| `RABBITMQ_HEARTBEAT` | `30` | Integer 0–600 | AMQP heartbeat in seconds (the environment URL's `?heartbeat=` wins). `0` disables. |
| `RABBITMQ_CONNECTION_NAME` | `rabbitmq-flow` | Non-empty | `connection_name` shown in RabbitMQ; also used to exclude the dashboard's own connection from *Applications*. Connection tests use `rabbitmq-flow (connection test)`. |
| `RABBITMQ_MGMT_TIMEOUT_MS` | `10000` | Integer 1000–120000 | Timeout of each Management API call (connection tests use a fixed 5 s). |
| `RABBITMQ_MGMT_CACHE_MS` | `1000` | Integer 0–60000 | How long Management listings are shared between requests/tabs. Writes invalidate it. `0` disables. The environment diff never caches. |

## Saved connections

| Variable | Default | Validation | Description |
| --- | --- | --- | --- |
| `CONNECTIONS_ENCRYPTION_KEY` | — (key generated in `DATA_DIR/connections.key`) | 32 bytes: 64 hex characters or base64 (standard or URL-safe), e.g. `openssl rand -base64 32` | Key of the encrypted vault ([ADR-0011](../architecture/decisions/0011-encrypted-connection-vault.md)). Without it a key is generated once (mode `0600`) and the app warns in the log, on the home screen and in `/api/health` (`vaultKeyGenerated`). Set it on servers and keep it: with another key the saved connections cannot be read (the vault is locked, never overwritten). The value is never logged or echoed in errors. |
| `ALLOW_CONNECTION_MANAGEMENT` | `true` | Boolean* | `false` hides saved connections and refuses creating, editing, deleting and testing them: only the environment connection can be used. Use it to lock a server deployment to one broker. |

## Display (large vhosts)

| Variable | Default | Validation | Description |
| --- | --- | --- | --- |
| `VISIBLE_RESOURCES` | — (everything) | Comma/newline-separated globs (`*`, `?`) | Only matching queues/exchanges appear anywhere in the dashboard. |
| `MAX_CANVAS_RESOURCES` | `300` | Integer 10–5000 | Max queues + exchanges on the canvas; above it the view is truncated (managed and fuller queues first) and the UI asks to refine the filter. Export ignores it. |

## Protections

These are **global**: they apply to every connection on top of each connection's own protections
([Features – F-30](../product/features.md#f-30-environment-tag-and-per-connection-protections)).

| Variable | Default | Validation | Description |
| --- | --- | --- | --- |
| `READ_ONLY` | `false` | Boolean* | Makes every connection read-only: blocks every broker change and does not run the simulation. Layout saving, clearing the log and managing connections still work for admins. |
| `ALLOW_UNMANAGED_WRITES` | `false` | Boolean* | Default of *allow changes to unmanaged resources* for the environment connection and for new saved connections (each saved connection keeps its own setting). Allows changing/deleting/consuming/publishing to resources the app did not create (still with typed confirmation). Logs a warning at startup (unless `READ_ONLY`). |
| `PROTECTED_RESOURCES` | — | Comma/newline-separated globs | Names that can never be changed or deleted, even with `ALLOW_UNMANAGED_WRITES`; added to every connection's own list. |

\* Booleans accept `1/true/yes/on` and `0/false/no/off` (case-insensitive); empty means the default; anything else
is an error.

## Dashboard access

| Variable | Default | Validation | Description |
| --- | --- | --- | --- |
| `AUTH_USERNAME` / `AUTH_PASSWORD` | — (no auth) | Both or neither | Enables HTTP Basic for UI and API (except `/api/health`, `/api/ready`): **admin** profile. |
| `AUTH_VIEWER_USERNAME` / `AUTH_VIEWER_PASSWORD` | — | Both or neither; requires the admin pair; username must differ from admin's | **Viewer** profile: read-only. |

Values are trimmed. The proxy reads these variables directly from the environment on each request; the full
validation happens at boot.

## Audit and state

| Variable | Default | Validation | Description |
| --- | --- | --- | --- |
| `AUDIT_LOG_FILE` | — | Path (resolved to absolute) | Also append audit JSON lines to this file (directories are created). Stdout always receives them. |
| `DATA_DIR` | `data` (`./data`); `/app/data` in Docker | Path (resolved to absolute) | Holds the connection vault and its generated key, `app-state.json` and one state file per connection and vhost (producers, consumers, layout, managed-resource registry); see [Data model](data-model.md#data_dir-layout). Use a persistent, private volume and one process per directory. |

## Runtime variables set by the platform

| Variable | Where | Meaning |
| --- | --- | --- |
| `PORT`, `HOSTNAME` | Dockerfile (`3000`, `0.0.0.0`) | Listening address of the standalone server |
| `NODE_ENV` | Dockerfile (`production`) | Next.js mode |
| `NEXT_TELEMETRY_DISABLED` | Dockerfile (`1`) | Disables Next.js telemetry |
| `BUILD_STANDALONE` | Dockerfile build stage (`1`) | Enables `output: 'standalone'` in `next.config.ts` |

## Test and tooling variables

| Variable | Default | Used by |
| --- | --- | --- |
| `E2E_RABBITMQ_URL`, `E2E_RABBITMQ_MGMT_URL`, `E2E_RABBITMQ_USER`, `E2E_RABBITMQ_PASS` | local guest broker | Playwright (`e2e/support/env.ts`) |
| `E2E_PORT`, `E2E_VHOST` | `3210`, `flow-e2e` | Playwright |
| `E2E_BROKER_USER_PASSWORD` | random per run | Password of the temporary RabbitMQ user `flow-e2e-user` created by the E2E setup |
| `MEDIA_PORT`, `MEDIA_RABBITMQ_URL`, `MEDIA_RABBITMQ_MGMT_URL`, `MEDIA_RABBITMQ_USER`, `MEDIA_RABBITMQ_PASS` | `3211`, local guest broker | `npm run media` |

## Examples

**Local demo** with `docker compose up -d rabbitmq`: either add the broker on the home screen
(`amqp://guest:guest@localhost:5672`), or start from `.env.example`, which sets:

```dotenv
RABBITMQ_URL=amqp://guest:guest@localhost:5672/%2F
```

**Server locked to one broker, with a fixed vault key:**

```dotenv
RABBITMQ_URL=amqps://flow:s3cr%40t@rabbit.example.com/sandbox
CONNECTIONS_ENCRYPTION_KEY=<output of openssl rand -base64 32>
ALLOW_CONNECTION_MANAGEMENT=false
AUTH_USERNAME=admin
AUTH_PASSWORD=change-me
```

**Read-only view of production:**

```dotenv
RABBITMQ_URL=amqps://monitor:s3cr%40t@rabbit.example.com/prod
RABBITMQ_MGMT_URL=https://rabbit.example.com
READ_ONLY=true
AUTH_USERNAME=admin
AUTH_PASSWORD=change-me
VISIBLE_RESOURCES=orders.*,payments.*
```

**Shared sandbox with protections:**

```dotenv
RABBITMQ_URL=amqp://flow:flow@rabbitmq:5672/sandbox
PROTECTED_RESOURCES=audit,payments.*
AUTH_USERNAME=admin
AUTH_PASSWORD=change-me
AUTH_VIEWER_USERNAME=viewer
AUTH_VIEWER_PASSWORD=change-me-too
AUDIT_LOG_FILE=/app/data/audit.jsonl
```

## Related documents

- [Security model](../security/security-model.md)
- [Deployment](../operations/deployment.md)
- [Observability](../operations/observability.md)
