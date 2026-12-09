# RabbitMQ Flow 🐇

**English** · [Português](README.pt-BR.md)

A **local RabbitMQ management tool with a playground**. Save connections to your brokers (stored encrypted), open one and work on its vhost as an interactive canvas: inspect and change **exchanges, queues, bindings and DLX/DLQ**, test where a message would be routed, browse and republish messages, check the broker's health and compare environments. A **Playground** section adds simulated producers and consumers and ready-made scenarios to learn and demonstrate how RabbitMQ works.

![stack](https://img.shields.io/badge/stack-Next.js%2016%20%2B%20TypeScript%20%2B%20RabbitMQ-ff7a1a) ![license](https://img.shields.io/badge/license-MIT-blue)

![Loading a dead-letter scenario, watching messages flow and moving the dead letters back](docs/images/demo.gif)

## Quick start (local broker)

Requirements: git and Docker (with Compose).

```bash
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

To stop it: `docker compose down` (add `-v` to delete the broker data, the saved connections and the saved layout). Ports are bound to `127.0.0.1`.

To update: `git pull && docker compose up -d --build`.

## Screenshots

| Live topology, with alerts and real applications | DLQ inspector |
| --- | --- |
| ![Canvas](docs/images/canvas.png) | ![Inspector](docs/images/inspector.png) |
| **Moving dead letters back** | **Search by name or glob** |
| ![Move messages](docs/images/move-messages.png) | ![Filter](docs/images/filter.png) |
| **Alerts, one click away from each queue** | **Interface in Portuguese (EN/PT switch)** |
| ![Alerts](docs/images/alerts.png) | ![Portuguese](docs/images/canvas-pt.png) |

## Using an existing RabbitMQ

Works with any RabbitMQ 3.12+ / 4.x with the **management** plugin enabled (self-hosted, Kubernetes, CloudAMQP, Amazon MQ…). There are two ways to point the dashboard at it:

- **In the UI:** on the home screen, **New connection** → paste an AMQP URL (or fill the fields), set the Management URL, the environment (`dev`/`staging`/`prod`), protections and TLS (own CA or, for tests only, skip verification) → **Test connection** → **Save** → **Open**. Connections are stored encrypted in `DATA_DIR`; passwords never come back from the API.
- **In `.env`:** set `RABBITMQ_URL` (and optionally `RABBITMQ_MGMT_URL`, `RABBITMQ_USER`/`RABBITMQ_PASS`) to get a read-only *Environment (.env)* connection on the home screen.

```bash
cp .env.example .env      # edit: RABBITMQ_URL (optional), AUTH_*, CONNECTIONS_ENCRYPTION_KEY, protections
docker compose -f docker-compose.external.yml up -d --build
```

Without Docker (Node 22+): `npm ci && npm run build && npm start`, with the variables in the environment or in `.env.local`.

> **Breaking change:** `RABBITMQ_URL` no longer defaults to `amqp://guest:guest@localhost:5672`. Without it there is no environment connection and the app starts on the home screen. Set it (as `.env.example` does) or add the broker in the UI. Existing `data/state.json` is moved to the environment connection on the first start. Details in [Configuration](docs/reference/configuration.md#breaking-change-rabbitmq_url-has-no-default).

### Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `RABBITMQ_URL` | — | Optional *environment connection* (`amqps://` for TLS). Source of truth for host, user, password and vhost. Passwords with special characters must be URL-encoded. Without it, the app starts on the home screen. |
| `RABBITMQ_VHOST` | the URL's vhost or `/` | Alternative to the vhost in the URL. If both are set and differ, the app refuses to start. |
| `RABBITMQ_MGMT_URL` | `http(s)://<URL host>:15672/15671` | Management HTTP API of the environment connection. May include a path (`https://host/rabbitmq`). On managed services it is usually `https://<host>`. |
| `RABBITMQ_USER` / `RABBITMQ_PASS` | those of `RABBITMQ_URL` | Different credentials for the Management API (environment connection only). |
| `RABBITMQ_HEARTBEAT` | `30` | AMQP heartbeat (s), when the URL has no `?heartbeat=`. Keeps load balancers from dropping the connection. |
| `RABBITMQ_CONNECTION_NAME` | `rabbitmq-flow` | Connection name shown in RabbitMQ. |
| `RABBITMQ_MGMT_TIMEOUT_MS` | `10000` | Timeout for Management API calls. |
| `RABBITMQ_MGMT_CACHE_MS` | `1000` | Reuses Management API listings for this long (many open tabs = one read). `0` disables it. |
| `VISIBLE_RESOURCES` | — | Comma-separated globs: only queues/exchanges with matching names show up in the dashboard. |
| `MAX_CANVAS_RESOURCES` | `300` | Maximum queues + exchanges on the canvas; above it the view is truncated and the UI asks you to refine the filter. |
| `MANAGEMENT_UI_URL` | — | "Management UI" link in the top bar for the environment connection (an address reachable by the browser). Empty hides the button. |
| `READ_ONLY` | `false` | View only, for **every** connection: nothing is changed in the broker. |
| `ALLOW_UNMANAGED_WRITES` | `false` | Default for allowing changes to resources **not** created by the dashboard (each saved connection has its own setting; see below). |
| `PROTECTED_RESOURCES` | — | Comma-separated globs (`*`, `?`) that can never be changed in any connection, e.g. `orders.*,payments.*`. |
| `AUTH_USERNAME` / `AUTH_PASSWORD` | — | Enables HTTP Basic auth for the dashboard and the API (except `/api/health` and `/api/ready`). This is the **admin** profile. |
| `AUTH_VIEWER_USERNAME` / `AUTH_VIEWER_PASSWORD` | — | **Viewer** profile (requires the admin one): sees everything, changes nothing. |
| `AUDIT_LOG_FILE` | — | Besides stdout, appends the audit log (JSON Lines) to this file. |
| `DATA_DIR` | `./data` (`/app/data` in Docker) | Local state: saved connections (encrypted), active connection, and per connection and vhost the simulated producers/consumers, layout and registry of resources created by the app. |
| `CONNECTIONS_ENCRYPTION_KEY` | — (generated in `DATA_DIR/connections.key`) | Key that encrypts the saved connections: 32 bytes, hex or base64 (`openssl rand -base64 32`). Set it on servers and keep it; with another key the saved connections cannot be read. |
| `ALLOW_CONNECTION_MANAGEMENT` | `true` | `false` = only the environment connection can be used (no creating, editing or testing connections). |

Configuration is validated at startup: invalid values stop the process with a clear message. Full reference: [docs/reference/configuration.md](docs/reference/configuration.md).

### Protections

The dashboard is designed to be pointed at a production broker without risk of deleting what it shouldn't:

1. **External resources are read-only by default.** The app records the queues and exchanges it creates itself
   (marked as *managed*). All others show an **external** badge and cannot be deleted, purged, consumed from,
   published to, bound or unbound, nor have their DLX changed. Creating a resource with the name of an existing
   one is refused (the app never "adopts" a production queue). To lift this, enable *Allow changes to unmanaged resources* in the connection's settings (or `ALLOW_UNMANAGED_WRITES=true` for the environment connection).
2. **Protected names** (`PROTECTED_RESOURCES` and each connection's list) are blocked even when unmanaged changes are allowed.
3. **Typed confirmation** to delete or purge queues/exchanges. The server requires it too (`?confirm=<name>`),
   so an accidental API call deletes nothing.
4. **"Clear" only removes what the app created.** External resources are never touched, and ready-made scenarios never delete anything.
5. **Read-only mode** turns off every write (including the simulated producers/consumers): per connection (connections tagged `prod` start read-only) or for all of them with `READ_ONLY=true`.
6. System exchanges (`amq.*` and the default one) are never deleted. The DLX is not set on queues that already
   have another policy (RabbitMQ applies one policy per queue, and the app's would replace the existing one).
7. API writes require the `X-Requested-With: rabbitmq-flow` header (CSRF protection). The dashboard cannot be
   embedded in another site (clickjacking protection).
8. **Writes are bound to the connection you are looking at.** If another tab switches the connection or vhost (or the active connection is edited), writes from the old view are refused and the canvas reloads, naming the connection now active.
9. **Saved passwords are write-only** and are only sent to the address they were saved with; health, definitions export and the environment diff are admin-only.

> "Peeking" at messages uses get + requeue: messages go back to the queue flagged as `redelivered`. That is why it follows the same rules as changes.

### RabbitMQ permissions

| Use | User tags | Vhost permissions (configure / write / read) |
| --- | --- | --- |
| View only (`READ_ONLY=true`) | `monitoring` | `^$` / `^$` / `.*` |
| Create and simulate (default) | `management`, `policymaker` | `.*` / `.*` / `.*` (or restrict to a prefix, e.g. `^demo\..*`) |

`policymaker` is needed to set up DLX (done through a policy).

### Running in production

- **Authentication:** set `AUTH_USERNAME`/`AUTH_PASSWORD` or put the dashboard behind a proxy with SSO (OAuth2 Proxy, Cloudflare Access, VPN). Without it the app warns in the logs at startup.
- **HTTPS:** terminate TLS at a reverse proxy; Basic auth without TLS exposes the password.
- **One replica per `DATA_DIR`.** The active connection, the simulation and the state are local to the process; do not scale horizontally.
- **Persistent volume** at `/app/data`: it holds the saved connections and the registry of what the app created (without it, the app forgets what is "its own" and treats everything as external, which is safe).
- **Encryption key:** set `CONNECTIONS_ENCRYPTION_KEY` (from a secret) instead of relying on the generated `connections.key`, and keep it. Use `ALLOW_CONNECTION_MANAGEMENT=false` to lock a server to the environment connection (connection tests can reach any host and port).
- **Health check:** `GET /api/health` (public, liveness) returns `{ ok, amqp, connected, warnings }`. The Docker image already has a `HEALTHCHECK`.
- **Readiness:** `GET /api/ready` (public) returns 200 only when the active connection's AMQP is connected and its Management API answers (or when there is no active connection), and 503 otherwise. On Kubernetes:

  ```yaml
  livenessProbe:
    httpGet: { path: /api/health, port: 3000 }
  readinessProbe:
    httpGet: { path: /api/ready, port: 3000 }
    periodSeconds: 10
  ```
- **Audit:** every action that changes the broker or the app state (and every denied attempt and environment diff) writes a `{"type":"audit",...}` line to stdout with user, profile, method, path, outcome and the active connection and vhost. Payloads are never logged.
- On vhosts with many queues, real-time counts over AMQP are only done for the app's queues; the others use the Management API statistics, which refresh according to the broker's `collect_statistics_interval` (5s by default).

## Local development

```bash
docker compose up -d rabbitmq
cp .env.example .env.local   # optional: sets RABBITMQ_URL to the local broker
npm install
npm run dev                   # http://localhost:3000 (home screen; the canvas is at /canvas)
```

| Script              | What it does                                   |
| ------------------- | ---------------------------------------------- |
| `npm run dev`       | Next.js in development mode                    |
| `npm run build`     | Production build                               |
| `npm start`         | Production server (after the build)            |
| `npm test`          | Unit tests (Vitest)                            |
| `npm run typecheck` | Type checking (strict TypeScript)              |
| `npm run lint`      | ESLint (Next + TypeScript rules)               |
| `npm run e2e`       | Browser tests (Playwright), after the build    |
| `npm run docs:check` | Checks the docs standard and links in `docs/` |
| `npm run media`     | Regenerates the images and GIF in `docs/images` (after the build; needs ffmpeg) |

The browser tests (`e2e/`) start the dashboard on its own port (3210) against the local RabbitMQ, inside a temporary `flow-e2e` vhost and with a temporary `flow-e2e-user` RabbitMQ user (random password), both created and deleted on every run; nothing outside them is touched (the run stops if that user already exists). The first time, install the browser with `npx playwright install chromium`. For another broker: `E2E_RABBITMQ_URL`, `E2E_RABBITMQ_MGMT_URL`, `E2E_RABBITMQ_USER`, `E2E_RABBITMQ_PASS`.

## How to use

- **Connections**: the home screen lists the environment connection and your saved connections with their environment tag (`dev`/`staging`/`prod`), read-only badge and last use. **Open** activates one (one active connection at a time; switching needs no restart). In the canvas top bar, the vhost picker switches vhost and **Connections** goes back to the list. Viewers can only open the active connection.
- **Create**: drag *Exchange* or *Queue* from the **Resources** palette onto the canvas, or click it. *Producer* and *Consumer* are in the collapsible **Playground** section.
- **Connect** (drag from a node's output to another node's input):
  | From → To                        | What happens                                                                          |
  | -------------------------------- | ------------------------------------------------------------------------------------- |
  | Producer → Exchange              | sets the publish target (asks for routing key / headers)                              |
  | Producer → Queue                 | publishes through the *default exchange* (routing key = queue name)                   |
  | Exchange → Queue                 | creates a **binding** (direct/topic ask for a binding key; headers ask for `x-match` + headers) |
  | Exchange → Exchange              | exchange-to-exchange binding                                                          |
  | Queue → Consumer                 | the consumer starts consuming from the queue                                          |
  | Queue (red output) → Exchange    | sets the queue's **dead letter exchange** (through a policy)                          |
- **Remove**: select a node or connection and press `Delete`/`Backspace`. Queues and exchanges ask you to type their name to confirm.
- **Inspect**: click a node to see details, publish messages, peek at the queue (get + requeue), purge, create a DLQ and more. Queues also show their recent history with an estimate of when they drain, and a diagnosis (no consumers, consumers slower than publishers, stuck unacked messages, unlimited prefetch, no dead-letter, unbounded).
- **Message browser**: from the queue inspector, read up to 100 messages, search them, group dead letters by reason, download them as NDJSON, and edit and republish a copy (same rules as publishing).
- **Declaration code**: from the queue or exchange inspector, code that declares the resource and its bindings with the exact arguments, in Node.js (amqplib), Python (pika), Java (Spring AMQP), Go (amqp091-go) and .NET (RabbitMQ.Client).
- **Tools menu**: *Routing tester* (where would a message with this routing key and headers go, with the path highlighted and the closest bindings when nothing matches), *Health* (broker and vhost checks with explanations), *Environment diff* (this vhost vs. another saved connection or vhost) and *Export definitions.json*. Health, diff and definitions are admin-only.
- **Command palette**: `Ctrl+K` / `Cmd+K` finds queues, exchanges and actions.
- **Notifications**: the bell in the top bar enables browser notifications for new queue alerts (only while the tab is open).
- **Reprocess a DLQ**: in the queue inspector, *Move messages…* sends each message back to the queue where it died (from `x-death`) or to another queue. A message only leaves the source after the broker confirms the publish; messages without a target or a route stay in the source. Asks for the queue name to confirm.
- **Real applications**: connections from other applications show up as *Application* nodes (pink), linked to the queues they consume, with prefetch, ack mode and publish rate. They are read-only. Grouping uses the connection's `connection_name` (set it in your applications) or, without one, client library + host. To see other users' connections, the Management API user needs the `monitoring` tag.
- **Alerts**: queues in trouble get warnings on the node and in the top bar counter (click to jump to the queue): DLQ with messages, close to `max-length` (≥ 80%), messages without consumers, and a growing backlog (> 1000 messages with more coming in than going out).
- **Export / import**: `Export` downloads the visible topology (it respects the search and "only created here") as versioned JSON, with producers, consumers and positions; `Import` recreates that file in another vhost or broker. Import only creates new resources: if any name already exists, is protected or depends on a read-only external resource, nothing is created. Imported producers and consumers arrive stopped. API: `GET /api/topology/export?filter=&scope=all|managed` and `POST /api/topology/import`.
- **Filter**: the search at the top of the canvas takes name fragments or globs (`orders.*, *.dlq`) and also shows the direct connections of what matches; *Only created here* hides external resources.
- **Language**: English by default; the EN/PT switch (home screen and top bar) changes the whole interface (the choice is kept in a cookie).
- **Ready-made scenarios** in the sidebar's **Playground** section: Work Queue, Pub/Sub (fanout), Topic, Headers, Dead Letter Queue and Retry with TTL + DLX. Scenarios are added to what is already there: each one goes below the current canvas and gets a number at the end of its names (`orders-1`, `orders-2`…), so you can combine several or load the same one twice. Use "Clear what I created" to start over.

### Simulated producers and consumers

They run inside the Next.js server (amqplib):

- **Producer**: publishes 1, 10, 100 or continuously (msg/s). Payload with `{{n}}`, `{{rand}}`, `{{ts}}`, `{{uuid}}` variables. The routing key accepts `a|b|c` to pick one at random. Publishes with `mandatory`, so unroutable messages show up as **returned** in the log.
- **Consumer**: prefetch (QoS), processing time, auto-ack and a **failure rate** that `nack`s with or without requeue, great for watching DLQs and redeliveries happen. Dead-lettered messages show their `x-death` header in the log.

## Architecture

A single **Next.js 16 (App Router) + strict TypeScript** app: the UI is served by Next and the API is made of **Route Handlers** in `src/app/api`. The process holds one **active connection**: everything that depends on the broker (AMQP connection, Management client, simulation, state) is rebuilt as a *connection session* on each activation; the last active connection is restored on boot in `src/instrumentation.ts`.

The code follows **Clean Architecture**; dependencies always point inwards:

```
src/
├── domain/            Pure business rules (no I/O, no frameworks)
│   ├── access/          Protection rules (managed × external, read-only, protected patterns)
│   ├── broker/          Exchange, Queue, Binding, messages, x-death, alerts, snapshots, routing, health, diff
│   ├── connections/     Connection profiles, AMQP URL parsing, effective protections
│   ├── simulation/      Producer, Consumer, payload template, ack/nack decision
│   ├── events/          Log events
│   ├── layout/          Canvas node positions and ids
│   └── shared/          AppError, patterns, numeric helpers
├── application/       Use cases + ports (interfaces)
│   ├── ports/           BrokerAdmin, MessageBus, repositories, EventLog, AuditLog, Scheduler…
│   ├── access/          AccessGuard: enforces the protections and records what the app created
│   ├── connections/     ConnectionService, ActiveConnectionManager, environment diff
│   ├── broker/          ExchangeService, QueueService, BindingService, MessageMover, BrokerReset
│   ├── simulation/      ProducerService, ConsumerService, ConsumerWorker, MessagePublisher
│   ├── topology/        GetTopology, TopologyTransfer, routing tester, queue history, definitions
│   ├── health/          Health panel checks
│   ├── scenarios/       Declarative catalog + ScenarioBuilder (DSL)
│   └── lifecycle.ts     Boot and reconnection
├── infrastructure/    Concrete port adapters
│   ├── rabbitmq/        Management HTTP API, AMQP (amqplib), connection probes, rate calculation, cache
│   ├── connections/     Encrypted connection vault, app state
│   ├── persistence/     JSON state (debounced) + repositories
│   ├── audit/           Audit log (JSON Lines)
│   ├── events/          In-memory ring buffer
│   └── system/ config/  Timers, clock, ids, environment variables (zod)
├── server/            Composition root (global container + per-connection session), HTTP adapter, auth/CSRF
├── shared/            Server/client contracts (DTOs + zod schemas)
├── app/               Next.js: layout, home page, canvas page and Route Handlers (thin controllers)
├── features/connections/ Home screen and connection form
├── features/playground/  Canvas, tools and Playground
│   ├── api/             Typed HTTP client
│   ├── model/           Graph, connection rules, form specs, filters, alerts (pure functions)
│   ├── commands/        User actions (create, connect, remove, scenarios, import)
│   ├── hooks/           Polling, graph sync, event feed, view filter
│   └── components/      Canvas, nodes, inspector, sidebar, top bar, log, dialogs
├── i18n/              en/pt dictionaries and message translation (`{ key, params }`)
└── ui/                Reusable UI components (Button, Badge, Field, Modal, Toast…); tokens in src/app/globals.css
```

Outside `src/`: `e2e/` (Playwright tests) and `scripts/capture-media.mts` (README images).

Principles:

- **SRP**: each service/component has one reason to change (e.g. `ConsumerWorker` only processes deliveries; `ConsumerService` only orchestrates the lifecycle).
- **DIP / OCP**: the application depends on interfaces (`BrokerAdmin`, `MessageBus`, `Scheduler`…); replacing the Management API with another source, or JSON with a database, does not touch the use cases. New scenarios are just data in the catalog.
- **ISP**: small, focused ports (`InflightTracker`, `QueueDeletionListener`).
- **Validation at the edge**: every HTTP input goes through zod schemas in `src/shared/api/schemas.ts`; domain errors (`AppError`) become 400/403/404/409/502.
- **Messages as data**: errors and log events carry a translation key plus parameters, translated at the edge (HTTP responses and UI) into the user's language.
- **Testability**: time, randomness and ids are injected; services are tested with test doubles (`src/test`).

RabbitMQ details:

- The DLX is set through **policies** (`demo-dlx.<queue>`) because, unlike `x-arguments`, policies can be changed after the queue exists.
- Rates (msg/s) are computed on the server from Management API counters with a monotonic clock (on WSL/VMs the host clock can drift and zero out RabbitMQ's own rates).
- Message counts come in real time over AMQP (`checkQueue`) and from the consumer itself (inflight), since the Management API only refreshes every few seconds.
- Saved connections live in `data/connections.vault.json`, encrypted with AES-256-GCM. Producers, consumers, node positions and the registry of resources created by the app live in one file per connection and vhost under `data/state/` (the `app-data` volume in Docker), written atomically.

## Documentation

The full documentation (features, requirements, architecture and ADRs, technology, API, configuration, security,
operations and development workflow) is in [docs/](docs/README.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To report vulnerabilities, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
