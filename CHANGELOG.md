# Changelog

All notable user-facing changes to RabbitMQ Flow are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). How to add entries and cut a release:
[CONTRIBUTING.md](CONTRIBUTING.md#changelog) and [CI/CD](docs/operations/ci-cd.md#release-procedure).

## [Unreleased]

## [1.0.1] - 2026-12-10

### Changed

- The Docker image no longer includes `sharp` and its `libvips` binaries (LGPL), which the app does not use; the
  `linux/amd64` image is about 47 MB smaller (233 MB to 186 MB).

### Fixed

- The Docker image now includes the project license (`/app/LICENSE`) and the license notices of the third-party
  packages, fonts and polyfills it distributes (`/app/THIRD_PARTY_NOTICES`). The 1.0.0 image does not have them.

## [1.0.0] - 2026-12-09

First public release. Behavior and limits of every feature: [Features](docs/product/features.md); known limitations:
[security model](docs/security/security-model.md#known-limitations) and
[scope and non-goals](docs/product/overview.md#scope-and-non-goals).

### Added

#### Connections

- Home screen with saved connections stored in an encrypted vault (AES-256-GCM), plus an optional connection from
  `RABBITMQ_URL`; create, edit, test (AMQP and Management API, with classified failures) and delete them.
- Environment tag (`dev`, `staging`, `prod`) and per-connection protections (read-only, unmanaged writes,
  protected names); new `prod` connections start read-only.
- TLS per connection (CA certificate, optional *skip verification* for test environments).
- One active connection at a time, with a vhost picker; switching needs no restart, and the last active connection
  and vhost are restored after a restart.

#### Topology and messages

- Live canvas of exchanges, queues, bindings, dead-letter exchanges and the real applications connected to the
  vhost, with live counts and rates.
- Create, connect and remove exchanges, queues and bindings from the canvas; dead-letter configuration and a DLQ
  shortcut.
- Inspector with message publishing, peeking, purging and moving messages between queues (DLQ reprocessing).
- Message browser: search, group dead letters by reason, NDJSON download, edit and republish.
- Queue alerts with optional browser notifications, search and scope filter, event log and broker statistics.
- Export and import of the visible topology; layout persisted per connection and vhost.

#### Tools

- Routing tester: shows where a message with a given routing key and headers would be delivered.
- Queue history with a drain estimate, and queue diagnosis.
- Health panel with read-only checks of the broker and the vhost (alarms, resource usage, leaks, queues without
  consumers or dead-lettering, and more).
- `definitions.json` export and environment diff against another saved connection or vhost.
- Declaration code generator for Node.js, Python, Java, Go and .NET.
- Command palette (`Ctrl+K` / `Cmd+K`) and an English/Portuguese interface with in-app help.

#### Playground

- Simulated producers and consumers running inside the server (rates, failure rate, requeue, prefetch).
- Six ready-made scenarios that build classic messaging patterns with one click, and *Clear what I created*.

#### Operations

- Docker image for `linux/amd64` and `linux/arm64` published to GHCR, Compose files for a local or an existing
  broker, and liveness/readiness probes (`/api/health`, `/api/ready`).
- Large vhost handling: `VISIBLE_RESOURCES`, a canvas resource cap and a short Management API cache.

### Security

- Resources the app did not create are read-only by default; protected-name globs are never changed and system
  exchanges are never deleted.
- Read-only mode per connection or global (`READ_ONLY`), which the environment can only harden.
- Typed name confirmation (`?confirm=<name>`) for delete, purge and move, enforced by the server.
- Optional HTTP Basic authentication with admin and viewer profiles; the health panel, definitions export and
  environment diff are admin-only.
- Writes are bound to the connection and vhost the browser is showing; CSRF header on API writes and anti-framing
  headers.
- Saved passwords and CA certificates are write-only and never returned by the API; credentials are redacted from
  logs and errors.
- Audit log of every write request, including denied attempts, as JSON lines on stdout or in a file.
- Viewers do not see the host, port, username, Management URL or TLS settings of saved connections
  (`GET /api/connections`).

[Unreleased]: https://github.com/henriquemarioto/rabbitmq-flow/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/henriquemarioto/rabbitmq-flow/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/henriquemarioto/rabbitmq-flow/releases/tag/v1.0.0
