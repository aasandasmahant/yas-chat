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
  url: "https://partner.example.net",
  authorized: true
};

test("normalizes a valid authorised product into the YAS catalogue contract", () => {
  const result = normalizeAuthorizedProduct({
    id: "sku-100",
    title: "Sample Product",
    category: "Electronics",
    price: "1299.50",
    currency: "inr",
    buyUrl: "https://shop.example.net/item/100",
    imageUrl: "https://cdn.example.net/item/100.webp",
    originalPrice: 1499,
    updatedAt: "2026-12-10T10:00:00.000Z"
  }, source);

  assert.equal(result.id, "partner-one:sku-100");
  assert.equal(result.price, 1299.5);
  assert.equal(result.currency, "INR");
  assert.equal(result.source, "partner-one");
  assert.equal(result.originalPrice, 1499);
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
  assert.equal(normalizeAuthorizedProduct({ ...base, currency: "RUPEES" }, source), null);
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
  assert.equal(safeHttpsUrl("http://shop.example.net/item"), undefined);
  assert.equal(safeHttpsUrl("https://user:pass@shop.example.net/item"), undefined);
  assert.equal(safeHttpsUrl("https://127.0.0.1/private"), undefined);
});

test("review metadata is bounded and unverified sources stay unverified", () => {
  const items = normalizeReviewSources([
    { platform: "Store", url: "https://reviews.example.net/item", rating: 4.5, reviewCount: 20, verified: true },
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
    { ...source, url: "http://partner.example.net" }
  ), null);
});
