# RabbitMQ Flow 🐇

**English** · [Português](README.pt-BR.md)

An interactive dashboard to **visualize and manage** RabbitMQ, local or in production, and to demonstrate how it works. Build **exchanges, queues, bindings, producers, consumers and DLX/DLQ** by dragging and connecting blocks on a canvas, then watch messages flow in real time.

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

To stop it: `docker compose down` (add `-v` to delete the broker data and the saved layout). Ports are bound to `127.0.0.1`.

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

Works with any RabbitMQ 3.12+ / 4.x with the **management** plugin enabled (self-hosted, Kubernetes, CloudAMQP, Amazon MQ…).

```bash
cp .env.example .env      # edit: RABBITMQ_URL, RABBITMQ_MGMT_URL, AUTH_*, protections
docker compose -f docker-compose.external.yml up -d --build
```

Without Docker (Node 22+): `npm ci && npm run build && npm start`, with the variables in the environment or in `.env.local`.

### Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `RABBITMQ_URL` | `amqp://guest:guest@localhost:5672` | AMQP URL (`amqps://` for TLS). Source of truth for host, user, password and vhost. Passwords with special characters must be URL-encoded. |
| `RABBITMQ_VHOST` | the URL's vhost or `/` | Alternative to the vhost in the URL. If both are set and differ, the app refuses to start. |
| `RABBITMQ_MGMT_URL` | `http(s)://<URL host>:15672/15671` | Management HTTP API. May include a path (`https://host/rabbitmq`). On managed services it is usually `https://<host>`. |
| `RABBITMQ_USER` / `RABBITMQ_PASS` | those of `RABBITMQ_URL` | Different credentials for the Management API. |
| `RABBITMQ_HEARTBEAT` | `30` | AMQP heartbeat (s), when the URL has no `?heartbeat=`. Keeps load balancers from dropping the connection. |
| `RABBITMQ_CONNECTION_NAME` | `rabbitmq-flow` | Connection name shown in RabbitMQ. |
| `RABBITMQ_MGMT_TIMEOUT_MS` | `10000` | Timeout for Management API calls. |
| `RABBITMQ_MGMT_CACHE_MS` | `1000` | Reuses Management API listings for this long (many open tabs = one read). `0` disables it. |
| `VISIBLE_RESOURCES` | — | Comma-separated globs: only queues/exchanges with matching names show up in the dashboard. |
| `MAX_CANVAS_RESOURCES` | `300` | Maximum queues + exchanges on the canvas; above it the view is truncated and the UI asks you to refine the filter. |
| `MANAGEMENT_UI_URL` | — | "Management UI" link in the top bar (an address reachable by the browser). Empty hides the button. |
| `READ_ONLY` | `false` | View only: nothing is changed in the broker. |
| `ALLOW_UNMANAGED_WRITES` | `false` | Allows changing resources **not** created by the dashboard (see below). |
| `PROTECTED_RESOURCES` | — | Comma-separated globs (`*`, `?`) that can never be changed, e.g. `orders.*,payments.*`. |
| `AUTH_USERNAME` / `AUTH_PASSWORD` | — | Enables HTTP Basic auth for the dashboard and the API (except `/api/health` and `/api/ready`). This is the **admin** profile. |
| `AUTH_VIEWER_USERNAME` / `AUTH_VIEWER_PASSWORD` | — | **Viewer** profile (requires the admin one): sees everything, changes nothing. |
| `AUDIT_LOG_FILE` | — | Besides stdout, appends the audit log (JSON Lines) to this file. |
| `DATA_DIR` | `./data` (`/app/data` in Docker) | Local state: simulated producers/consumers, layout and the registry of resources created by the app. |

Configuration is validated at startup: invalid values stop the process with a clear message.

### Protections

The dashboard is designed to be pointed at a production broker without risk of deleting what it shouldn't:

