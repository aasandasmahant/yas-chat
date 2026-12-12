# YAS Chat

**Author:** Aasan Das Mahant

YAS Chat is a product-discovery, shopping-intelligence and messaging platform. It is not a video platform. Product reviews are text-based.

## Current implementation

- Responsive product-discovery Home Screen with category navigation, search, menu and mobile navigation.
- The Home Screen loads product records from the read-only `GET /api/products` endpoint.
- Product cards open an accessible details panel backed by `GET /api/products/:id`.
- Purchase links are displayed only when the catalogue supplies a valid HTTP(S) URL, opened with `noopener noreferrer`.
- The public catalogue starts empty. No sample products, invented prices, sellers, ratings, reviews or purchase links are presented as real.
- Catalogue query supports text search, category filtering and bounded pagination.
- Read-only product endpoints reject writes; invalid product IDs and invalid query values are rejected.
- Step 4 adds restrictive browser security headers, safe static path decoding, real-path containment checks (including symlinks), bounded request targets and fail-closed health reporting.
- Sponsored campaign inventory can render clearly labelled placements after every five visible products; no ad network or advertiser billing is connected.
- Step 5 adds a minimal account/session foundation: email registration, scrypt password hashes, random opaque sessions stored as SHA-256 hashes, HttpOnly SameSite cookies, CSRF-token protected writes/logout, bounded JSON request bodies and per-IP authentication throttling.
- Step 5D adds `POST /api/auth/csrf` to rotate and return a fresh CSRF token for an existing authenticated session after a page reload; old CSRF tokens are invalidated.
- Step 5B adds authenticated private saved-product endpoints: list, save, duplicate-safe save and remove. Each record is scoped to the authenticated user; only catalogue product IDs are accepted, and cookie-authenticated writes require the session CSRF token.
- Saved-product persistence uses a private local JSON file for single-process development only; it is not production database storage.

## Run locally

Requires Node.js 20 or later.

```sh
npm test
npm start
```

Open `http://localhost:3000`.

## API and configuration policy

- No API keys, passwords, access tokens or private credentials belong in source code or Git history.
- Future external integrations must read credentials from deployment environment variables or a managed secret store; missing credentials must disable the integration safely.
- Do not commit `.env` files. Use placeholders only in documentation and keep real values on the server.
- Never expose administrative or write endpoints without authentication, authorization, CSRF protection where cookie sessions are used, rate limiting and audit logging.

## Catalogue data contract

The file `data/products.json` contains a versioned catalogue. It is intentionally empty until an authorised and verified product source is configured.

Each accepted record must have a stable string `id`, `title`, `category` and a non-empty `source`. Additional product attributes should include brand/manufacturer, seller, currency/price, authorised image URL, source timestamp and purchase URL only when supported by the source.

Do not add fake data to make the feed look populated. Do not claim a verified purchase, rating, discount, affiliate relationship or commission without evidence.

## Build sequence

1. Home Screen and navigation
2. Product data model, read-only catalogue API and Home Screen integration
3. Product detail endpoint and accessible details panel
4. Security baseline: safe request handling, static-file containment and browser security headers
5. Account/session foundation and private saved-product API
6. Authorised product discovery foundation and provider adapter contract
7. Private messaging foundation with participant-scoped access
8. Language and user preferences
9. Manufacturer, brand, marketplace and seller identity
10. Attributed text-review ingestion
11. Evidence-based recommendation engine
12. Affiliate tracking and proposed 30% user share of actually received and approved platform commission, subject to partner terms
13. Sponsored ads and ad administration
14. Owner Admin, roles, secure account controls and audit logging
15. Privacy Policy, Terms, About and commission policy
16. Integration, security, performance, deployment and phased launch

## Step 12 — affiliate tracking and referral attribution

- Authenticated members can obtain a unique referral link from their account panel.
- Referral visits are recorded through `/r/:code`; the referral cookie is HttpOnly, SameSite=Lax and expires after 30 days. A successful new registration may be attributed once to the referring member. Self-referrals and repeat attribution are rejected.
- Product purchase links route through `/go/:productId`; the destination is loaded from the verified catalogue record, unsafe URLs are rejected, and click records contain only product/source/referrer identifiers and timestamps. No arbitrary redirect URL is accepted.
- The private affiliate ledger supports idempotent commission reconciliation by trusted server-side code. Only an `approved` commission creates a 30% user-share amount; pending, reversed, duplicate or unlinked commissions do not create payable user share.
- Commission ingestion is intentionally not exposed as a public endpoint. No partner API, live commission feed, payment processor, withdrawal or payout is connected. The JSON ledger remains single-process development storage.

## Step 13 — sponsored campaigns and advertising administration

