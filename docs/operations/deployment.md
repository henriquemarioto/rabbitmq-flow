---
title: Deployment
description: How to run RabbitMQ Flow with Docker Compose, the published image, Node.js or Kubernetes, and the production checklist.
audience: operators
sources:
  - Dockerfile
  - next.config.ts
  - scripts/third-party-notices.mts
  - docker-compose.yml
  - docker-compose.external.yml
  - rabbitmq/rabbitmq.conf
  - .github/workflows/release.yml
  - src/server/boot.ts
  - src/infrastructure/persistence/state-migration.ts
last_reviewed: 2026-12-10
---

# Deployment

RabbitMQ Flow ships as one container (or one Node.js process) listening on port 3000. It needs network access to
the AMQP port and Management API of the brokers it connects to, and a small persistent directory (`DATA_DIR`) for
the connection vault and its state. Run **one replica per `DATA_DIR`**
([ADR-0012](../architecture/decisions/0012-active-connection-context.md)).

## Options

| Option | Use when | Command |
| --- | --- | --- |
| Compose with a local broker | Demos, learning, local development of topologies | `docker compose up -d --build` |
| Compose against an existing broker | A team instance on a VM | `cp .env.example .env` → edit → `docker compose -f docker-compose.external.yml up -d --build` |
| Published image | Any container platform | `docker run … ghcr.io/henriquemarioto/rabbitmq-flow:<version>` |
| Node.js | No containers | `npm ci && npm run build && npm start` (variables in the environment or `.env.local`) |
| Kubernetes | Cluster deployments | See [below](#kubernetes) |

### Compose with a local broker (`docker-compose.yml`)

- `rabbitmq` service: `rabbitmq:4-management-alpine`, guest/guest, `rabbitmq/rabbitmq.conf` mounted
  (`collect_statistics_interval = 1000` so counts feel live, `loopback_users = none` so guest works over the Docker
  network), health check `rabbitmq-diagnostics -q ping`, volume `rabbitmq-data`.
- `app` service: built from the Dockerfile, waits for a healthy broker, sets `RABBITMQ_URL` (the environment
  connection, activated on the first boot) and `MANAGEMENT_UI_URL=http://localhost:15672`, volume `app-data` at
  `/app/data` (vault, generated key, state).
- All ports are bound to `127.0.0.1`: dashboard on 8080, Management UI on 15672, AMQP on 5672.
- Stop with `docker compose down` (`-v` also deletes broker data, saved connections and the saved layout). Update with
  `git pull && docker compose up -d --build`.

### Compose against an existing broker (`docker-compose.external.yml`)

Reads `.env` (`RABBITMQ_URL` is optional: without it, add connections on the home screen), keeps state in the
`app-data` volume, restarts `unless-stopped` and binds `127.0.0.1:8080`. Change the
binding to `8080:3000` only when authentication (`AUTH_*`) or an authenticating proxy is in place.

### Published image

Pushing a tag `vX.Y.Z` triggers `release.yml`, which pushes `ghcr.io/<owner>/<repo>` with tags `X.Y.Z`, `X.Y` and `latest`
for `linux/amd64` and `linux/arm64`. To build the image locally, run `docker build -t rabbitmq-flow .`.

```bash
docker run -d --name rabbitmq-flow -p 127.0.0.1:8080:3000 \
  -e RABBITMQ_URL='amqps://user:pass@rabbit.example.com/prod' \
  -e RABBITMQ_MGMT_URL='https://rabbit.example.com' \
  -e AUTH_USERNAME=admin -e AUTH_PASSWORD='change-me' \
  -e CONNECTIONS_ENCRYPTION_KEY="$(openssl rand -base64 32)" \
  -v rabbitmq-flow-data:/app/data \
  ghcr.io/henriquemarioto/rabbitmq-flow:latest
```

Generate the key once and store it (the example generates a new one on every run, which would lock connections
saved by a previous container).

## The container image

| Property | Value |
| --- | --- |
| Base | `node:22-alpine`, multi-stage (`deps` → `build` → `runtime`) |
| Output | Next.js `standalone` server (`node server.js`) plus static assets |
| License files | `/app/LICENSE` and `/app/THIRD_PARTY_NOTICES` ([License notices](#license-notices)) |
| User | Non-root `app` (owns `/app/data`) |
| Port | `3000` (`PORT`), host `0.0.0.0` |
| Volume | `/app/data` (`DATA_DIR`): vault, generated key, `app-state.json`, state per connection and vhost |
| Health check | `wget http://127.0.0.1:3000/api/health` every 30 s (start period 20 s) |
| Signals | SIGTERM/SIGINT dispose the active session (flush its state, close AMQP) and flush the audit log before exiting |

### License notices

`/app/THIRD_PARTY_NOTICES` is generated while the image is built (`scripts/third-party-notices.mts`). It lists the
production npm packages, the packages vendored inside Next.js, the fonts and the core-js polyfill, each with its
license text. Packages that ship no license file are listed as such, with the data from their `package.json`.

- The file does not cover the software of the base image (Node.js and Alpine packages).
- The published `1.0.0` image has neither file.
- `sharp` and `libvips` are left out of the image, so Next.js image optimization is disabled; the app does not use it.

To read it: `docker run --rm --entrypoint cat <image> /app/THIRD_PARTY_NOTICES`.

## Kubernetes

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: rabbitmq-flow }
spec:
  replicas: 1                      # never more than one per DATA_DIR
  strategy: { type: Recreate }     # avoid two pods sharing the volume during rollout
  selector: { matchLabels: { app: rabbitmq-flow } }
  template:
    metadata: { labels: { app: rabbitmq-flow } }
    spec:
      # If the volume is not writable, set securityContext.fsGroup to the gid of the image's "app" group
      # (`docker run --rm --entrypoint id <image> app`).
      containers:
        - name: app
          image: ghcr.io/henriquemarioto/rabbitmq-flow:X.Y.Z   # a released tag
          ports: [{ containerPort: 3000 }]
          envFrom: [{ secretRef: { name: rabbitmq-flow-env } }]
          volumeMounts: [{ name: data, mountPath: /app/data }]
          livenessProbe:
            httpGet: { path: /api/health, port: 3000 }
          readinessProbe:
            httpGet: { path: /api/ready, port: 3000 }
            periodSeconds: 10
      volumes:
        - name: data
          persistentVolumeClaim: { claimName: rabbitmq-flow-data }
```

Keep credentials and `CONNECTIONS_ENCRYPTION_KEY` in a Secret, expose the Service only through an Ingress with TLS
and authentication. `/api/ready` returns 200 without an active connection (the pod can serve the home screen) and
503 while the active connection's AMQP or Management API is down.

## Migrating from pre-1.0 development builds

Version 1.0.0 is the first release. Development builds made before it (from the repository, never tagged or
published) worked on a single vhost and differ in two ways:

- They fell back to `amqp://guest:guest@localhost:5672` when `RABBITMQ_URL` was unset; now an unset `RABBITMQ_URL`
  means no environment connection, so set it to keep one
  ([Configuration](../reference/configuration.md#rabbitmq_url-has-no-default)).
- They kept their state in `DATA_DIR/state.json`. On the first start with `RABBITMQ_URL` set, that file is moved
  once to `DATA_DIR/state/env/<hash>.json` (not overwritten if present), so producers, consumers, layout and the managed
  registry of the environment connection are kept.

The environment connection always opens on the vhost configured in `.env` after a restart.

## RabbitMQ permissions

Each connection (environment or saved) uses its own RabbitMQ user:

| Use | User tags | Vhost permissions (configure / write / read) |
| --- | --- | --- |
| View only (`READ_ONLY=true`) | `monitoring` | `^$` / `^$` / `.*` |
| Create and simulate (default) | `management`, `policymaker` | `.*` / `.*` / `.*`, or restricted to a prefix such as `^demo\..*` |

`policymaker` is required to set DLX policies; `monitoring` (or `administrator`) is required to see other users'
connections and for the node and connection checks of the health panel. Listing vhosts in the connection form shows
only the vhosts the user can access.

## Production checklist

- [ ] Authentication (`AUTH_*`) or an authenticating proxy; TLS terminated in front.
- [ ] Least-privilege RabbitMQ user; `READ_ONLY=true` if the purpose is observation.
- [ ] `ALLOW_UNMANAGED_WRITES=false` (default) and critical names in `PROTECTED_RESOURCES`.
- [ ] Persistent volume at `/app/data`; exactly one replica per volume.
- [ ] `CONNECTIONS_ENCRYPTION_KEY` set from a secret (and backed up), or the generated `connections.key` backed up
      with the volume.
- [ ] `ALLOW_CONNECTION_MANAGEMENT=false` if the server must only reach the environment connection.
- [ ] Liveness on `/api/health`, readiness on `/api/ready`.
- [ ] Stdout collected (audit lines) and/or `AUDIT_LOG_FILE` on the volume.
- [ ] `VISIBLE_RESOURCES` / `MAX_CANVAS_RESOURCES` tuned for large vhosts.
- [ ] `RABBITMQ_HEARTBEAT` kept (default 30 s) when a load balancer sits between app and broker.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Process exits with `Invalid configuration: …` | A variable failed validation; see [Configuration](../reference/configuration.md) |
| The app opens on the home screen with no connection | `RABBITMQ_URL` is not set (no default any more), or the last connection was deactivated |
| Home screen says the saved connections are locked | The vault cannot be decrypted with the current key (`CONNECTIONS_ENCRYPTION_KEY` changed, or `connections.key` lost); restore the key — the vault is never overwritten |
| Warning `Connections key generated at DATA_DIR/connections.key` | No `CONNECTIONS_ENCRYPTION_KEY`; acceptable locally, set it on servers |
| Writes fail with "The active connection … changed" | Another tab or user switched the connection or vhost, or the active connection was edited; reload |
| Log repeats `Waiting for RabbitMQ at …` | AMQP unreachable or credentials wrong; the app keeps retrying every 2 s |
| `/api/ready` returns 503 with `management: false` | Wrong `RABBITMQ_MGMT_URL`, plugin disabled, or the user lacks a management tag |
| 502 errors in the UI | Management API errors (5xx, timeout, or 401 for the dashboard's own credentials) |
| Everything shows as *external* after a redeploy | `DATA_DIR` was not persisted; the registry was lost (safe, but resources are now read-only) |
| Connection test fails with `missingMonitoringTag` warning | The user lacks the `monitoring` tag: health and application data will be limited |
| No *Application* nodes | The Management user lacks the `monitoring` tag |
| Counts lag on external queues | Broker statistics interval (`collect_statistics_interval`, default 5 s) |

## Related documents

- [Configuration](../reference/configuration.md)
- [Security model](../security/security-model.md)
- [Observability](observability.md)
- [CI/CD](ci-cd.md)
