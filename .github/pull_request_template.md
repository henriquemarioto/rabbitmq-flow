## What changes

## How to test

- [ ] PR title and commit messages follow Conventional Commits (`type(scope): description`)
- [ ] `npm run lint && npm run typecheck && npm test && npm run docs:check`
- [ ] UI changes: `npm run build && npm run e2e`, and new text added to both `src/i18n/en.ts` and `src/i18n/pt.ts`
- [ ] If the change touches the broker: it goes through the `AccessGuard` (READ_ONLY, external resources, PROTECTED_RESOURCES, viewer) and has tests
- [ ] User-facing change: entry under `[Unreleased]` in `CHANGELOG.md`
- [ ] Docs updated for changes in behavior, API, configuration, dependencies or architecture (see `docs/documentation-guide.md`)
