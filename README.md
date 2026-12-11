# YAS Chat

**Author:** Aasan Das Mahant

YAS Chat is being built as a global product-discovery, shopping-intelligence and messaging platform. It is not a video platform. Product reviews are text-based.

## Current status

- Step 1 Home Screen foundation updated on `main`.
- Responsive desktop/mobile layout includes header, search, category navigation, product feed, side drawer and mobile bottom navigation.
- Category filtering, demo search, local demo Like/Save and product-specific share URL are implemented in the static UI.
- All catalogue entries are explicitly demo records. No real product, image, price, seller, rating, review, purchase link or affiliate offer is connected.
- Recommendation remains **Insufficient Data** until reliable evidence is connected.
- Sponsored demo placement is shown after every five visible product cards; no ad network or billing is active.
- Browser/Android/device tests remain pending. A GitHub commit is not a runtime test.

## Run locally

Open `public/index.html` in a browser or serve the repository with a lightweight static HTTP server. The Home Screen has no external dependencies.

## Build sequence

1. Home Screen, responsive layout and navigation
2. Product data model, feed and verified offer records
3. Like, comment, share, save and report workflows
4. Product detail and authorized image gallery
5. Manufacturer, brand, marketplace and seller identity
6. Authorized text-review ingestion and source attribution
7. Evidence-based recommendation engine
8. Affiliate links, referral tracking and commission ledger (proposed 30% share of actually received and approved platform commission, subject to partner terms)
9. Sponsored ads, ad inventory and admin controls
10. Authentication, accounts and private/group chat
11. Owner Admin, roles, permissions and audit security
12. Privacy Policy, Terms, About Us, commission policy and regional compliance
13. Integration, security, performance and automated tests
14. Production deployment, monitoring and phased global launch

## Data and trust rules

- Never invent a price, discount, company logo, seller, review, rating, commission or purchase link.
- Keep manufacturer, brand, marketplace and actual seller as separate fields.
- Show source and freshness for external facts.
- Do not label a review as a verified purchase without evidence.
- Do not let paid placement influence HIGH / MEDIUM / LOW recommendation outcomes.
- Use authorized APIs and feeds; do not scrape sources in violation of their terms.
- Do not claim an affiliate payout or user share is active until partner terms, tracking, reconciliation and payment verification are implemented.

## Runtime and scaling

The initial Home Screen is a static, dependency-free prototype. Backend, database, queues, cache, authentication, chat and infrastructure will be introduced in later steps with a lightweight implementation first and a documented path to cloud scaling.
