"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createServer } = require("../server");

async function withServer(run, products = [], extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yas-chat-"));
  const publicDir = path.join(dir, "public");
  fs.mkdirSync(publicDir);
  fs.writeFileSync(path.join(publicDir, "index.html"), "<h1>YAS Chat test</h1>");
  const dataFile = path.join(dir, "products.json");
  fs.writeFileSync(dataFile, JSON.stringify({ version: 1, products }));
  const server = createServer({ dataFile, publicDir, ...extra });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try { await run("http://127.0.0.1:" + address.port, { dir, publicDir, dataFile }); }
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

test("health endpoint fails closed when catalogue storage is invalid", async () => {
  await withServer(async (base, ctx) => {
    fs.writeFileSync(ctx.dataFile, "{broken");
    const response = await fetch(base + "/api/health");
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "CATALOGUE_UNAVAILABLE");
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

test("static responses include browser security headers", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    assert.match(response.headers.get("content-security-policy"), /object-src 'none'/);
    assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.match(response.headers.get("content-security-policy"), /script-src 'self'/);
    assert.match(response.headers.get("content-security-policy"), /style-src 'self'/);
    assert.doesNotMatch(response.headers.get("content-security-policy"), /unsafe-inline|unsafe-eval/);
    assert.equal(response.headers.get("permissions-policy"), "camera=(), microphone=(), geolocation=(), payment=()");
  });
});

test("malformed percent encoding returns 400 without crashing the server", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/%E0%A4%A");
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, "INVALID_PATH_ENCODING");
    const health = await fetch(base + "/api/health");
    assert.equal(health.status, 200);
  });
});

test("encoded traversal cannot read files outside the public directory", async () => {
  await withServer(async (base, ctx) => {
    fs.writeFileSync(path.join(ctx.dir, "private.txt"), "must-not-leak");
    const response = await fetch(base + "/%2e%2e%2fprivate.txt");
    assert.notEqual(response.status, 200);
    assert.doesNotMatch(await response.text(), /must-not-leak/);
  });
});

test("static HTTP methods remain read-only", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/", { method: "POST" });
    assert.equal(response.status, 405);
  });
});

test("Home Screen loads same-origin external assets for strict CSP", async () => {
  await withServer(async (base) => {
    const page = await fetch(base + "/");
    const html = await page.text();
    assert.match(html, /href="\/styles\.css"/);
    assert.match(html, /src="\/app\.js"/);
    const css = await fetch(base + "/styles.css");
    const js = await fetch(base + "/app.js");
    assert.equal(css.status, 200);
    assert.equal(js.status, 200);
    assert.match(css.headers.get("content-type"), /text\/css/);
    assert.match(js.headers.get("content-type"), /javascript/);
  });
});

test("health endpoint fails closed when catalogue file is missing", async () => {
  await withServer(async (base, ctx) => {
    fs.unlinkSync(ctx.dataFile);
    const response = await fetch(base + "/api/health");
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "CATALOGUE_UNAVAILABLE");
  });
});
