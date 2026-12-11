# Step 5 — Consolidated account, session and saved-products audit

## Scope reviewed

This audit consolidates the previously merged Step 5 work:

- Step 5 / PR #4: account and session security foundation.
- Step 5B / PR #5: private per-user saved products.
- Step 5C / PR #6: Home Screen account markup and saved-products wiring corrections.
- Step 5D / PR #7: CSRF token refresh for returning sessions.
- Step 5E / PR #8: Login/Register, saved-products view and sign-out integration.

The existing Home Screen and product-only feed are retained.

## Changes in this consolidated hardening pass

- Parse request bodies as bounded byte buffers before UTF-8 decoding. This avoids corrupting valid multi-byte characters when network chunks split inside a UTF-8 sequence.
- Keep the JSON request-body size limit and fail oversized requests with HTTP 413.
- Bound the in-memory authentication rate-limit map to 10,000 client/action keys and prune expired entries when the cap is reached.
- Reject login attempts with overlong email or password input before running the expensive password hash operation.
- Add regression coverage for oversized requests, concurrent duplicate registration, rate limiting and concurrent saved-product writes.

## Security properties retained

- Passwords are stored as scrypt hashes with per-user random salts.
- Session tokens and CSRF tokens are cryptographically random; only their hashes are persisted.
- Session cookies are HttpOnly and SameSite=Lax; Secure is enabled in production.
- State-changing saved-product and logout requests require a session-bound CSRF token.
- Saved products are partitioned by authenticated user ID, deduplicated and capped at 500 per user.
- User data files are written with restrictive file permissions and atomic rename.

## Verification

The pull request must pass all Node tests and the headless Chrome Home Screen smoke test before merge. The checks must be evaluated on the final PR head, not an earlier commit.

## Remaining production requirements

This Step 5 implementation still uses local JSON files and per-process in-memory rate limiting. It is suitable as a lightweight single-instance development foundation, not yet a production multi-instance identity service. Before public production launch, move accounts/sessions/saved products to a transactional database, use a shared rate-limit store, add account recovery and email verification, define session/device management and retention, and perform deployment-level security review. No claim of production readiness is made by this audit.