1. **External resources are read-only by default.** The app records the queues and exchanges it creates itself
   (marked as *managed*). All others show an **external** badge and cannot be deleted, purged, consumed from,
   published to, bound or unbound, nor have their DLX changed. Creating a resource with the name of an existing
   one is refused (the app never "adopts" a production queue). To lift this, set `ALLOW_UNMANAGED_WRITES=true`.
2. **`PROTECTED_RESOURCES`** blocks specific names even with `ALLOW_UNMANAGED_WRITES=true`.
3. **Typed confirmation** to delete or purge queues/exchanges. The server requires it too (`?confirm=<name>`),
   so an accidental API call deletes nothing.
4. **"Clear" only removes what the app created.** External resources are never touched, and ready-made scenarios never delete anything.
5. **`READ_ONLY=true`** turns off every write (including the simulated producers/consumers).
6. System exchanges (`amq.*` and the default one) are never deleted. The DLX is not set on queues that already
   have another policy (RabbitMQ applies one policy per queue, and the app's would replace the existing one).
7. API writes require the `X-Requested-With: rabbitmq-flow` header (CSRF protection). The dashboard cannot be
   embedded in another site (clickjacking protection).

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
- **One replica per vhost.** The simulation and the state (`DATA_DIR`) are local to the process; do not scale horizontally.
- **Persistent volume** at `/app/data`: it holds the registry of what the app created (without it, the app forgets what is "its own" and treats everything as external, which is safe).
- **Health check:** `GET /api/health` (public, liveness) returns `{ ok, amqp }`. The Docker image already has a `HEALTHCHECK`.
- **Readiness:** `GET /api/ready` (public) returns 200 only when AMQP is connected and the Management API answers, and 503 otherwise. On Kubernetes:

  ```yaml
  livenessProbe:
    httpGet: { path: /api/health, port: 3000 }
  readinessProbe:
    httpGet: { path: /api/ready, port: 3000 }
    periodSeconds: 10
  ```
- **Audit:** every action that changes the broker or the app state (and every denied attempt) writes a `{"type":"audit",...}` line to stdout with user, profile, method, path and outcome. Payloads are never logged.
- On vhosts with many queues, real-time counts over AMQP are only done for the app's queues; the others use the Management API statistics, which refresh according to the broker's `collect_statistics_interval` (5s by default).

## Local development

```bash
docker compose up -d rabbitmq
cp .env.example .env.local   # optional: the defaults already point to localhost
npm install
npm run dev                   # http://localhost:3000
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

The browser tests (`e2e/`) start the dashboard on its own port (3210) against the local RabbitMQ, inside a temporary `flow-e2e` vhost that is created and deleted on every run; nothing outside it is touched. The first time, install the browser with `npx playwright install chromium`. For another broker: `E2E_RABBITMQ_URL`, `E2E_RABBITMQ_MGMT_URL`, `E2E_RABBITMQ_USER`, `E2E_RABBITMQ_PASS`.

## How to use

- **Create**: drag an item from the palette (Producer, Exchange, Queue, Consumer) onto the canvas, or click it.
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
- **Inspect**: click a node to see details, publish messages, peek at the queue (get + requeue), purge, create a DLQ and more.
- **Reprocess a DLQ**: in the queue inspector, *Move messages…* sends each message back to the queue where it died (from `x-death`) or to another queue. A message only leaves the source after the broker confirms the publish; messages without a target or a route stay in the source. Asks for the queue name to confirm.
- **Real applications**: connections from other applications show up as *Application* nodes (pink), linked to the queues they consume, with prefetch, ack mode and publish rate. They are read-only. Grouping uses the connection's `connection_name` (set it in your applications) or, without one, client library + host. To see other users' connections, the Management API user needs the `monitoring` tag.
- **Alerts**: queues in trouble get warnings on the node and in the top bar counter (click to jump to the queue): DLQ with messages, close to `max-length` (≥ 80%), messages without consumers, and a growing backlog (> 1000 messages with more coming in than going out).
- **Export / import**: `Export` downloads the visible topology (it respects the search and "only created here") as versioned JSON, with producers, consumers and positions; `Import` recreates that file in another vhost or broker. Import only creates new resources: if any name already exists, is protected or depends on a read-only external resource, nothing is created. Imported producers and consumers arrive stopped. API: `GET /api/topology/export?filter=&scope=all|managed` and `POST /api/topology/import`.
- **Filter**: the search at the top of the canvas takes name fragments or globs (`orders.*, *.dlq`) and also shows the direct connections of what matches; *Only created here* hides external resources.
- **Language**: English by default; the EN/PT switch in the top bar changes the whole interface (the choice is kept in a cookie).
- **Ready-made scenarios** in the sidebar: Work Queue, Pub/Sub (fanout), Topic, Headers, Dead Letter Queue and Retry with TTL + DLX. Scenarios are added to what is already there: each one goes below the current canvas and gets a number at the end of its names (`orders-1`, `orders-2`…), so you can combine several or load the same one twice. Use "Clear what I created" to start over.

### Simulated producers and consumers

They run inside the Next.js server (amqplib):

- **Producer**: publishes 1, 10, 100 or continuously (msg/s). Payload with `{{n}}`, `{{rand}}`, `{{ts}}`, `{{uuid}}` variables. The routing key accepts `a|b|c` to pick one at random. Publishes with `mandatory`, so unroutable messages show up as **returned** in the log.
- **Consumer**: prefetch (QoS), processing time, auto-ack and a **failure rate** that `nack`s with or without requeue, great for watching DLQs and redeliveries happen. Dead-lettered messages show their `x-death` header in the log.

## Architecture

A single **Next.js 16 (App Router) + strict TypeScript** app: the UI is served by Next and the API is made of **Route Handlers** in `src/app/api`. The simulation (AMQP connection, producer timers, consumer channels) starts once per process in `src/instrumentation.ts`.

The code follows **Clean Architecture**; dependencies always point inwards:

```
src/
├── domain/            Pure business rules (no I/O, no frameworks)
│   ├── access/          Protection rules (managed × external, read-only, protected patterns)
│   ├── broker/          Exchange, Queue, Binding, messages, x-death, alerts, snapshots
│   ├── simulation/      Producer, Consumer, payload template, ack/nack decision
│   ├── events/          Log events
│   ├── layout/          Canvas node positions and ids
│   └── shared/          AppError, patterns, numeric helpers
├── application/       Use cases + ports (interfaces)
│   ├── ports/           BrokerAdmin, MessageBus, repositories, EventLog, AuditLog, Scheduler…
│   ├── access/          AccessGuard: enforces the protections and records what the app created
│   ├── broker/          ExchangeService, QueueService, BindingService, MessageMover, BrokerReset
│   ├── simulation/      ProducerService, ConsumerService, ConsumerWorker, MessagePublisher
│   ├── topology/        GetTopology (consolidated view) and TopologyTransfer (export/import)
│   ├── scenarios/       Declarative catalog + ScenarioBuilder (DSL)
│   └── lifecycle.ts     Boot and reconnection
├── infrastructure/    Concrete port adapters
│   ├── rabbitmq/        Management HTTP API, AMQP (amqplib), rate calculation, cache
│   ├── persistence/     JSON state (debounced) + repositories
│   ├── audit/           Audit log (JSON Lines)
│   ├── events/          In-memory ring buffer
│   └── system/ config/  Timers, clock, ids, environment variables (zod)
├── server/            Composition root, HTTP adapter, authentication/CSRF (used by src/proxy.ts)
├── shared/            Server/client contracts (DTOs + zod schemas)
├── app/               Next.js: layout, page and Route Handlers (thin controllers)
├── features/playground/  The feature's frontend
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
- Producers, consumers, node positions and the registry of resources created by the app live in `data/state.json` (the `app-data` volume in Docker), written atomically.

## Documentation

The full documentation (features, requirements, architecture and ADRs, technology, API, configuration, security,
operations and development workflow) is in [docs/](docs/README.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To report vulnerabilities, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
