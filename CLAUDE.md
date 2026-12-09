# CLAUDE.md

Guidance for Claude Code (and other agents) working in this repository. The project is fully documented in
[docs/](docs/README.md): architecture, conventions, API, configuration, security model and workflow. Read the
relevant document before changing an area, and follow [CONTRIBUTING.md](CONTRIBUTING.md).

## Workflow for every request

Follow [docs/development/workflow.md](docs/development/workflow.md). In short:

1. **Classify** the request: question · docs-only · small fix · feature/behavior change · security-sensitive.
   Questions are answered without a branch (graphify first, then docs, then code).
2. **Branch** from an up-to-date `origin/main` (`git fetch` first): `feat/…`, `fix/…`, `docs/…`, `refactor/…`,
   `test/…`, `ci/…`, `chore/…`.
3. **Delegate to the specialized agents** in `.claude/agents/` (this file authorizes using them for any change):
   - `architect` – plan (skip for trivial changes);
   - `code-implementer` – implement the plan and apply review fixes;
   - `test-engineer` – add/run unit and E2E tests (always add a regression test for bug fixes);
   - `code-reviewer` – review every change before the PR;
   - `security-reviewer` – review when the change touches a security-sensitive path (below), adds a route, or
     upgrades a major dependency;
   - `docs-maintainer` – update `docs/`, READMEs, CONTRIBUTING and ADRs for any change in behavior, API,
     configuration, dependencies or architecture.
   Give each agent a precise brief (goal, branch, files, constraints) and relay its results; run independent
   reviews in parallel. Blocking review findings go back to `code-implementer`.
4. **Verify**: `npm run lint && npm run typecheck && npm test && npm run docs:check`, plus
   `npm run build && npm run e2e` for UI or broker-behavior changes. Report failures faithfully.
5. **Deliver**: Conventional Commits, push the branch, open a PR to `main` with the template filled in.

Security-sensitive paths: `src/proxy.ts`, `src/server/http/**`, `src/domain/access/**`, `src/application/access/**`,
`src/app/api/**` (new or changed routes), `src/shared/api/schemas.ts`, `src/infrastructure/config/env.ts`,
`src/infrastructure/audit/**`, `next.config.ts`, `Dockerfile`, `docker-compose*.yml`, `.github/workflows/**`.

## Git rules

- **Conventional Commits** for every commit message and PR title: `type(optional-scope): description`
  (`feat`, `fix`, `docs`, `refactor`, `test`, `ci`, `build`, `chore`, `perf`, `style`; `!` for breaking changes).
- **Never commit or push directly to `main`.** Create a branch, commit there, push, and open a pull request to `main`.
- **Never merge the pull request.** The maintainer reviews and approves it on GitHub.

## Non-negotiables

- Every broker change goes through `AccessGuard`; destructive operations require `?confirm=<name>`; writes are
  declared as writes (see [docs/security/security-model.md](docs/security/security-model.md)).
- Clean Architecture boundaries ([docs/architecture/overview.md](docs/architecture/overview.md)).
- No hard-coded UI text: keys in both `src/i18n/en.ts` and `src/i18n/pt.ts`.
- Code comments in Portuguese; identifiers, commits, PRs and docs in English.
- Docs follow [docs/documentation-guide.md](docs/documentation-guide.md) and are updated in the same PR as the code.

## graphify

This project can be explored with the graphify knowledge graph
(`/graphify` skill). Its output goes to `graphify-out/`, which is git-ignored (local cache and reports only).

- For questions about the codebase, its architecture or how files relate, check `graphify-out/graph.json` first:
  if it exists, use `/graphify query "<question>"` (or `path` / `explain`) before reading files by hand.
- After significant code changes, refresh the graph with `/graphify . --update` (re-extracts only changed files).
- If there is no graph yet, build it with `/graphify .`.
- Never commit anything from `graphify-out/`.
