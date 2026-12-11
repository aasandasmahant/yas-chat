"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createServer } = require("../server");

async function withServer(run, products = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yas-chat-"));
  const dataFile = path.join(dir, "products.json");
  fs.writeFileSync(dataFile, JSON.stringify({ version: 1, products }));
  const server = createServer({ dataFile, publicDir: path.join(__dirname, "..", "public") });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try { await run("http://127.0.0.1:" + address.port); }
  finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("health endpoint reports service and catalogue count", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/api/health");
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.productCount, 0);
  });
});

test("catalogue starts empty and never fabricates products", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/api/products");
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.products, []);
    assert.equal(body.pagination.total, 0);
  });
});

test("catalogue search and category filtering use stored records", async () => {
  const records = [
    { id: "real-1", title: "Headphones", category: "Electronics", brand: "Acme", source: "partner-feed" },
    { id: "real-2", title: "Running shoes", category: "Sports", source: "partner-feed" }
  ];
  await withServer(async (base) => {
    const response = await fetch(base + "/api/products?q=head&category=Electronics");
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.pagination.total, 1);
    assert.equal(body.products[0].id, "real-1");
  }, records);
});

test("invalid pagination and query values are rejected", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/api/products?limit=500");
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, "INVALID_CATALOGUE_QUERY");
  });
});

test("catalogue API is read-only", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/api/products", { method: "POST" });
    assert.equal(response.status, 404);
  });
});

test("product detail endpoint returns a stored verified record", async () => {
  const record = { id: "item-42", title: "Headphones", category: "Electronics", source: "partner-feed", brand: "Acme" };
  await withServer(async (base) => {
    const response = await fetch(base + "/api/products/item-42");
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.deepEqual(body.product, record);
  }, [record]);
});

test("product detail endpoint returns 404 for unknown product", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/api/products/missing-item");
    assert.equal(response.status, 404);
    assert.equal((await response.json()).code, "PRODUCT_NOT_FOUND");
  });
});

test("product detail endpoint rejects invalid encoded identifiers", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/api/products/%00");
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, "INVALID_PRODUCT_ID");
  });
});
