# RabbitMQ Flow 🐇

**English** · [Português](README.pt-BR.md)

A **local RabbitMQ management tool with a playground**. Save connections to your brokers (stored encrypted), open one and work on its vhost as an interactive canvas: inspect and change **exchanges, queues, bindings and DLX/DLQ**, test where a message would be routed, browse and republish messages, check the broker's health and compare environments. A **Playground** section adds simulated producers and consumers and ready-made scenarios to learn and demonstrate how RabbitMQ works.

![stack](https://img.shields.io/badge/stack-Next.js%2016%20%2B%20TypeScript%20%2B%20RabbitMQ-ff7a1a) ![license](https://img.shields.io/badge/license-MIT-blue)

![Loading a dead-letter scenario, watching messages flow and moving the dead letters back](docs/images/demo.gif)

## Quick start (local broker)

```bash
# requires git and Docker (with Compose)
git clone https://github.com/henriquemarioto/rabbitmq-flow.git
cd rabbitmq-flow
docker compose up -d --build
```

| Service             | URL                                  |
| ------------------- | ------------------------------------ |
| Dashboard           | http://localhost:8080                |
| RabbitMQ Management | http://localhost:15672 (guest/guest) |
| AMQP                | amqp://guest:guest@localhost:5672    |

The dashboard opens on the **connections home screen**. The local broker is already there as the *Environment (.env)* connection (set by `RABBITMQ_URL` in `docker-compose.yml`) and is opened on the first start; click **Open** to go to the canvas, or **New connection** to add another broker.

To stop it: `docker compose down` (add `-v` to delete the broker data, the saved connections and the saved layout). Ports are bound to `127.0.0.1`. To update: `git pull && docker compose up -d --build`.

## Screenshots

| Live topology, with alerts and real applications | DLQ inspector |
| --- | --- |
| ![Canvas](docs/images/canvas.png) | ![Inspector](docs/images/inspector.png) |
| **Moving dead letters back** | **Alerts, one click away from each queue** |
| ![Move messages](docs/images/move-messages.png) | ![Alerts](docs/images/alerts.png) |

## Features

How each feature behaves, with its limits: [docs/product/features.md](docs/product/features.md).

- **Connection manager:** saved connections in an encrypted vault, environment tag (`dev`/`staging`/`prod`), per-connection protections and TLS, one active connection at a time with a vhost picker.
- **Live canvas** of exchanges, queues, bindings and dead-letter exchanges; create, connect and remove them by dragging.
- **Inspector** with queue history, drain estimate and diagnosis, a **message browser** (search, group dead letters, NDJSON download, edit and republish) and **DLQ reprocessing** (move messages back where they died).
- **Tools:** routing tester, broker health panel, environment diff, `definitions.json` export and declaration code for a queue or exchange (Node.js, Python, Java, Go, .NET).
- **Alerts** on queues (with optional browser notifications) and **real applications** shown as read-only nodes.
- **Export / import** of the visible topology, search by name or glob, a command palette (`Ctrl+K`) and an English/Portuguese interface.
- **Playground:** simulated producers and consumers (rates, failure rate, requeue) and additive [ready-made scenarios](docs/product/scenarios.md).

## Using an existing RabbitMQ

Works with any RabbitMQ 3.12+ / 4.x with the **management** plugin enabled (self-hosted, Kubernetes, CloudAMQP, Amazon MQ…). Point the dashboard at it in one of two ways:

- **In the UI:** on the home screen, **New connection** → paste an AMQP URL → **Test connection** → **Save** → **Open**.
- **In `.env`:** set `RABBITMQ_URL` to get a read-only *Environment (.env)* connection on the home screen.

```bash
cp .env.example .env      # edit: RABBITMQ_URL (optional), AUTH_*, CONNECTIONS_ENCRYPTION_KEY, protections
docker compose -f docker-compose.external.yml up -d --build
# without Docker (Node 22+), variables in the environment or in .env.local:
npm ci && npm run build && npm start
```

`RABBITMQ_URL` has no default: without it the app starts on the home screen with no active connection ([details](docs/reference/configuration.md#rabbitmq_url-has-no-default)). Main variables: `RABBITMQ_URL` (environment connection), `AUTH_USERNAME`/`AUTH_PASSWORD` (dashboard login), `CONNECTIONS_ENCRYPTION_KEY` (vault key), `READ_ONLY` (view only) and `DATA_DIR` (local state). Every variable, with defaults and validation: [docs/reference/configuration.md](docs/reference/configuration.md).

## Safety

Designed to be pointed at a production broker without deleting what it shouldn't ([security model](docs/security/security-model.md)):

- Resources the app did not create are **read-only by default**, and **protected names** are never changed.
- Deleting, purging and moving messages require **typing the resource name**, enforced by the server too.
- **Read-only mode** per connection (`prod` connections start read-only) or globally, plus an **admin/viewer** login.
- **CSRF and clickjacking protection**; writes are bound to the connection you are looking at; saved passwords are write-only.

## Running in production

Checklist, Kubernetes example and RabbitMQ permissions: [docs/operations/deployment.md](docs/operations/deployment.md); probes and audit: [docs/operations/observability.md](docs/operations/observability.md).

- Enable **authentication** (`AUTH_*` or an SSO proxy) and terminate **HTTPS** at a reverse proxy.
- Run **one replica** per `DATA_DIR`, on a **persistent volume** at `/app/data`.
- Set **`CONNECTIONS_ENCRYPTION_KEY`** from a secret and keep it.
- Use **`/api/health`** (liveness) and **`/api/ready`** (readiness) as probes; ship stdout to keep the audit log.

## Local development

```bash
docker compose up -d rabbitmq
cp .env.example .env.local   # optional: sets RABBITMQ_URL to the local broker
npm install
npm run dev                   # http://localhost:3000 (home screen; the canvas is at /canvas)
```

Commands, layout and tests: [Getting started](docs/development/getting-started.md) and [Testing](docs/development/testing.md).

## Architecture

A single **Next.js 16 (App Router) + strict TypeScript** app serves the UI and the API (Route Handlers). The code follows **Clean Architecture**, and the process holds **one active connection session** that is rebuilt on every activation. See the [architecture overview](docs/architecture/overview.md).

## Documentation

| Area | Start here ([full index](docs/README.md)) |
| --- | --- |
| Product | [Overview](docs/product/overview.md) · [Features](docs/product/features.md) · [Scenarios](docs/product/scenarios.md) |
| Architecture | [Overview](docs/architecture/overview.md) · [Decisions (ADRs)](docs/architecture/decisions/README.md) |
| Reference | [HTTP API](docs/reference/api.md) · [Configuration](docs/reference/configuration.md) · [Data model](docs/reference/data-model.md) |
| Operations | [Security model](docs/security/security-model.md) · [Deployment](docs/operations/deployment.md) · [Observability](docs/operations/observability.md) |
| Development | [Getting started](docs/development/getting-started.md) · [Testing](docs/development/testing.md) · [Workflow](docs/development/workflow.md) |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Release notes: [CHANGELOG.md](CHANGELOG.md). To report vulnerabilities, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
