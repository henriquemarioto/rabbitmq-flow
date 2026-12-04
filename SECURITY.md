# Security policy

## Reporting vulnerabilities

Please do not open a public issue for security problems. Use
[GitHub private reporting](../../security/advisories/new) (**Security → Report a vulnerability** tab).
We will answer as soon as possible and agree on disclosure after the fix.

## Threat model (summary)

The dashboard holds RabbitMQ credentials and can change the broker. It was **not** made to be exposed to
the internet without protection:

- Set `AUTH_USERNAME`/`AUTH_PASSWORD` (and optionally a read-only `AUTH_VIEWER_*` profile) or put the dashboard
  behind an authenticating proxy (OAuth2 Proxy, Cloudflare Access, VPN…). Without it, anyone who can reach the
  port controls whatever the RabbitMQ user is allowed to do.
- Use HTTPS (TLS at the reverse proxy): Basic auth travels in clear text over an unencrypted connection.
- Use a RabbitMQ user with the **least privileges** on the vhost. For viewing only, combine `READ_ONLY=true`
  with a `monitoring`-tagged user that has read-only permissions.
- Message contents (queue peek, event log, exported files) are visible in the browser of whoever uses the dashboard.

Built-in protections: resources not created by the app are read-only by default, `PROTECTED_RESOURCES`,
typed name confirmation to delete/purge, viewer profile, audit log of every change and denied attempt,
an anti-CSRF header on writes and anti-clickjacking headers.
