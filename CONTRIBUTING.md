# Contributing

Thanks for your interest! Issues and pull requests are welcome.

## Setup

```bash
docker compose up -d rabbitmq   # local broker
cp .env.example .env.local      # RABBITMQ_URL = the local broker (optional: connections can be added in the UI)
npm install
npm run dev                     # http://localhost:3000 (home screen; the canvas is at /canvas)
```

Before opening a PR:

```bash
npm run lint && npm run typecheck && npm test && npm run docs:check
# UI changes: also the end-to-end tests (needs the local RabbitMQ)
npm run build && npm run e2e
```

If your change affects how the dashboard looks, regenerate the README images with `npm run media` (needs ffmpeg).

The full developer documentation lives in [docs/](docs/README.md): start with
[Getting started](docs/development/getting-started.md), [Conventions](docs/development/conventions.md),
[Testing](docs/development/testing.md) and [Workflow](docs/development/workflow.md).

## Commits and pull requests

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/):
  `type(optional-scope): description`, e.g. `feat(topology): add export`, `fix(api): validate queue name`,
  `docs: update README`, `chore(deps): bump amqplib`. Common types: `feat`, `fix`, `docs`, `refactor`, `test`,
  `ci`, `build`, `chore`, `perf`, `style`. Mark breaking changes with `!` (`feat!: ...`) or a
  `BREAKING CHANGE:` footer.
- Nothing is pushed directly to `main`. Work on a branch named after the change type (`feat/...`, `fix/...`,
  `docs/...`) and open a pull request to `main`. The PR title also follows Conventional Commits.
- A maintainer reviews and merges the PR on GitHub.

## Architecture and conventions

- Clean Architecture (see [docs/architecture/overview.md](docs/architecture/overview.md)): `domain` depends on nothing; `application`
  only on `domain` and the ports; infrastructure implements the ports.
- **Every operation that changes the broker goes through the `AccessGuard`** (`src/application/access`). New routes
  that write to the broker use `route()` (writes are bound to the active connection), must respect read-only mode,
  external resources and protected names, and have tests (see `src/application/broker/protection.test.ts`).
  Broker-dependent services are built per connection in `src/server/session-factory.ts`.
- **Secrets never leave the server**: no API returns passwords or CA certificates, and error text that may contain
  URLs goes through `redactCredentials`.
- Operations that delete data require explicit confirmation of the resource name (`?confirm=<name>`).
- Routes that change anything are declared with `writes: true` (or are POST/PUT/PATCH/DELETE) so the viewer
  profile is denied and the action is audited.
- HTTP input is validated with zod in `src/shared/api/schemas.ts`.
- **Interface text is never hard-coded**: add a key to `src/i18n/en.ts` and its translation to `src/i18n/pt.ts`
  (a test checks that both dictionaries have the same keys and placeholders). Server errors and log events carry
  a `{ key, params }` message, translated at the edge.
- Code comments are in Portuguese.

## Documentation

- Documentation is part of the change: a PR that alters behavior, an endpoint, a variable, a dependency or the
  architecture updates the matching files in `docs/` in the same PR (find them with `grep -rl "<changed path>" docs/`).
- Every document follows [docs/documentation-guide.md](docs/documentation-guide.md) (front matter, one H1, *Related
  documents* last); `npm run docs:check` verifies it and the links, and CI runs it.
- New or reversed architectural decisions get an ADR in `docs/architecture/decisions/`.

## Changelog

[CHANGELOG.md](CHANGELOG.md) follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and
[Semantic Versioning](https://semver.org/). A PR with a user-facing change (feature, fix, security, removal) adds a
line under `## [Unreleased]`, in the matching group (`Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`,
`Security`). On release, that section is renamed to the version and date and a new empty `[Unreleased]` is added
(see the [release procedure](docs/operations/ci-cd.md#release-procedure)).
