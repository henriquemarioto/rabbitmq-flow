---
title: Technology stack
description: Languages, frameworks, libraries, infrastructure and tooling used by RabbitMQ Flow, with versions, purpose and upgrade notes.
audience: contributors
sources:
  - src/infrastructure/connections/vault-cipher.ts
  - src/infrastructure/rabbitmq/http-transport.ts
  - package.json
  - tsconfig.json
  - next.config.ts
  - eslint.config.mjs
  - vitest.config.mts
  - playwright.config.ts
  - scripts/third-party-notices.mts
  - scripts/check-image.sh
  - Dockerfile
  - .github/dependabot.yml
last_reviewed: 2026-12-10
---

# Technology stack

The project is deliberately small in dependencies: seven runtime packages. This page lists each technology, the
version range declared in `package.json`, why it is used and where. `package-lock.json` pins exact versions.

## Runtime

| Technology | Version | Purpose | Where |
| --- | --- | --- | --- |
| Node.js | ≥ 22 (`engines`), image `node:22-alpine` | Server runtime; native `fetch`, `node:crypto` (AES-256-GCM vault, `randomUUID`, SHA-256), `node:https` (Management API with a custom CA or without verification), `performance.now` | Everywhere on the server |
| TypeScript | ^5.9 | Strict typing for all code (`.ts`, `.tsx`, `.mts`) | `tsconfig.json` |
| Next.js | ^16.5 (App Router) | Serves the React UI, Route Handlers (`src/app/api`), the request proxy (`src/proxy.ts`) and the boot hook (`src/instrumentation.ts`); `standalone` output for Docker | `src/app`, `next.config.ts` |
| React / React DOM | ^19.3 | UI components (client components for the playground) | `src/features`, `src/ui` |
| @xyflow/react (React Flow) | ^13.0 | Interactive node/edge canvas: drag, connect, select, fit view | `components/canvas` |
| amqplib | ^2.4 | AMQP 0-9-1 client: connections (with TLS options), confirm channels, consume, `checkQueue`, `get`, connection tests | `infrastructure/rabbitmq/amqp-message-bus.ts`, `amqp-connection-probe.ts` |
| zod | ^4.6 | Validation of env vars, HTTP input, import files, persisted state and decrypted vault content; input types shared with the client | `infrastructure/config/env.ts`, `shared/api/schemas.ts`, `encrypted-connection-vault.ts` |
| server-only | ^0.0.1 | Build-time guard that keeps server modules out of client bundles | `server/container.ts`, `server/http/route-handler.ts` |
| next/font (Google) | bundled with Next | Space Grotesk and Space Mono, self-hosted at build time | `src/app/layout.tsx` |

No state-management, CSS-in-JS, i18n or HTTP client libraries are used: React state + context, CSS Modules with
custom properties, a small in-house i18n module and `fetch` cover those needs. The vault uses `node:crypto` instead
of a crypto library, and custom TLS uses `node:https` instead of `undici`
([ADR-0011](../architecture/decisions/0011-encrypted-connection-vault.md)). Sparklines are plain SVG and the code
generator renders text, so no chart or syntax-highlighting library is needed.

`next/image` optimization is disabled on purpose: `next.config.ts` sets `images.unoptimized` and excludes `sharp` and
`@img/*` (which carries the LGPL `libvips`) from the `standalone` output, so the Docker image does not distribute
them. npm still installs them locally as optional dependencies of Next.js.

## External systems

| System | Version | Interface |
| --- | --- | --- |
| RabbitMQ | 3.12+ / 4.x | AMQP 0-9-1 (5672, or 5671 with TLS) |
| RabbitMQ management plugin | same as broker | HTTP API (15672, or 15671 with TLS) |

The demo Compose file runs `rabbitmq:4-management-alpine` with `collect_statistics_interval = 1000` and
`loopback_users = none` (`rabbitmq/rabbitmq.conf`).

## Development and quality tooling

| Tool | Version | Purpose | Command |
| --- | --- | --- | --- |
| ESLint + eslint-config-next | ^9.39 / ^16.5 | Lint (Next core-web-vitals + TypeScript rules) | `npm run lint` |
| TypeScript compiler | ^5.9 | Type check only (`noEmit`) | `npm run typecheck` |
| Vitest | ^5.1 | Unit tests in Node (`src/**/*.test.ts`, `scripts/**/*.test.mts`, alias `@` → `src`) | `npm test` |
| Playwright | ^1.65 | End-to-end tests in Chromium against a real broker | `npm run e2e` |
| ffmpeg (external) | any recent | Turns captured frames into the README GIF | `npm run media` |
| Docs check (in-house) | — | Verifies docs front matter and relative links | `npm run docs:check` |
| License notices (in-house) | — | Generates `THIRD_PARTY_NOTICES` (git-ignored; the image build runs the same script) | `npm run licenses` |
| Image check (in-house) | — | Checks a Docker image's license files and the absence of `sharp`/`libvips` | `npm run image:check -- <image>` |

### TypeScript settings worth knowing

`strict`, `noUncheckedIndexedAccess` (indexing returns `T | undefined`), `noImplicitOverride`,
`noFallthroughCasesInSwitch`, `verbatimModuleSyntax` (use `import type` for types), `isolatedModules`, module
resolution `bundler`, path alias `@/*` → `src/*`.

## Build and delivery

| Technology | Purpose |
| --- | --- |
| Docker (multi-stage) | `deps` → `build` (`BUILD_STANDALONE=1`, license notices) → `runtime` (non-root `app` user, volume `/app/data`, `HEALTHCHECK` on `/api/health`) |
| Docker Compose | `docker-compose.yml` (broker + app, ports on 127.0.0.1) and `docker-compose.external.yml` (app only, `.env`) |
| GitHub Actions | CI (lint, typecheck, test, build, docs check, Docker build and image check, E2E) and release (multi-arch image to GHCR on `v*` tags) |
| Dependabot | Weekly npm (minor/patch grouped), monthly GitHub Actions and Docker |
| GitHub Container Registry | Publishes `ghcr.io/<owner>/<repo>` tagged `X.Y.Z`, `X.Y`, `latest` (amd64 + arm64) |

## Upgrade policy

- Node stays on the **even LTS** line; Docker base-image majors are upgraded by hand.
- `@types/node` majors follow the Node version actually used (ignored by Dependabot).
- TypeScript 7 and ESLint 10 majors are ignored until `eslint-config-next` supports them.
- Upgrading Next.js: read the official migration guide; check `src/proxy.ts`, `instrumentation.ts`,
  `next.config.ts` (`serverExternalPackages`, `output`, `images`, `outputFileTracingExcludes`) and run the full
  check suite including E2E. Also build the image and run `npm run image:check -- <image>`: the notices script reads
  Next.js internals (`dist/compiled` and the core-js polyfill) and fails if they move.
- Changing a `next/font/google` font in `src/app/layout.tsx`: add its license text as
  `scripts/licenses/<Import_Name>.txt` (e.g. `Space_Mono.txt`), or the notices script and the image build fail.
- Upgrading amqplib: review `AmqpMessageBus` (confirm callbacks, `return` events, channel errors) and run E2E.

## Related documents

- [Architecture overview](../architecture/overview.md)
- [CI/CD](../operations/ci-cd.md)
- [Getting started](../development/getting-started.md)
