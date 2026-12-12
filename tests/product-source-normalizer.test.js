"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeAuthorizedProduct,
  normalizeReviewSources,
  safeHttpsUrl
} = require("../product-source-normalizer");

const source = {
  id: "partner-one",
  name: "Authorised Partner",
  url: "https://partner.co.uk",
  authorized: true
};

test("normalizes a valid authorised product into the YAS catalogue contract", () => {
  const result = normalizeAuthorizedProduct({
    id: "sku-100",
    title: "Sample Product",
    category: "Electronics",
    price: "1299.50",
    currency: "inr",
    buyUrl: "https://shop.co.uk/item/100",
    imageUrl: "https://cdn.co.uk/item/100.webp",
    trending: true,
    originalPrice: 1499,
    updatedAt: "2026-12-10T10:00:00.000Z"
  }, source);

  assert.equal(result.id, "partner-one:sku-100");
  assert.equal(result.price, 1299.5);
  assert.equal(result.currency, "INR");
  assert.equal(result.source, "partner-one");
  assert.equal(result.originalPrice, 1499);
  assert.equal(result.trending, true);
});

test("rejects products from sources not explicitly authorised", () => {
  assert.equal(normalizeAuthorizedProduct({
    id: "1", title: "Item", category: "Home", price: 10, currency: "INR"
  }, { ...source, authorized: false }), null);
});

test("rejects missing identity, invalid price and invalid currency", () => {
  const base = { id: "1", title: "Item", category: "Home", price: 10, currency: "INR" };
  assert.equal(normalizeAuthorizedProduct({ ...base, id: "" }, source), null);
  assert.equal(normalizeAuthorizedProduct({ ...base, price: -1 }, source), null);
  assert.equal(normalizeAuthorizedProduct({ ...base, price: "NaN" }, source), null);
  assert.equal(normalizeAuthorizedProduct({ ...base, currency: "RUP" }, source), null);
});

test("rejects unsafe and placeholder purchase or image URLs", () => {
  const base = { id: "1", title: "Item", category: "Home", price: 10, currency: "INR" };
  const result = normalizeAuthorizedProduct({
    ...base,
    buyUrl: "javascript:alert(1)",
    imageUrl: "https://example.com/image.png"
  }, source);
  assert.equal("buyUrl" in result, false);
  assert.equal("imageUrl" in result, false);
  assert.equal(safeHttpsUrl("http://shop.co.uk/item"), undefined);
  assert.equal(safeHttpsUrl("https://user:pass@shop.co.uk/item"), undefined);
  assert.equal(safeHttpsUrl("https://127.0.0.1/private"), undefined);
});

test("review metadata is bounded and unverified sources stay unverified", () => {
  const items = normalizeReviewSources([
    { platform: "Store", url: "https://reviews.co.uk/item", rating: 4.5, reviewCount: 20, verified: true },
    { platform: "Unknown", url: "javascript:alert(1)", rating: 9, reviewCount: -1, verified: true },
    null
  ]);
  assert.equal(items.length, 2);
  assert.equal(items[0].verified, true);
  assert.equal(items[0].rating, 4.5);
  assert.equal(items[1].verified, false);
  assert.equal("url" in items[1], false);
  assert.equal("rating" in items[1], false);
  assert.equal("reviewCount" in items[1], false);
});

test("requires a valid authorised provider identity and HTTPS source URL", () => {
  assert.equal(normalizeAuthorizedProduct(
    { id: "1", title: "Item", category: "Home", price: 10, currency: "INR" },
    { ...source, url: "http://partner.co.uk" }
  ), null);
});


test("authorised product identity and review evidence are normalised with explicit trust states", () => {
  const result = normalizeAuthorizedProduct({
    id: "identity-1", title: "Identity Product", category: "Home", price: 10, currency: "INR",
    brand: "Acme", manufacturer: { name: "Acme Ltd" },
    marketplace: { name: "Market One" },
    seller: { name: "Seller One", verified: true, evidenceUrl: "https://shop.co.uk/seller/one" },
    reviewSources: [{ platform: "Store A", url: "https://reviews.co.uk/item/1", rating: 4.5, reviewCount: 20, verified: true }]
  }, source);
  assert.equal(result.brand.name, "Acme");
  assert.equal(result.brand.identityStatus, "source-supplied");
  assert.equal(result.manufacturer.name, "Acme Ltd");
  assert.equal(result.seller.identityStatus, "source-evidenced");
  assert.equal(result.reviewSources[0].verification, "source-evidenced");
  assert.equal(result.reviewSources[0].verified, true);
});
