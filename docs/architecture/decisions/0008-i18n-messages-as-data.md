---
title: "ADR-0008: Dependency-free i18n with messages as data"
description: Why text is carried between layers as translation keys with parameters and translated only at the edge.
audience: contributors
sources:
  - src/i18n
  - src/domain/shared/errors.ts
last_reviewed: 2026-12-07
---

# ADR-0008: Dependency-free i18n with messages as data

## Status

Accepted.

## Context

The UI is bilingual (English, Brazilian Portuguese). Errors are produced deep in the domain/application layers and
events are stored in a log shared by users who may have chosen different languages. Translating at the source would
freeze one language into errors and events.

## Decision

- Dictionaries are flat objects (`src/i18n/en.ts` is the type source, `pt.ts` must match it).
- Code passes `Message = { key, params }` values; params may be nested messages.
- Translation happens at the edge: the HTTP layer translates errors with the `flow-locale` cookie; the UI
  translates everything else. `AppError.message` keeps an English rendering for server logs.
- No i18n library: `translate()` is a few lines with `{placeholder}` interpolation.

## Consequences

- Shared event log readable by each user in their language.
- Every new text needs a key in both dictionaries; `i18n.test.ts` enforces identical keys and placeholders.
- Zod's own messages stay English; custom schema messages are keys.

## Related documents

- [Internationalization](../../reference/i18n.md)
