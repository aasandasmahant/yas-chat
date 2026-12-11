# YAS Chat

**Author:** Aasan Das Mahant

YAS Chat is a product-discovery and shopping-intelligence application. It is not a video platform. Product reviews are text-based.

## Current status

- Step 1 started: fresh product-focused Home Screen foundation.
- Current UI is a layout prototype with clearly labelled demo products.
- No live product, price, company, seller, review, affiliate, advertising, authentication, or database integrations are active yet.
- Recommendation defaults to **Insufficient Data** until reliable evidence is connected.
- The three-dot menu is reserved for utility options; LOW / MEDIUM / HIGH are recommendation outcomes, not home-screen filters.
- Sponsored placements are intended after every five product cards and must remain distinct from editorial recommendations.

## Run locally

This first UI is a static HTML file. Open `public/index.html` in a browser, or serve the repository with any simple static HTTP server.

## Build sequence

1. Home Screen and responsive layout
2. Product card data model and feed
3. Like, comment, share, save, report
4. Product detail and image gallery
5. Manufacturer, brand, marketplace and seller identity
6. Text review ingestion and source attribution
7. Evidence-based recommendation engine
8. Affiliate links and commission ledger
9. Sponsored ad placement and admin controls
10. Authentication, user account and chat
11. Owner Admin, permissions and audit security
12. Integration, automated tests and release checks

## Data and trust rules

- Never invent a price, discount, company logo, seller, review, rating, commission, or purchase link.
- Keep manufacturer, brand, marketplace, and seller as separate fields.
- Show source and freshness for external facts.
- Do not label a review as a verified purchase without evidence.
- Do not let paid placement influence the HIGH / MEDIUM / LOW recommendation.
- Use authorized APIs and feeds; do not scrape sources in violation of their terms.

## Runtime

The initial Home Screen has no external dependencies and no backend. Backend and database choices will be introduced in later steps after the data model and security requirements are defined.
