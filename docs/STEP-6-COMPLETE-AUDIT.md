# Step 6 — Product Discovery and Authorised Source Foundation

## Included sub-steps

- **6A — Product source contract:** strict product identity, non-negative price, valid ISO currency via the runtime Intl currency registry, safe HTTPS links, bounded review metadata.
- **6B — Provider adapters:** trusted server-only adapter registration. Browser requests cannot supply provider code, URLs, authorisation flags, or secrets. Unapproved/unsafe configurations are ignored.
- **6C — Discovery API:** GET /api/discover/products combines the existing catalogue with explicitly configured provider adapters; GET /api/discover/providers returns safe public metadata only.
- **6D — Search and pagination:** bounded query/category/source/currency/price filters, stable sorting, maximum page size of 50, offset cap, nextOffset and hasMore.
- **6E — Provider security and resilience:** provider calls have an abort timeout, per-process bounded cache, output cap and deduplication. Provider failures fail soft and do not take down stored-catalogue discovery. No credentials are returned.
- **6F — Home Screen integration:** debounced search and category selection use the discovery endpoint while preserving the existing product-only Home Screen and one sponsored placeholder after each five visible products.

## Provider activation requirements

No provider is enabled by default. To activate a provider, the deployment owner must supply a reviewed server-side adapter and confirm current partner/feed authorisation and terms. Secrets must be read by that adapter from deployment secret storage, never from client requests or committed files. This repository does not claim ClickBank, ShareASale, marketplace, review-platform, payment, or affiliate payout integration.

## Run and verify

```sh
node --check server.js
node --check product-source-normalizer.js
node --check product-discovery.js
npm test
bash scripts/chrome-smoke.sh
```

## Operational boundary

The provider cache and adapter timeout controls are per process. The catalogue remains the existing read-only JSON store. Multi-instance deployment, shared cache/rate limiting, transactional ingestion storage, provider-specific contract tests, monitoring, and moderation workflows remain launch requirements.
