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
