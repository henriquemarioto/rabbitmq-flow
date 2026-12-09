---
title: CI/CD
description: The GitHub Actions workflows (checks, Docker build, end-to-end tests, image release), Dependabot and the release procedure.
audience: contributors
sources:
  - .github/workflows/ci.yml
  - .github/workflows/release.yml
  - .github/dependabot.yml
  - .github/pull_request_template.md
  - .github/ISSUE_TEMPLATE/bug_report.md
  - CHANGELOG.md
last_reviewed: 2026-12-09
---

# CI/CD

Continuous integration runs on every pull request and on pushes to `main`; delivery is a container image published
to GitHub Container Registry when a version tag is pushed. Merging is always done by the maintainer on GitHub.

## CI workflow (`.github/workflows/ci.yml`)

Triggers: `pull_request` (any branch) and `push` to `main`. Permissions: `contents: read`.

| Job | Steps | Fails when |
| --- | --- | --- |
| `check` | Node 22 + npm cache → `npm ci` → `npm run lint` → `npm run typecheck` → `npm test` → `npm run docs:check` → `npm run build` | Lint error, type error, failing unit test, broken docs standard/link, build error |
| `docker` | Buildx → build the Dockerfile (no push, GitHub Actions cache) | The image does not build |
| `e2e` | Service container `rabbitmq:4-management` (user `flow/flow`, health-checked) → `npm ci` → install Chromium → `npm run build` → `npm run e2e`; on failure uploads `playwright-report` and `test-results` (7 days) | Any Playwright test fails (1 retry on CI) |

The E2E job uses a non-guest user because `guest` can only connect over loopback, and the runner reaches the
service container through the Docker network.

## Release workflow (`.github/workflows/release.yml`)

Trigger: push of a tag matching `v*`. Permissions: `contents: read`, `packages: write`.

1. QEMU + Buildx for multi-arch builds.
2. Log in to `ghcr.io` with `GITHUB_TOKEN`.
3. `docker/metadata-action` computes tags `X.Y.Z`, `X.Y` and `latest`.
4. Build and push for `linux/amd64` and `linux/arm64`, with GitHub Actions cache.

### Release procedure

1. Make sure `main` is green.
2. Open a normal PR (`chore(release): vX.Y.Z`) that:
   - renames `## [Unreleased]` in [CHANGELOG.md](../../CHANGELOG.md) to `## [X.Y.Z] - YYYY-MM-DD`, adds a new empty
     `## [Unreleased]` above it and updates the compare links at the bottom (for v1.0.0 the `[1.0.0]` section
     already exists: replace its `TBD` with the release date);
   - bumps `version` in `package.json` and `package-lock.json` (`npm version X.Y.Z --no-git-tag-version`).
3. After the maintainer merges it, tag the merge commit and push the tag:
   `git tag vX.Y.Z && git push origin vX.Y.Z`.
4. The tag triggers `release.yml`, which publishes the image to GHCR; check the *Release image* run and the package
   page on GitHub.

Versioning follows SemVer: breaking API/config changes (`feat!:`/`BREAKING CHANGE:`) bump the major. Entries are
added to the changelog's `[Unreleased]` section by the PRs that make the change ([CONTRIBUTING](../../CONTRIBUTING.md#changelog)).

## Dependabot (`.github/dependabot.yml`)

| Ecosystem | Schedule | Notes |
| --- | --- | --- |
| npm | weekly | Minor and patch updates grouped; ignores majors of `@types/node` (follows the Node runtime), `typescript` and `eslint` (not yet supported by `eslint-config-next`) |
| GitHub Actions | monthly | |
| Docker | monthly | Ignores Node base-image majors (only even LTS lines, upgraded by hand) |

Dependabot PRs go through the same CI and review; their titles do not follow Conventional Commits, so the maintainer
may edit the squash message.

## Repository templates

- **Pull request template** – checklist: Conventional Commits title, lint/typecheck/test, E2E and both i18n
  dictionaries for UI changes, `AccessGuard` + tests for broker changes, docs updated.
- **Bug report template** – environment, steps, expected vs. actual.

## Related documents

- [Workflow and agents](../development/workflow.md)
- [Testing](../development/testing.md)
- [Deployment](deployment.md)
