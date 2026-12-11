# Step 6A — Authorised Product Source Contract

## Scope

This step adds a small Node.js-only normalisation boundary for future authorised product providers. It does not connect ClickBank, ShareASale, marketplaces, review platforms, or any external API.

## Safety and data rules

- A provider must be explicitly marked `authorized: true` by trusted server configuration.
- Provider credentials must never be accepted from the browser or stored in source code.
- Product IDs are namespaced by provider ID to avoid collisions.
- A product is rejected if its ID, title, category, numeric non-negative price, or ISO 4217 currency code is invalid.
- Product, image, source, and purchase URLs are accepted only as HTTPS URLs without embedded credentials or local/placeholder hosts.
- Review metadata is bounded; invalid ratings and counts are discarded, and a source is marked verified only when the trusted provider marks it verified and supplies a safe HTTPS URL.
- No provider fetcher, scheduled ingestion, catalogue write route, or live offer is enabled by this contract.

## Verification

Run:

```sh
node --check product-source-normalizer.js
node --test tests/product-source-normalizer.test.js
npm test
```

## Remaining work before live provider activation

1. Confirm each partner's current API/feed approval and terms.
2. Add server-side credentials through deployment secret management.
3. Implement provider-specific fetchers with timeouts, response-size limits, retry budgets, and rate limits.
4. Add deduplication, price freshness, currency handling, source attribution, and audit records.
5. Add authenticated ingestion and moderation controls.
6. Run integration tests against approved provider sandbox/test data before enabling production ingestion.

This contract is a development foundation, not a live product feed or production-ready ingestion service.
