---
title: "ADR-0009: Optional HTTP Basic auth with admin/viewer profiles"
description: Why authentication is optional HTTP Basic with two fixed profiles, enforced in the Next.js proxy.
audience: contributors
sources:
  - src/proxy.ts
  - src/server/http/request-guard.ts
  - src/server/http/route-handler.ts
last_reviewed: 2026-12-07
---

# ADR-0009: Optional HTTP Basic auth with admin/viewer profiles

## Status

Accepted.

## Context

Local demos need zero setup, while shared deployments need at least a password and often a read-only audience.
Organizations that need SSO already run identity-aware proxies. A user database would be disproportionate.

## Decision

- No credentials configured → no authentication, everyone is an anonymous admin, and a warning is logged.
- `AUTH_USERNAME/AUTH_PASSWORD` enable HTTP Basic for the whole app except `/api/health` and `/api/ready`;
  `AUTH_VIEWER_*` add a read-only profile.
- Authentication runs in `proxy.ts` with constant-time comparisons; the session is forwarded to routes in
  internal headers that are always stripped from client requests.
- Routes without a valid session header fail safe (viewer when auth is configured).
- SSO is delegated to a reverse proxy.

## Consequences

- Simple to deploy; works with any HTTP client and with Playwright `httpCredentials`.
- Requires TLS in front (Basic sends credentials on every request); there is no logout or lockout.
- Only two roles; finer-grained authorization would need a new decision.

## Related documents

- [Security model](../../security/security-model.md)
