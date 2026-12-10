---
title: Testing
description: Test strategy, unit tests with Vitest and test doubles, end-to-end tests with Playwright against a real broker, and how to add tests.
audience: contributors
sources:
  - vitest.config.mts
  - playwright.config.ts
  - src/test
  - scripts/third-party-notices.test.mts
  - e2e
  - src/server/http/secrets.test.ts
last_reviewed: 2026-12-10
---

# Testing

Two layers of automated tests protect the project: fast **unit tests** (Vitest, Node environment, no broker) for
domain rules, use cases, adapters' pure parts and UI models; and **end-to-end tests** (Playwright, Chromium) that
drive the real dashboard against a real RabbitMQ in an isolated vhost. CI runs both on every pull request.

## Strategy

| What | How | Why |
| --- | --- | --- |
| Domain rules (`src/domain`) | Unit tests with plain values | Pure functions: exhaustive and fast |
| Use cases (`src/application`) | Unit tests with test doubles for ports | Cover orchestration and **protections** without a broker |
| Adapters' logic (`src/infrastructure`) | Unit tests of the pure parts (config parsing, rate tracking, cache, audit) | Network-heavy parts are covered by E2E |
| HTTP layer (`src/server/http`) | Unit tests of `checkRequest`, `readSession`, `route()` | Auth, CSRF, profiles, read-only, audit |
| UI model (`src/features/*/model`) | Unit tests | Graph building, queue roles, alerts, filter, connection form, message browser, code generator, palette, alert transitions |
| Secrets | `src/server/http/secrets.test.ts` | A known password never appears in listings, test results, errors or audit entries |
| i18n | Unit test comparing dictionaries | Same keys and placeholders in `en` and `pt` |
| Scripts (`scripts`) | Unit tests of the pure parts of `third-party-notices.mts` | Which packages, fonts and license files the notices include |
| User journeys | Playwright E2E | Real browser + server + broker |

No coverage threshold is enforced; every behavior change and every protection must come with a test.

## Unit tests (Vitest)

- Config: `vitest.config.mts` – files `src/**/*.test.ts` and `scripts/**/*.test.mts`, environment `node`, alias
  `@` → `src`.
- Run: `npm test` (all), `npx vitest run src/domain/access` (a folder), `npx vitest` (watch).
- Test names and comments are in Portuguese (project convention).

### Test doubles (`src/test`)

| Double | Replaces |
| --- | --- |
| `FakeBrokerAdmin` | `BrokerAdmin`: in-memory exchanges, queues, bindings, policies |
| `fakeBus()` | `MessageBus`: records publishes, overridable methods |
| `ManualScheduler` | `Scheduler`: run pending tasks with `tick()` |
| `MemoryEventLog` | `EventLog` |
| `InMemoryRepository`, `InMemoryManagedRegistry` | Repositories and the managed registry |
| `fixedRandom(value)`, `sequentialIds()` | `Randomness`, `IdGenerator` |
| `testGuard(settings?)` | A real `AccessGuard` wired to in-memory doubles |
| `topologyDefaults` | Base values for building `Topology` fixtures |
| `fakeSession()`, `FakeSessionFactory` (`fakes.ts`) | A `ConnectionSession` and `SessionFactory` for manager and route tests |
| `MemoryVault`, `FakeProbe`, `FakeActive`, `MemoryAppState` (`connection-fakes.ts`) | Vault, connection probe, active manager and app state |
| `StaticConnectionResolver` | `ConnectionResolver` with fixed connections |
| `broker-builders.ts` | Builders for `Queue`, `Exchange` and `Binding` fixtures |

Because time, randomness and ids are injected, tests are deterministic: no sleeps, no real timers.

### Example

A protection test builds the real services on top of the fakes and asserts on `AppError` codes:

```ts
import { describe, expect, it } from 'vitest';
import { FakeBrokerAdmin } from '@/test/fake-broker-admin';
import { MemoryEventLog } from '@/test/fakes';
import { InMemoryManagedRegistry } from '@/test/in-memory-repository';
import { AccessGuard } from '../access/access-guard';
import { BindingService } from './binding-service';
import { ExchangeService } from './exchange-service';
import { defaultQueueSpec, QueueService } from './queue-service';

describe('QueueService', () => {
  it('exige confirmação do nome para apagar', async () => {
    const admin = new FakeBrokerAdmin();
    let now = 1;
    const guard = new AccessGuard(
      { readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] },
      new InMemoryManagedRegistry(),
      admin,
      { now: () => new Date(now++) },
    );
    const events = new MemoryEventLog();
    const exchanges = new ExchangeService(admin, guard, events);
    const queues = new QueueService(admin, guard, exchanges, new BindingService(admin, guard, events), events);

    await queues.create(defaultQueueSpec('demo'));
    await expect(queues.delete('demo', null)).rejects.toMatchObject({ code: 'PRECONDITION' });
    await queues.delete('demo', 'demo');
  });
});
```

Look at `src/application/broker/protection.test.ts` for complete, idiomatic examples.

