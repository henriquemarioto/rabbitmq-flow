---
title: RabbitMQ Flow documentation
description: Entry point to the project documentation, organized by topic.
audience: everyone
sources: []
last_reviewed: 2026-12-09
---

# RabbitMQ Flow documentation

RabbitMQ Flow is a local RabbitMQ management tool with a playground, built as a single Next.js application: saved
connections in an encrypted vault, a live topology canvas of the active vhost, operational tools (routing tester,
queue history and diagnosis, message browser, health panel, definitions export, environment diff), simulated
producers/consumers and ready-made scenarios, and protections that make it safe to point at a production broker. This folder documents the whole project: what it does, what it must guarantee, how it
is built, how to run it and how to change it.

The top-level [README](../README.md) is the short, user-facing introduction. Everything here goes deeper. Changes per
release are listed in the [CHANGELOG](../CHANGELOG.md).

## Map

| Area | Document | What it answers |
| --- | --- | --- |
| Product | [Overview](product/overview.md) | What the project is, who it is for, what is out of scope |
| | [Features](product/features.md) | Every feature, how it behaves and where it lives in the code |
| | [Requirements](product/requirements.md) | Functional and non-functional requirements, with IDs and how each is verified |
| | [Scenarios](product/scenarios.md) | The ready-made scenario catalog and how scenarios are installed |
| | [Glossary](product/glossary.md) | RabbitMQ and project terms used across the docs |
| Architecture | [Overview](architecture/overview.md) | System context, runtime, layers and dependency rule |
| | [Backend](architecture/backend.md) | Domain, application, infrastructure and server layers in detail |
| | [Frontend](architecture/frontend.md) | The connections and playground features: model, commands, hooks, components, UI kit |
| | [Data flows](architecture/data-flows.md) | Sequence diagrams of the main flows (request pipeline, connection activation, publish, consume, move, import, diff) |
| | [Decisions](architecture/decisions/README.md) | Architecture Decision Records (ADRs) |
| Technology | [Stack](technology/stack.md) | Languages, frameworks, libraries and tools, with versions and why each is used |
| Reference | [HTTP API](reference/api.md) | Every endpoint, its input, output, permissions and errors |
| | [Configuration](reference/configuration.md) | Every environment variable, its default and validation |
| | [Data model](reference/data-model.md) | Domain entities, the `DATA_DIR` files (vault, app state, state per connection) and the export formats |
| | [Internationalization](reference/i18n.md) | How text, errors and log events are translated |
| Security | [Security model](security/security-model.md) | Threat model, connection secrets, authentication, authorization layers, CSRF, audit |
| Operations | [Deployment](operations/deployment.md) | Docker, Compose, Kubernetes, production checklist |
| | [Observability](operations/observability.md) | Health/readiness probes, health panel, logs, audit log, event log |
| | [CI/CD](operations/ci-cd.md) | GitHub Actions workflows, release and dependency updates |
| Development | [Getting started](development/getting-started.md) | Local setup and day-to-day commands |
| | [Coding conventions](development/conventions.md) | Rules every change must follow |
| | [Testing](development/testing.md) | Unit and end-to-end test strategy, fakes and how to add tests |
| | [Workflow and agents](development/workflow.md) | Git/PR workflow and the specialized Claude Code agents |
| Meta | [Documentation guide](documentation-guide.md) | The standard every document in this folder follows |

## Reading paths

- **I want to use the dashboard:** [Overview](product/overview.md) → [Features](product/features.md) →
  [Configuration](reference/configuration.md) → [Deployment](operations/deployment.md).
- **I want to run it against production:** [Security model](security/security-model.md) →
  [Configuration](reference/configuration.md) → [Deployment](operations/deployment.md) →
  [Observability](operations/observability.md).
- **I want to contribute:** [Getting started](development/getting-started.md) →
  [Architecture overview](architecture/overview.md) → [Conventions](development/conventions.md) →
  [Testing](development/testing.md) → [Workflow](development/workflow.md).

## Keeping the docs current

Docs are part of the change: a pull request that changes behavior, an endpoint, a variable or the architecture
updates the matching document in the same PR (see [Workflow](development/workflow.md)). `npm run docs:check`
verifies that every document follows the [documentation guide](documentation-guide.md) and that relative links
resolve; CI runs it.
