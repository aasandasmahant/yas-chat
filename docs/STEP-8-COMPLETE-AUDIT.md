# Step 8 — consolidated language and preferences audit

**Author:** Aasan Das Mahant

## Substeps

- **8A — Preference contract:** validated language, theme and compact-layout fields with safe defaults.
- **8B — Private persistence:** per-user preference records in a separate private JSON store, atomic replacement and serialized writes.
- **8C — Authenticated API:** GET and PUT endpoints; unauthenticated reads/writes rejected; writes require CSRF; unsupported fields and values rejected.
- **8D — Language screen:** reachable from left navigation and three-dot Settings menu; eight selectable languages with native-language labels.
- **8E — Localization and accessibility:** core UI labels translated; document language and RTL direction updated for Arabic; responsive controls and status feedback.
- **8F — Device/account sync and verification:** guest preferences saved on the current device; signed-in preferences saved to the account; API tests cover access control, CSRF, validation, persistence and isolation.

## Supported languages

English (en), Hindi (hi), Spanish (es), French (fr), Portuguese (pt), Arabic (ar), Bengali (bn) and Indonesian (id).

## API

- GET /api/preferences — authenticated account preference read.
- PUT /api/preferences — authenticated update with csrfToken; accepted fields: language, theme, compactMode.

## Security and privacy

- Preferences are private to the authenticated account.
- Guest preferences are held only in the browser's local storage on that device.
- Server updates require a valid session and CSRF token.
- Unknown keys and invalid language/theme/boolean values are rejected.
- The private JSON store is a single-process development store, not a multi-instance production database.

## Known limitations

- Localization covers core navigation and common labels, not every interface sentence.
- Product descriptions and user messages are not automatically translated.
- No third-party machine-translation API or provider is connected.
- No preference export, cross-device sync for guests, or admin override is provided.
- RTL layout has basic direction support; full Arabic typography and every complex component still require dedicated visual QA.

## CI verification

The pull request must pass Node syntax checks, the full Node test suite and the existing headless Chrome Home Screen smoke test. Merge only after all required checks pass on the exact PR head SHA. Verify the main-branch run after merge.
