---
title: Getting started
description: Local development setup, day-to-day commands and the project layout outside src/.
audience: contributors
sources:
  - package.json
  - CONTRIBUTING.md
  - docker-compose.yml
  - .env.example
last_reviewed: 2026-12-10
---

# Getting started

This page takes you from a fresh clone to a running development server, and lists the commands you will use every
day. Read [Coding conventions](conventions.md) and [Workflow](workflow.md) before your first pull request.

## Prerequisites

| Tool | Version | Why |
| --- | --- | --- |
| Node.js | 22+ (LTS) | Runtime and tooling |
| npm | bundled with Node | Dependencies (`package-lock.json` is committed) |
| Docker + Compose | recent | Local RabbitMQ |
| Git | any | |
| Chromium for Playwright | `npx playwright install chromium` | E2E tests and media capture |
| ffmpeg | optional | `npm run media` (README GIF) |
| GitHub CLI (`gh`) | optional | Opening pull requests from the terminal |

## Setup

```bash
git clone https://github.com/henriquemarioto/rabbitmq-flow.git
cd rabbitmq-flow
docker compose up -d rabbitmq     # broker only: AMQP 5672, Management UI http://localhost:15672 (guest/guest)
cp .env.example .env.local        # sets RABBITMQ_URL to the local broker (the environment connection)
npm install
npm run dev                       # http://localhost:3000
```

The app opens on the **home screen** (`/`). With `RABBITMQ_URL` set, the environment connection is activated on
the first boot and *Open* goes to the canvas (`/canvas`); without it (there is no default), add the broker with
*New connection* (for example by pasting `amqp://guest:guest@localhost:5672`). The Playground section of the
sidebar (producers, consumers, scenarios) is collapsed by default.

The dev server creates the container once (`src/instrumentation.ts`); HMR reuses it through `globalThis`. Local data
goes to `./data/` (git-ignored): the encrypted vault and its generated key (`connections.key`, the app warns about
it), `app-state.json` and one state file per connection and vhost under `state/`. Delete `data/` to start from
scratch (saved connections are lost and the app treats existing resources as external).

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Next.js in development mode |
| `npm run build` | Production build (`.next/`) |
| `npm start` | Production server (after the build) |
| `npm run lint` | ESLint (Next core-web-vitals + TypeScript, `consistent-type-imports`, no unused vars except `_`-prefixed) |
| `npm run typecheck` | `tsc --noEmit` with strict settings |
| `npm test` | Vitest unit tests (`src/**/*.test.ts`, `scripts/**/*.test.mts`) |
| `npm run e2e` | Playwright tests (requires `npm run build` and the local broker) |
| `npm run docs:check` | Validates docs front matter and relative links |
| `npm run licenses` | Generates `THIRD_PARTY_NOTICES` from the installed packages (the image build runs the same script) |
| `npm run image:check -- <image>` | Checks the license files and excluded packages of a local Docker image (requires Docker) |
| `npm run media` | Regenerates `docs/images/*` (requires build, broker, Chromium, ffmpeg) |

Before opening a PR: `npm run lint && npm run typecheck && npm test && npm run docs:check`, plus
`npm run build && npm run e2e` for UI or broker-behavior changes.

## Repository layout

| Path | Content |
| --- | --- |
| `src/` | Application code ([Architecture overview](../architecture/overview.md#source-tree)) |
| `e2e/` | Playwright specs and support (env, vhost setup, dashboard helpers) |
| `scripts/` | `capture-media.mts` (README images), `check-docs.mts` (docs standard), `third-party-notices.mts` and `licenses/` (image license notices), `check-image.sh` (image check) |
| `docs/` | This documentation and the README images |
| `rabbitmq/rabbitmq.conf` | Demo broker settings (fast statistics, guest over the network) |
| `.github/` | CI/release workflows, Dependabot, PR and issue templates |
| `.claude/agents/` | Specialized Claude Code agents ([Workflow](workflow.md#specialized-agents)) |
| `Dockerfile`, `docker-compose*.yml` | Container image and Compose setups |
| `CLAUDE.md`, `CONTRIBUTING.md`, `SECURITY.md` | Agent guidance, contribution rules, security policy |

Generated and ignored: `.next/`, `node_modules/`, `data/`, `.e2e-data/`, `test-results/`, `playwright-report/`,
`graphify-out/`, `THIRD_PARTY_NOTICES`.

## Exploring the code

- Start at `src/server/container.ts` (global services), `src/server/session-factory.ts` (what exists per active
  connection) and `src/app/api` (what the UI can do).
- For a feature, follow [Data flows](../architecture/data-flows.md).
- The project can also be explored with the graphify knowledge graph (`/graphify` in Claude Code); its output in
  `graphify-out/` is local only.

## Related documents

- [Coding conventions](conventions.md)
- [Testing](testing.md)
- [Workflow and agents](workflow.md)
- [Configuration](../reference/configuration.md)
