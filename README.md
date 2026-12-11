# YAS Chat

**Author:** Aasan Das Mahant

YAS Chat is a product-discovery, shopping-intelligence and messaging platform. It is not a video platform. Product reviews are text-based.

## Current implementation

- Responsive product-discovery Home Screen with category navigation, search, menu and mobile navigation.
- The Home Screen now loads product records from the read-only `GET /api/products` endpoint.
- Product cards open an accessible details panel backed by `GET /api/products/:id`; unknown IDs return 404 and invalid IDs are rejected.
- Purchase links are displayed only when the catalogue supplies a valid HTTP(S) URL, opened with `noopener noreferrer`.
- The public catalogue starts empty. No sample products, invented prices, sellers, ratings, reviews or purchase links are presented as real.
- Catalogue query supports text search, category filtering and bounded pagination.
- `GET /api/health` reports service and catalogue status.
- The catalogue API is read-only; no unauthenticated product-writing endpoint is exposed.
- Sponsored placements are labelled separately and do not affect recommendation outcomes. Ad inventory and billing are not connected.
- Like, save, comments, accounts and chat are not yet backed by user identity or a persistent user database.

## Run locally

Requires Node.js 20 or later.

```sh
npm test
npm start
```

Open `http://localhost:3000`.

## Catalogue data contract

The file `data/products.json` contains a versioned catalogue. It is intentionally empty until an authorised and verified product source is configured.

Each accepted record must have a stable string `id`, `title`, `category` and a non-empty `source`. Additional product attributes should include brand/manufacturer, seller, currency/price, authorised image URL, source timestamp and purchase URL only when supported by the source.

Do not add fake data to make the feed look populated. Do not claim a verified purchase, rating, discount, affiliate relationship or commission without evidence.

## Build sequence

1. Home Screen and navigation
2. Product data model, read-only catalogue API and Home Screen integration
3. Product detail endpoint and accessible details panel
4. Persistent saved products and interaction storage
5. Authorised product sources and verified offers
6. Manufacturer, brand, marketplace and seller identity
7. Attributed text-review ingestion
8. Evidence-based recommendation engine
9. Affiliate tracking and proposed 30% user share of actually received and approved platform commission, subject to partner terms
10. Sponsored ads and ad administration
11. Secure accounts and private/group chat
12. Owner Admin, roles, permissions and audit security
13. Privacy Policy, Terms, About and commission policy
14. Integration, security, performance, deployment and phased launch

## Production status

This is an early development build, not a production-ready service. No real product partner, payment provider, affiliate network, ad network, authentication provider or production database is connected. Runtime, Android browser, security and deployment tests must pass before launch.
