# YAS Chat — consolidated readiness and integration contract

**Owner / Author:** Aasan Das Mahant

This document consolidates the acceptance checks for the existing Steps 1–16. It does not create another product step and does not claim that unavailable external services are live.

## Product boundary and Home Screen

- YAS Chat is a product-discovery, shopping-intelligence and text-messaging product, not a video feed.
- Preserve the current responsive product-first Home Screen, category/search navigation, product details, account controls and sponsored placements.
- Product, seller, price, image, review and purchase-link fields must come from an authorised provider. An empty catalogue is safer than fabricated listings.
- Sponsored placements must remain explicitly labelled and separate from organic product evidence.
- API adapters must be server-side only. Never place partner credentials in browser code, HTML, public JSON, Git history or logs.

## Existing implementation and honest status

| Area | Current state | Acceptance before public production |
|---|---|---|
| Home and product UI | Responsive UI and Chrome smoke test | Real-device Android/iOS/browser accessibility and performance tests |
| Catalogue and details | Read-only local catalogue API | Authorised provider, schema mapping, freshness, deduplication and failure monitoring |
| Authentication | Scrypt password hashes, opaque hashed sessions, CSRF | Email verification, reset, MFA, credential abuse monitoring and recovery |
| Private saved products | Account-scoped API | Transactional database and deletion/retention controls |
| Messaging | Participant-scoped stored messages and read receipts | Transactional persistence, moderation/reporting, delivery queue, WebSocket/push if required, abuse controls |
| Preferences | 8 translated interface dictionaries | Translation review for every shipped UI string and locale-specific QA |
| Product trust/reviews | Normalisation and evidence-based scoring | Authorised review sources, provenance, rights, freshness and independent verification |
| Affiliate/referral | Attribution and internal ledger foundation | Partner approval, signed/imported statements, reconciliation, fraud review and payout provider |
| Sponsored ads | Campaign CRUD, schedule and click redirect | Advertiser identity, billing, impression/click integrity, consent and ad policy review |
| Owner Admin | Server-side roles, CSRF and audit records | MFA, owner recovery, immutable external audit, operational access review |
| Legal | Draft policy pages | Operator identity/contact details, jurisdictional review and approved final policies |
| Deployment | Hardened single-instance staging template | Production database, real VPS, TLS, backups, restore drill, monitoring, incident response and load/security tests |

## API-later integration contract

External API credentials are intentionally absent. When providers are selected, integrate only through server-side adapters that:

1. Have an explicit provider ID, legal/contractual authorisation, documented data rights and a fixed HTTPS base URL.
2. Read credentials from a secret manager or deployment environment, with startup validation and rotation instructions.
3. Apply request timeouts, bounded retries with jitter, concurrency limits, circuit breaking and provider-specific rate limits.
4. Validate and normalise every response; reject unsafe URLs, malformed prices/currencies, invalid identifiers and unsupported image sources.
5. Record provenance, provider ID, source timestamp, currency, locale and update time; never invent missing facts.
6. Cache public catalogue data safely, isolate user/private data, and expose provider health without exposing secrets.
7. Keep writes, commissions, refunds and payouts idempotent with immutable reconciliation references.
8. Provide contract tests using provider-approved fixtures and sandbox credentials before live activation.

No provider is considered connected merely because an adapter interface exists.

## Global localisation policy

- Current complete interface dictionaries: English, Hindi, Spanish, French, Portuguese, Arabic, Bengali and Indonesian.
- Do not claim 200+ translated languages. A locale becomes supported only after every visible interface string, validation/error message, email/template and accessibility label is translated and reviewed.
- Before enabling additional locales, add locale metadata (BCP 47 tag, display name, script, direction, plural rules and fallback), complete dictionaries, number/date/currency formatting, search normalization and RTL layout tests.
- Product descriptions and user messages remain in their source language until a separately authorised translation provider is integrated. Do not silently machine-translate legal, financial or product-safety claims.
- Use a reviewed translation workflow and versioned locale packs; missing keys must fall back visibly and safely to English rather than render blank strings.

## Production security and operations gate

- Use a transactional database with schema migrations, unique constraints, transaction boundaries, connection pooling and tested restore procedures. Do not run the current private JSON stores for real customer data or multiple instances.
- Add email verification, password reset, MFA, owner recovery, account export/deletion and documented retention.
- Enforce least privilege, CSRF, secure cookies, rate limits, request-size limits, output encoding, audit events and secret rotation.
- Complete privacy/legal review for every launch jurisdiction, including applicable privacy, consumer, advertising, affiliate disclosure, tax and payment obligations.
- Configure TLS, firewall, reverse proxy, backups, monitoring, alerting, vulnerability scanning, incident response and disaster recovery.
- Load-test realistic catalogue, search, messaging and admin traffic. Test Android low-memory devices and accessibility with keyboard/screen readers.
- Keep readiness false until every required control is evidenced by an operational test. A passing unit suite is not production certification.

## Verification command

Run `bash scripts/production-preflight.sh` from the repository root. It checks the Node 22 runtime, JavaScript and shell syntax, tracked environment-secret files, safe staging placeholders/container settings, and the complete Node test suite. The Chrome smoke test remains a separate CI job.

**Current launch decision:** NOT PRODUCTION READY. The app is a tested development/staging baseline. Do not store real customer, payment or commission data or promise live payouts until the gates above are completed.