- The Home feed requests active campaigns from `GET /api/ads` and places a clearly labelled sponsored card after each five visible product records. Sponsored placements are separate from product evidence and recommendation scoring.
- Campaign records are stored in a private, atomic JSON store. Campaigns default to draft, require an advertiser, bounded creative text, HTTPS destination, and explicit UTC start/end dates; active campaigns are served only inside their schedule.
- Campaign administration is protected by the Owner Admin role system (Step 14), not a public or browser-exposed API key.
- Ad clicks use a server-side campaign ID redirect, not a caller-supplied destination. Click totals are stored; no impression billing, payment collection, ad network, targeting profiles or advertiser self-service portal is connected.
- The token-gated API is a temporary server-operator control, not the final Owner Admin. Step 14 must replace it with verified owner identity, role-based permissions, audit events, secret rotation and stronger operational controls before production advertising is enabled.
- No campaign is fabricated or preloaded. With an empty campaign store, the Home feed displays a labelled empty sponsored placement after every five products.

## Step 14 — Owner Admin, role permissions and account security

- Owner setup is a one-time bootstrap for an already registered and signed-in account. It requires a server-side `YAS_OWNER_BOOTSTRAP_TOKEN` with at least 32 characters, the authenticated session cookie and a valid CSRF token. The first successful bootstrap becomes the single immutable owner; subsequent bootstrap attempts are rejected.
- The owner can assign only the `admin`, `ads_manager`, `support` and ordinary `user` roles. No other account can grant roles or create another owner.
- Permissions are checked on the server for every admin request. The browser hides admin navigation for ordinary accounts, but hiding controls is not used as an access-control boundary.
- Owner/Admin can view a paginated account directory (50 per page, maximum 100), suspend or reactivate accounts, and revoke user sessions. Suspending an account removes its active sessions and blocks subsequent login until reactivated.
- Role changes, account status changes, session revocations, owner bootstrap and sponsored campaign changes are written to a bounded audit log.
- The ads administration API now requires an authenticated session, the `ads:manage` permission and CSRF validation for writes. The previous `YAS_AD_ADMIN_TOKEN` control is no longer used.
- Account and admin records are still stored in private single-process JSON files. Before production, migrate all account, role, audit and campaign data to a transactional database with backups, multi-instance consistency, verified owner recovery, email verification, monitoring and an operational incident process.
- The bootstrap token must be removed from the deployment environment immediately after the first successful owner setup. Do not commit it or place it in browser code.

### First Owner setup (server operator)

1. Generate a one-time secret on the server: `openssl rand -hex 32`.
2. Set that value as `YAS_OWNER_BOOTSTRAP_TOKEN` in the server environment and restart the service.
3. Register/sign in to the intended owner account and obtain its current CSRF token.
4. Send the one-time `POST /api/admin/bootstrap-owner` request with the signed-in session cookie, `X-YAS-Owner-Bootstrap-Token` header and JSON body `{"csrfToken":"<current-csrf-token>"}`.
5. After a successful response, remove `YAS_OWNER_BOOTSTRAP_TOKEN` from the environment and restart the service. The owner assignment remains in the private admin store.

## Step 15 — Privacy Policy, Terms, About and Commission Policy

- Adds public pages for the Privacy Policy, Terms of Service, About YAS Chat and Affiliate & Commission Policy.
- Adds an in-app About & Policies screen reachable from the existing left menu and three-dot About menu.
- The Privacy Policy describes account identifiers, password/session hashes, private messages, saved products, preferences, referral attribution, ad clicks, audit records, cookies, current JSON storage and missing retention/deletion workflows.
- The Terms explain beta status, account security, product-data limitations, user content, sponsored-placement labelling, external seller links and referral-programme limits.
- The Commission Policy explains that the proposed 30% member share is calculated from the platform's net affiliate commission actually received and approved, not from the product purchase price. Pending, reversed, refunded, fraudulent or unlinked amounts do not become payable.
- A proposed USD $10 equivalent payout threshold is documented as not active. No production affiliate partner, payment processor, withdrawal or payout service is connected.
- All policy pages are explicitly marked as drafts requiring operator contact details and qualified legal review before public launch. They do not claim legal compliance or create a current payout promise.

## Step 16 — integration, security, performance and deployment baseline

- Adds a truthful `GET /api/health` readiness report. It reports the active catalogue count, single-process JSON storage mode, disconnected provider/payment/ad integrations and explicit production blockers. A live process is not represented as production-ready.
- Adds bounded HTTP header/request/socket timeouts, a maximum header count and graceful SIGTERM/SIGINT connection draining.
- Adds optional trusted-proxy client address handling, disabled by default. It is enabled in the staging compose template only because the app binds to loopback and Nginx overwrites `X-Forwarded-For`.
- Adds HSTS only when `NODE_ENV=production` and `YAS_TRUST_PROXY_TLS=1` are both set behind a correctly configured HTTPS reverse proxy.
- Adds a minimal Node 22 non-root container, read-only container filesystem, dropped Linux capabilities, no-new-privileges, loopback-only port binding and a persistent private-data volume.
- Adds an Nginx TLS reverse-proxy example, environment template, Docker Compose staging profile and VPS operations guide.
- Extends CI tests for health disclosure, trusted-proxy behaviour, HTTP timeouts, Docker hardening templates, policy pages and the headless Chrome Home Screen.
- The deployment template is for single-instance staging/demo only. No VPS was provisioned or deployed by this change.

