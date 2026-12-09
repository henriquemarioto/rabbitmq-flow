---
title: Architecture decisions
description: Index and format of the Architecture Decision Records (ADRs) of RabbitMQ Flow.
audience: contributors
sources: []
last_reviewed: 2026-12-08
---

# Architecture decisions

An Architecture Decision Record (ADR) captures one significant choice: the context, the decision and its
consequences. ADRs are immutable once accepted; a change of mind is a new ADR that supersedes the old one. The
records below were written down from the decisions already present in the code.

## Index

| ADR | Title | Status |
| --- | --- | --- |
| [0001](0001-clean-architecture.md) | Clean Architecture with ports and adapters | Accepted |
| [0002](0002-management-api-plus-amqp.md) | Management HTTP API for topology, AMQP for messages | Accepted |
| [0003](0003-dlx-through-policies.md) | Dead-letter exchanges through policies | Accepted |
| [0004](0004-json-file-state.md) | Process-local state in a JSON file (single replica) | Superseded by [0012](0012-active-connection-context.md) |
| [0005](0005-polling-instead-of-push.md) | Polling instead of server push | Accepted |
| [0006](0006-managed-resource-registry.md) | Managed-resource registry and safe-by-default writes | Accepted |
| [0007](0007-single-nextjs-app.md) | One Next.js application for UI, API and simulation | Accepted |
| [0008](0008-i18n-messages-as-data.md) | Dependency-free i18n with messages as data | Accepted |
| [0009](0009-basic-auth-with-profiles.md) | Optional HTTP Basic auth with admin/viewer profiles | Accepted |
| [0010](0010-additive-scenarios.md) | Additive, numbered scenarios | Accepted |
| [0011](0011-encrypted-connection-vault.md) | Encrypted connection vault | Accepted |
| [0012](0012-active-connection-context.md) | Active connection context (one session per activation, state per connection and vhost) | Accepted |

## Format

File name `NNNN-short-title.md`, the standard front matter (see the [documentation guide](../../documentation-guide.md))
and these sections:

```markdown
# ADR-NNNN: Title

## Status
Proposed | Accepted | Superseded by ADR-XXXX | Deprecated — date

## Context
The forces at play: problem, constraints, alternatives considered.

## Decision
What we do, stated actively.

## Consequences
What becomes easier, what becomes harder, follow-up work.

## Related documents
```

## Related documents

- [Architecture overview](../overview.md)
- [Documentation guide](../../documentation-guide.md)
