# Security baseline

## Current controls

- The catalogue API is read-only and returns no user-specific data.
- Request targets are length-bounded; malformed percent-encoding and control characters are rejected.
- Static paths are checked lexically and after filesystem realpath resolution to prevent traversal and symlink escapes.
- Browser responses include Content Security Policy, frame denial, MIME sniffing protection, restrictive Permissions Policy and referrer policy.
- The health endpoint returns HTTP 503 if catalogue storage cannot be read.
- There are no third-party runtime packages at this stage.

## Secrets and integrations

Never put API keys, passwords, private tokens, signing keys or database credentials in source code, HTML, commits, logs or client-side JavaScript. Future server integrations must use environment variables or a managed secret store. Missing configuration must fail closed. Rotate any credential that has ever been committed.

## Limits

These controls are not a malware scanner and cannot guarantee that a device, hosting provider, dependency, browser or future integration is free of malware. Before production, add authenticated access, rate limits, CSRF protection for cookie-authenticated writes, secure password/session handling, dependency and secret scanning, backups, monitoring and an independent penetration test.


## Step 5 account/session baseline

- Passwords are stored as salted scrypt hashes; plaintext passwords are never persisted.
- Session cookies are opaque, HttpOnly, SameSite=Lax, and Secure when `NODE_ENV=production`; only SHA-256 session-token hashes are stored.
- Registration/login are throttled per IP in process memory. Logout requires the CSRF token returned at registration/login.
- Account/session data is written under `data/private/`, which is ignored by Git and created with restrictive directory/file modes where supported.
- The JSON store is single-process development storage only. It is not a transactional database and must not be used across multiple server replicas or as production persistence.
- Email verification, password reset, account recovery, user profile editing, persistent saved products, session revocation UI, and production database migration remain unimplemented.
- Set `NODE_ENV=production` behind correctly configured HTTPS before exposing the service; do not put secrets in browser code or Git.


## Private saved products (Step 5B)

- List operations require a valid session; create/delete operations also require the session CSRF token.
- A user can save only an ID present in the current verified catalogue; client-supplied product details are never trusted or persisted.
- Saved records are partitioned by authenticated user ID; duplicate saves do not create duplicate records.
- The local JSON persistence is single-process development storage only. Before production, move to a transactional database with per-user ownership constraints, backup/restore, migrations, and multi-instance concurrency tests.
