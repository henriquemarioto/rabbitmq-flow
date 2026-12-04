# Contributing

Thanks for your interest! Issues and pull requests are welcome.

## Setup

```bash
docker compose up -d rabbitmq   # local broker
cp .env.example .env.local
npm install
npm run dev                     # http://localhost:3000
```

Before opening a PR:

```bash
npm run lint && npm run typecheck && npm test
# UI changes: also the end-to-end tests (needs the local RabbitMQ)
npm run build && npm run e2e
```

If your change affects how the dashboard looks, regenerate the README images with `npm run media` (needs ffmpeg).

## Architecture and conventions

- Clean Architecture (see the **Architecture** section of the README): `domain` depends on nothing; `application`
  only on `domain` and the ports; infrastructure implements the ports.
- **Every operation that changes the broker goes through the `AccessGuard`** (`src/application/access`). New routes
  that write to the broker must respect `READ_ONLY`, external resources and `PROTECTED_RESOURCES`, and have tests
  (see `src/application/broker/protection.test.ts`).
- Operations that delete data require explicit confirmation of the resource name (`?confirm=<name>`).
- Routes that change anything are declared with `writes: true` (or are POST/PUT/PATCH/DELETE) so the viewer
  profile is denied and the action is audited.
- HTTP input is validated with zod in `src/shared/api/schemas.ts`.
- **Interface text is never hard-coded**: add a key to `src/i18n/en.ts` and its translation to `src/i18n/pt.ts`
  (a test checks that both dictionaries have the same keys and placeholders). Server errors and log events carry
  a `{ key, params }` message, translated at the edge.
- Code comments are in Portuguese.