## End-to-end tests (Playwright)

- Config: `playwright.config.ts`; specs in `e2e/dashboard.spec.ts` (canvas and Playground),
  `e2e/connections.spec.ts` (home screen and connection manager) and `e2e/tools.spec.ts` (tools); helpers in
  `e2e/support`.
- The global setup **recreates the vhost `flow-e2e`** and creates a temporary RabbitMQ user **`flow-e2e-user`**
  (tag `monitoring`, full permissions on `flow-e2e`) with a random password per run (`E2E_BROKER_USER_PASSWORD`,
  generated once and inherited by the workers). The setup **fails if that user already exists** instead of
  changing its password (remove a leftover from an interrupted run by hand). Teardown deletes the vhost and the
  user independently: nothing outside them is touched.
- Playwright starts `next start` on port **3210** with a clean `.e2e-data` dir, `RABBITMQ_URL` pointing to
  `flow-e2e` (the environment connection, activated on the first boot), auth enabled (admin + viewer credentials
  from `e2e/support/env.ts`) and the Management cache disabled.
- One worker, sequential (tests share the broker); 60 s per test, 15 s per expectation; 1 retry and HTML report on
  CI; traces and screenshots kept on failure.

```bash
docker compose up -d rabbitmq
npx playwright install chromium     # first time
npm run build
npm run e2e
```

Point to another broker with `E2E_RABBITMQ_URL`, `E2E_RABBITMQ_MGMT_URL`, `E2E_RABBITMQ_USER`, `E2E_RABBITMQ_PASS`.

### Current journeys

| Test | Covers |
| --- | --- |
| adds a scenario from the sidebar and messages flow through it | Scenario loading, live counts, simulation |
| scenarios are additive | Numbered instances, nothing deleted |
| deleting a queue requires typing its name | Typed confirmation |
| queues created outside the dashboard are read-only | External badge and disabled actions |
| the viewer profile can look but not change anything | Viewer profile |
| the search filter narrows the canvas | Filter |
| dead letters can be moved back to their original queue | DLQ move |
| the interface switches between English and Portuguese | i18n |
| a topology exported from the dashboard can be imported back | Export/import round trip |
| the home screen lists the environment connection, which cannot be edited | Home screen, env connection |
| a pasted URL creates a tested connection whose password never comes back | URL paste, connection test, password never returned, activation |
| a production connection opens read-only | Environment tag, per-connection read-only |
| writes for a connection that is no longer active are refused | `CONNECTION_CHANGED` binding |
| the viewer cannot activate connections | Viewer on connection routes |
| the routing tester shows where a message would go and highlights the path | Routing tester |
| the queue inspector shows the diagnosis and the trend | Diagnosis, history |
| the message browser reads, groups, exports and republishes dead letters | Message browser |
| the declaration code uses the exact queue arguments | Code generator |
| the health panel explains the checks and definitions.json exports the vhost | Health panel, definitions export |
| the environment diff compares the active vhost with another one, admins only | Environment diff |
| the command palette finds a queue and opens it (Ctrl+K) | Command palette |

### Writing E2E tests

- Use helpers from `e2e/support/dashboard.ts`: `open` (goes to `/canvas`), `expandPlayground` (opens the collapsed
  Playground section before using producers, consumers or scenarios), `activateEnv(request)` (the state the canvas
  specs expect), `node(page, id)`, `dialog`, `selectNode`, `loadScenario(request, key)` (fast setup through the
  API) and `resetAll(request)`.
- Direct API writes must send `await writeHeaders(request)`: the CSRF header plus `X-Connection-Id`,
  `X-Connection-Vhost` and `X-Connection-Session` (the epoch read from `/api/topology`), or the server answers 409
  `CONNECTION_CHANGED`. Specs that switch connections must re-activate the environment connection at the end.
- Start each test from a clean state (`resetAll`) since scenarios are additive.
- Select nodes by `data-id` (`queue:tasks-1`), dialogs by role; avoid CSS-module class names.
- Use `locale: 'en-US'` assumptions (the config sets it) unless testing the language switch.

## Docker image check

`npm run image:check -- <image>` checks the contents of a built image; it needs Docker but no broker. CI runs it on
every pull request ([CI/CD](../operations/ci-cd.md#image-check)). After changing the `Dockerfile`, `next.config.ts`,
fonts or production dependencies, run it locally:

```bash
docker build -t rabbitmq-flow .
npm run image:check -- rabbitmq-flow
```

## Definition of done for tests

- [ ] New or changed behavior has a unit test at the lowest layer that can express it.
- [ ] Any new broker-changing operation has protection tests (read-only, external, protected, confirmation, viewer).
- [ ] UI journeys that changed are covered or updated in `e2e/*.spec.ts`.
- [ ] `npm test` passes locally; for UI/broker changes `npm run build && npm run e2e` passes too.

## Related documents

- [Requirements](../product/requirements.md) (each requirement names its tests)
- [Coding conventions](conventions.md)
- [CI/CD](../operations/ci-cd.md)