### Staging deployment

See [VPS staging deployment guide](deploy/README.md). Copy `.env.example` to `.env`, configure the one-time owner bootstrap secret on the VPS, then run `docker compose up -d --build`. The app binds to `127.0.0.1:3000` for Nginx and should not be exposed directly to the public internet.

### Production launch blockers

The health endpoint intentionally returns `productionReady: false`. Before real public launch, replace all private JSON stores with a transactional database; add email verification, password recovery, MFA/owner recovery and deletion workflows; complete legal review; connect and verify real product, affiliate, payment and advertising providers; implement backups, monitoring, abuse response and load testing; and complete independent security and Android-device testing. Do not treat the staging container as a production-ready service.

## Production status

Account, session, message, preference, referral, campaign and admin data are stored in private JSON files for a single-process development baseline. This is not suitable for multi-instance deployment, high concurrency or production personal-data storage. A containerised single-instance staging profile is available, but the health endpoint correctly reports that the system is not production-ready.

This is an early development build, not a production-ready service. Security headers, path checks and container hardening reduce specific risks but do not guarantee malware-free operation or eliminate all vulnerabilities. No production database, identity provider, product partner, payment provider, affiliate network or ad network is connected. Runtime, Android browser, security and deployment tests must pass before launch.

## Step 7 — private messaging foundation

- Authenticated conversation list and creation by an existing YAS Chat account email.
- Conversation membership is checked on every message read, send and read-receipt request; non-participants receive a not-found response.
- Sender identity is always derived from the authenticated session, never from request data.
- Messages are plain text, limited to 4,000 characters; JSON bodies are bounded, page size is limited, and per-account message/conversation creation throttles are applied.
- Cookie-session writes require the session CSRF token. Private chat records are stored separately under `data/private/chat-store.json` with restrictive directory/file permissions and atomic replacement.
- Unread counts and per-user read receipts are supported. The browser chat screen supports starting conversations, loading messages, sending and manual refresh.
- This is a single-process JSON persistence foundation. It is not yet a multi-instance database, end-to-end encrypted messenger, WebSocket/live-delivery service, push-notification system, attachment service or moderation/reporting platform. Do not expose it as a production-scale real-time messaging service until those systems are designed and deployed.

## Step 8 — language and user preferences

- Adds a Language & Display screen reachable from the left menu and the three-dot Settings menu.
- Core navigation and common interface labels have translations for English, Hindi, Spanish, French, Portuguese, Arabic, Bengali and Indonesian.
- Arabic applies right-to-left document direction; the other supported languages use left-to-right layout.
- Language, theme (system/light/dark) and compact-layout preferences can be saved locally for guests and synced to an authenticated account.
- `GET /api/preferences` reads the signed-in user's preferences; `PUT /api/preferences` validates and saves only the supported preference fields.
- Preference writes require the authenticated session's CSRF token. Preferences are scoped by account and stored in a separate private JSON file for single-process development.
- Product descriptions and chat messages remain in their original language. Automatic message translation, machine translation of catalogue content and translated partner feeds are not included.
- The eight-language interface dictionary currently covers core navigation and common labels, not every sentence or all future screens. New UI strings must be added to the dictionaries before claiming complete localization.
- Theme and compact-layout options are presentation preferences; they do not alter product ranking, sponsored placement, account permissions or privacy controls.



## Steps 9–11 — product identity, attributed reviews and evidence-based recommendations

- Step 9 adds bounded manufacturer, brand, marketplace and seller identity fields. Identity values remain labelled `source-supplied` unless an explicitly authorised adapter provides a safe evidence URL and an explicit verification flag; this is source evidence, not a legal guarantee.
- Step 10 normalizes review-source attribution, safe HTTPS URLs, bounded summaries, optional ratings/counts and valid publication dates. Unattributed or untrusted review data stays unverified; no external review scraping or translation is enabled.
- Step 11 calculates an evidence summary only from source-evidenced review records. It requires at least two distinct platforms and 20 attributed reviews before producing a positive, mixed or negative evidence label. Otherwise it returns Insufficient evidence. Scores are not guarantees and do not constitute personalised advice.
- Product list, discovery and detail responses expose the evidence summary; the details panel shows available maker/marketplace/seller fields. Missing identity fields remain omitted.
- These steps do not connect live manufacturer registries, marketplace feeds, review providers, affiliate networks, payments or advertising. Provider credentials and independently audited evidence are still required.
