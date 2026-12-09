---
title: "ADR-0011: Encrypted connection vault"
description: Why saved connections live in an AES-256-GCM encrypted file in DATA_DIR, how the key is obtained and what happens when it cannot be read.
audience: contributors
sources:
  - src/infrastructure/connections/vault-cipher.ts
  - src/infrastructure/connections/vault-key.ts
  - src/infrastructure/connections/encrypted-connection-vault.ts
  - src/infrastructure/persistence/atomic-write.ts
  - src/infrastructure/rabbitmq/http-transport.ts
  - src/application/connections/connection-service.ts
  - src/application/ports/connections.ts
last_reviewed: 2026-12-09
---

# ADR-0011: Encrypted connection vault

## Status

Accepted.

## Context

The app became a local management tool that can switch between several brokers without a restart. The user saves
connections (host, port, vhost, username, password, Management URL, TLS options, environment tag and protections)
from the UI, so the server must keep RabbitMQ passwords on disk. The tool usually runs as one container or one
`npm run dev` process with a `DATA_DIR` volume and no other infrastructure.

Alternatives considered:

- **OS keychain** – not available in Docker or on headless servers.
- **Plain JSON with mode `0600`** – any backup or copy of `DATA_DIR` leaks every password.
- **A key derived from a passphrase (KDF)** – needs an unlock step in the UI on every restart; out of scope for a
  single-user tool.

## Decision

- Saved connections live in `DATA_DIR/connections.vault.json`, encrypted with **AES-256-GCM** from `node:crypto`.
  Every write uses a new random 12-byte IV; the 16-byte auth tag is stored; the AAD is `rabbitmq-flow-vault:1`.
- The file is a versioned envelope: `{ format: "rabbitmq-flow-vault", version: 1, cipher: "aes-256-gcm", keyId,
  iv, tag, data }` (binary fields in base64). `keyId` is the first 8 hex characters of the key's SHA-256, so a
  wrong key is reported as `keyMismatch` instead of `tampered`.
- The key comes from `CONNECTIONS_ENCRYPTION_KEY` (32 bytes, hex or base64). Without it, a random key is generated
  once in `DATA_DIR/connections.key` (temporary file with mode `0600`, `fsync`, then `link`, so an existing key is
  never overwritten) and the app warns at startup, on the home screen and in `/api/health`.
- Writes are synchronous and atomic (unique temporary file, `fsync`, rename, mode `0600`).
- Passwords are **write-only**: no API response contains them; summaries carry `hasPassword` and `endpoint.tls.hasCa`
  instead of the password and the CA PEM. A saved password is only sent to the endpoint and TLS settings it was
  saved with.
- If the file cannot be decrypted (other key, tampered file, unknown format), the vault becomes **locked**:
  saved connections are not listed, writes are refused (`vault.locked`) and the file is **never overwritten**, so
  the right key can still read it.
- TLS customization (own CA, skip verification) for the Management API uses a small `node:https` transport
  (`http-transport.ts`) instead of adding the `undici` dependency.

## Consequences

- Copies of `DATA_DIR` without the key do not reveal passwords; the key file and the vault must be backed up
  together (or the key kept in `CONNECTIONS_ENCRYPTION_KEY`).
- Losing or changing the key makes saved connections unreadable; there is no rotation or recovery command yet.
- The key file lives next to the vault by default, which protects against leaked backups of the vault only, not
  against someone who can read the whole volume. Servers should set `CONNECTIONS_ENCRYPTION_KEY` from a secret
  store.
- Vault connections use one username and password for both AMQP and the Management API; separate Management
  credentials exist only for the environment connection.

## Related documents

- [ADR-0012: Active connection context](0012-active-connection-context.md)
- [Security model](../../security/security-model.md)
- [Configuration](../../reference/configuration.md#saved-connections)
- [Data model](../../reference/data-model.md#connection-vault-connectionsvaultjson)
