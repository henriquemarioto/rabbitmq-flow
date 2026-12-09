---
title: Scenarios
description: The ready-made scenario catalog, what each scenario demonstrates and how scenarios are installed and added.
audience: everyone
sources:
  - src/application/scenarios/catalog.ts
  - src/application/scenarios/scenario-builder.ts
  - src/application/scenarios/scenario-installer.ts
  - src/application/scenarios/scenario-service.ts
  - src/features/playground/components/sidebar/sidebar.tsx
last_reviewed: 2026-12-09
---

# Scenarios

Scenarios are declarative recipes that build a complete RabbitMQ pattern — exchanges, queues, bindings, producers
and consumers — with one click in the sidebar's **Playground** section (`POST /api/scenarios/{key}`). They exist to
demonstrate classic messaging patterns and are designed to coexist with anything already in the vhost of the
active connection.

The Playground section is collapsed by default (the choice is kept in the browser's `localStorage` key
`flow-playground-open`); it also holds the *Producer* and *Consumer* palette items and *Clear what I created*.

## Catalog

Names below are the base names; the installer appends an instance number (see [Installation](#installation)).

| Key | Title | Topology | What to watch |
| --- | --- | --- | --- |
| `work-queue` | Work Queue | Producer `task-generator` (3 msg/s) → queue `tasks` → consumers `worker-1` (800 ms) and `worker-2` (1500 ms) | Round-robin delivery and how prefetch/processing time balance work |
| `fanout` | Pub/Sub (fanout) | Producer `app` → fanout `notifications` → queues `notifications.email/sms/push` → one consumer each | Every bound queue gets a copy |
| `topic` | Topic | Producer `store` (keys `order.created`, `order.cancelled`, `order.paid`, `user.signup`, `user.cancelled`) → topic `events` → `orders` (`order.*`), `cancellations` (`*.cancelled`), `audit` (`#`) | Wildcard matching; one message can reach several queues |
| `dlq` | Dead Letter Queue | Producer `checkout` → direct `payments` → queue `payments` (DLX `payments.dlx`) → consumer `processor` failing 30 % with reject; fanout `payments.dlx` → `payments.dlq` | Rejected messages land in the DLQ with `x-death`; try *Move messages* |
| `retry` | Retry with TTL + DLX | Producer `orders-api` → direct `orders` → queue `orders` (DLX `orders.retry`) → consumer `billing` failing 50 %; `orders.retry` → `orders.wait` (TTL 5 s, DLX back to `orders`) | Failed messages wait 5 s and are retried; `x-death` count grows |
| `headers` | Headers | Producers `pdf-generator` (`format=pdf, area=finance`) and `csv-generator` (`format=csv, area=sales`) → headers `reports` → `reports.pdf` (`x-match=all, format=pdf`) and `reports.finance-or-sales` (`x-match=any, area=finance, format=csv`) | Routing by headers instead of routing key |

Titles and descriptions are i18n keys (`scenario.<name>.title|description`) and are shown in the user's language.

## Installation

`ScenarioService.load(key)` delegates to `ScenarioInstaller`:

1. **Describe.** The scenario's `build(builder)` records steps with generic names through the `ScenarioBuilder`
   DSL (`exchange`, `queue`, `bind`, `producer`, `consumer`), each with a grid row relative to the scenario top.
2. **Pick an instance number.** The lowest `n ≥ 1` (up to 1000) for which none of the scenario's names
   `name-n` is taken: queues/exchanges in the broker or the managed registry, and existing producer/consumer names.
3. **Place.** Nodes go into the standard columns (producers, exchanges, queues, consumers), starting on the first
   free grid row below the lowest saved node (`nextFreeRow`).
4. **Create** every resource through the normal services (so the [access guard](../security/security-model.md)
   applies) and save positions.
5. **Start** the scenario's own consumers and producers; nothing else is started or stopped.

Because of steps 2–4, a scenario never deletes or modifies existing resources, can be loaded several times
(`orders-1`, `orders-2`…) and can be combined with other scenarios. Loading is refused in read-only mode (global
or of the active connection).

## Adding a scenario

1. Add an entry to `SCENARIOS` in `src/application/scenarios/catalog.ts` with a unique `key`, `title`,
   `description` and a `build` function using the builder (rows can be fractional, e.g. `0.5` to center).
2. Add the `scenario.<name>.title` and `scenario.<name>.description` keys to `src/i18n/en.ts` and `src/i18n/pt.ts`.
3. `catalog.test.ts` installs every scenario against fakes and checks names, references and layout; extend it if the
   new scenario has special rules.
4. Update the table above (the README links here instead of listing the scenarios).

## Related documents

- [Features](features.md#f-13-ready-made-scenarios)
- [Backend architecture](../architecture/backend.md)
- [Internationalization](../reference/i18n.md)
