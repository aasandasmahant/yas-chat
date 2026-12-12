# YAS Chat — Home feed and API secret architecture

Owner: Aasan Das Mahant

## Home feed acceptance contract

- Keep the existing product discovery application and its working chat, saved-product, product-detail, affiliate and sponsored-ad flows.
- Use a YouTube-inspired application shell: fixed top header and search, horizontal category chips directly below it, left navigation drawer, and bottom navigation on small screens.
- The product feed is a vertical, single-column sequence of large product cards that scrolls upward/downward like a Shorts browsing experience. It is a product feed, not video content.
- Product cards may display only provider-supplied, validated HTTPS product images, title, brand/company, category, price and currency, source provenance, evidence status, save/share/details actions and a safe purchase route.
- Insert a clearly labelled sponsored placement after each five organic product cards. Ads never change organic evidence ranking.
- Categories include All, Trending, Electronics, Fashion, Home, Beauty, Sports and Remix. Trending must not be fabricated: it is shown only when an authorised provider supplies a verified trending signal. Remix is a normal product category/collection.
- Price filters All/Low/Medium/High are independent of category. Low/Medium/High are relative thirds within each currency in the currently loaded result set; they are not quality ratings and must not compare different currencies.
- Preserve empty states when no authorised products or trending signals are available.

## API credential architecture

### Rule
The Owner Admin UI is a control surface, never the credential vault. API secrets must not be stored in frontend code, HTML, localStorage, browser storage, public JSON, Git history, ordinary logs, or an unencrypted application database.

### Production design
1. Owner signs in using the approved identity provider and completes step-up MFA/passkey.
2. Owner Admin calls a server-side API integration control endpoint. The endpoint checks the Owner role, explicit permission, CSRF/origin protection, re-authentication/step-up freshness, input schema, rate limits and audit context.
3. The API integration service obtains secret material from the hosting provider's managed secret manager (AWS Secrets Manager, Google Secret Manager, Azure Key Vault, or HashiCorp Vault) using a workload identity/service account with least privilege.
4. Runtime backend services read only the specific secret version they need. Frontend never receives secret values. Admin UI displays provider, secret reference/version, connection state, last validation time, rotation due date and masked fingerprint only.
5. Secret rotation creates a new version, validates it, switches the backend reference, and revokes the old provider key. Emergency revoke is documented and audited.
6. Logs contain provider IDs, request IDs, status codes and redacted error codes only; never headers, request bodies or secret values.
7. Apply per-provider rate limits, spend quotas/alerts, network egress allowlists where supported, HTTPS, timeouts, bounded retries and circuit breakers.
8. Use immutable/external audit retention and alert on unusual secret reads, failed auth, unusual spend and unexpected provider traffic.

### Staging and no-provider mode
- Until a managed secret manager and workload identity are provisioned, use deployment-level server secrets (never client environment variables) for a small number of staging credentials.
- .env is a local/staging fallback only, excluded from Git, with restrictive filesystem permissions. .env.example contains names/placeholders only.
- Do not add a UI that writes API keys into the current JSON stores. The current app uses single-process private JSON persistence and is explicitly not production-ready.
- The Owner Admin may show integration status as Not configured/Connected/Error without exposing or collecting secret values until the vault adapter is deployed.
- No external provider is live until its contract, data rights, credentials, sandbox tests, quotas and production approval are verified.

## Production gates

This design does not certify production readiness. Before real users or money: migrate private JSON stores to a transactional database, implement the approved Google/Facebook OAuth flow and consent records, provision a VPS and managed secrets, complete provider integrations, MFA/owner recovery, monitoring, backups/restore tests, load tests, legal review and independent security assessment.

## Verification note

The Chrome smoke test asserts the current empty-catalogue state and the existing Node preflight checks syntax and the complete unit test suite. Re-run both after any Home Screen or catalogue contract change.
