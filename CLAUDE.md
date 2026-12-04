# CLAUDE.md

Guidance for Claude Code (and other agents) working in this repository. Project setup, architecture and code
conventions live in [CONTRIBUTING.md](CONTRIBUTING.md) and the README — follow them.

## Git workflow

- **Conventional Commits** for every commit message and PR title: `type(optional-scope): description`
  (`feat`, `fix`, `docs`, `refactor`, `test`, `ci`, `build`, `chore`, `perf`, `style`; `!` for breaking changes).
- **Never commit or push directly to `main`.** Create a branch (`feat/...`, `fix/...`, `docs/...`), commit there,
  push, and open a pull request to `main`.
- **Never merge the pull request.** The maintainer reviews and approves it on GitHub.
- Before opening the PR, run the checks listed in CONTRIBUTING.md (`npm run lint && npm run typecheck && npm test`,
  plus `npm run build && npm run e2e` for UI changes).

## graphify

This project can be explored with the graphify knowledge graph
(`/graphify` skill). Its output goes to `graphify-out/`, which is git-ignored (local cache and reports only).

- For questions about the codebase, its architecture or how files relate, check `graphify-out/graph.json` first:
  if it exists, use `/graphify query "<question>"` (or `path` / `explain`) before reading files by hand.
- After significant code changes, refresh the graph with `/graphify . --update` (re-extracts only changed files).
- If there is no graph yet, build it with `/graphify .`.
- Never commit anything from `graphify-out/`.
