---
title: Workflow and agents
description: How a request becomes a merged change - branching, the agent pipeline (plan, implement, test, review, document), checks and pull requests.
audience: contributors
sources:
  - CLAUDE.md
  - CONTRIBUTING.md
  - .claude/agents
  - .github/pull_request_template.md
last_reviewed: 2026-12-09
---

# Workflow and agents

Every change, whether written by a person or by Claude Code, follows the same path: a branch, a plan, the
implementation, tests, reviews, documentation, local checks and a pull request that the maintainer merges. Claude
Code splits that path between **specialized agents** defined in `.claude/agents/`, each with a narrow job and only
the tools it needs.

## Git rules

- **Conventional Commits** for commits and PR titles: `type(scope): description` with `feat`, `fix`, `docs`,
  `refactor`, `test`, `ci`, `build`, `chore`, `perf`, `style`; `!` or a `BREAKING CHANGE:` footer for breaking
  changes.
- **Never commit to `main`.** Branch from an up-to-date `origin/main`: `feat/…`, `fix/…`, `docs/…`, `refactor/…`,
  `test/…`, `ci/…`, `chore/…`.
- **Never merge.** Open the PR to `main`; the maintainer reviews and merges on GitHub.
- One logical change per PR; keep unrelated refactors out.

## The pipeline

```mermaid
flowchart LR
  R["Request"] --> C{"Classify"}
  C -- "question" --> A["Answer<br/>(graphify / docs / code)"]
  C -- "change" --> B["Branch from origin/main"]
  B --> P["architect<br/>plan"]
  P --> I["code-implementer<br/>implement"]
  I --> T["test-engineer<br/>tests"]
  T --> V["code-reviewer<br/>+ security-reviewer (if sensitive)"]
  V -- "findings" --> I
  V -- "clean" --> D["docs-maintainer<br/>update docs"]
  D --> K["Checks<br/>lint · typecheck · test · docs:check<br/>(+ build · e2e)"]
  K --> PR["Commit · push · PR<br/>(maintainer merges)"]
```

| Step | Who | Output |
| --- | --- | --- |
| 1. Classify | Main session | Question, docs-only, small fix, feature/behavior change, or security-sensitive change |
| 2. Branch | Main session | `type/short-name` from `origin/main` |
| 3. Plan | `architect` | Affected layers/files, approach, tests to add, docs to update, risks. Skipped for trivial changes. |
| 4. Implement | `code-implementer` | Code following [conventions](conventions.md), with i18n keys and guard checks |
| 5. Test | `test-engineer` | New/updated unit and E2E tests; runs them and reports results |
| 6. Review | `code-reviewer` (always) and `security-reviewer` (when sensitive) | Findings ranked by severity; blocking findings go back to step 4 |
| 7. Document | `docs-maintainer` | Updated docs (`last_reviewed` bumped), a `CHANGELOG.md` entry under `[Unreleased]` for user-facing changes, new ADR when an architectural decision was made, `npm run docs:check` green |
| 8. Verify | Main session | `npm run lint && npm run typecheck && npm test && npm run docs:check`; plus `npm run build && npm run e2e` for UI/broker changes |
| 9. Deliver | Main session | Conventional commit(s), push, PR with the template filled in; never merge |

### Scaling the pipeline to the request

| Request | Steps |
| --- | --- |
| Question about the code | Answer only (use `graphify-out/` first if present, then docs and code). No branch. |
| Typo / docs-only | Branch → `docs-maintainer` → `docs:check` → PR |
| Small, local fix | Branch → implement directly → `test-engineer` (regression test) → `code-reviewer` → checks → PR |
| Feature or behavior change | Full pipeline |
| Touches auth, CSRF, headers, access rules, destructive operations, input validation, logging, Docker/CI permissions | Full pipeline **with** `security-reviewer` |
| Dependency upgrade | Branch → `code-implementer` (upgrade + fixes) → full checks incl. E2E → `security-reviewer` for majors → docs (stack page) → PR |

### Security-sensitive paths

`src/proxy.ts`, `src/server/http/**`, `src/domain/access/**`, `src/application/access/**`, any new or changed route
under `src/app/api/**`, `src/shared/api/schemas.ts`, `src/infrastructure/config/env.ts`,
`src/infrastructure/audit/**`, `next.config.ts` (headers), `Dockerfile`, `docker-compose*.yml`,
`.github/workflows/**`.

## Specialized agents

Defined in `.claude/agents/*.md` (Claude Code subagents). The main session delegates to them with a precise brief
(goal, branch, files, constraints) and relays their results.

| Agent | Role | Tools | Writes code? |
| --- | --- | --- | --- |
| `architect` | Turns a request into a plan that respects the architecture, safety rules and docs | Read-only (Read, Grep, Glob, Bash for inspection) | No |
| `code-implementer` | Implements the plan in the right layer, with zod validation, `AccessGuard`, i18n | Read, Edit, Write, Grep, Glob, Bash | Yes |
| `test-engineer` | Writes and runs Vitest/Playwright tests, including protection tests | Read, Edit, Write, Grep, Glob, Bash | Tests only |
| `code-reviewer` | Reviews the branch diff for correctness, architecture boundaries and conventions | Read-only | No |
| `security-reviewer` | Reviews the diff against the [security model](../security/security-model.md) and OWASP-style risks | Read-only | No |
| `docs-maintainer` | Updates `docs/`, README(s), CONTRIBUTING and ADRs following the [documentation guide](../documentation-guide.md) | Read, Edit, Write, Grep, Glob, Bash | Docs only |

Reviewers never edit files: they report findings (file, line, severity, scenario, suggested fix) and the
implementer applies them. That separation keeps reviews honest.

### Using an agent directly

In Claude Code you can also ask for one explicitly, e.g. *"use the security-reviewer agent on this branch"* or
*"have the test-engineer add tests for MessageMover"*.

## Pull request checklist

The PR template (`.github/pull_request_template.md`) asks for:

- Conventional Commits title and messages.
- `npm run lint && npm run typecheck && npm test && npm run docs:check`.
- UI changes: `npm run build && npm run e2e`, new text in both i18n dictionaries.
- Broker changes: through `AccessGuard`, with tests.
- Docs updated for any change in behavior, API, configuration or architecture.

## Related documents

- [Coding conventions](conventions.md)
- [Testing](testing.md)
- [Documentation guide](../documentation-guide.md)
- [CI/CD](../operations/ci-cd.md)
