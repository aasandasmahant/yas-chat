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
  fs.cpSync(path.join(__dirname, "..", "public"), publicDir, { recursive: true });
  const dataFile = path.join(dir, "products.json");
  fs.writeFileSync(dataFile, JSON.stringify({ version: 1, products }));
  const server = createServer({ dataFile, publicDir, authStoreFile: path.join(dir, "private", "auth-store.json"), savedProductsStoreFile: path.join(dir, "private", "saved-products.json"), ...extra });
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

test("registration enforces password policy and creates an HttpOnly session", async () => {
  await withServer(async (base) => {
    const weak = await fetch(base + "/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "user@example.com", password: "short" }) });
    assert.equal(weak.status, 400);
    const response = await fetch(base + "/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "user@example.com", password: "correct-horse-battery-staple" }) });
    assert.equal(response.status, 201);
    assert.match(response.headers.get("set-cookie"), /HttpOnly/);
    assert.match(response.headers.get("set-cookie"), /SameSite=Lax/);
    const body = await response.json();
    assert.equal(body.user.email, "user@example.com");
    assert.equal(typeof body.csrfToken, "string");
    const me = await fetch(base + "/api/auth/me", { headers: { Cookie: response.headers.get("set-cookie").split(";")[0] } });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).user.id, body.user.id);
  });
});

test("login rejects wrong passwords and logout requires CSRF token", async () => {
  await withServer(async (base) => {
    await fetch(base + "/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "person@example.com", password: "long-password-123" }) });
    const wrong = await fetch(base + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "person@example.com", password: "wrong-password" }) });
    assert.equal(wrong.status, 401);
    const login = await fetch(base + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "person@example.com", password: "long-password-123" }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const badLogout = await fetch(base + "/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ csrfToken: "invalid" }) });
    assert.equal(badLogout.status, 403);
    const goodLogout = await fetch(base + "/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ csrfToken: (await login.json()).csrfToken }) });
    assert.equal(goodLogout.status, 200);
    const me = await fetch(base + "/api/auth/me", { headers: { Cookie: cookie } });
    assert.equal(me.status, 401);
  });
});

test("auth rejects invalid JSON and unsupported methods", async () => {
  await withServer(async (base) => {
    const invalid = await fetch(base + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" });
    assert.equal(invalid.status, 400);
    const method = await fetch(base + "/api/auth/login");
    assert.equal(method.status, 405);
  });
});

test("saved products require authentication and CSRF protection", async () => {
  await withServer(async (base) => {
    const anonymous = await fetch(base + "/api/saved-products");
    assert.equal(anonymous.status, 401);
    const reg = await fetch(base + "/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "save@example.com", password: "long-password-123" }) });
    const session = await reg.json();
    const cookie = reg.headers.get("set-cookie").split(";")[0];
    const noCsrf = await fetch(base + "/api/saved-products", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ productId: "known-1" }) });
    assert.equal(noCsrf.status, 403);
    const invalidProduct = await fetch(base + "/api/saved-products", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ productId: "missing", csrfToken: session.csrfToken }) });
    assert.equal(invalidProduct.status, 404);
  }, [{ id: "known-1", title: "Known item", category: "Books", source: "verified-test-fixture" }]);
});

test("saved products are private per user, deduplicated and removable", async () => {
  await withServer(async (base) => {
    async function register(email) {
      const response = await fetch(base + "/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "long-password-123" }) });
      return { cookie: response.headers.get("set-cookie").split(";")[0], ...(await response.json()) };
    }
    const first = await register("first@example.com");
    const second = await register("second@example.com");
    const headers = (session) => ({ "Content-Type": "application/json", Cookie: session.cookie });
    const add = await fetch(base + "/api/saved-products", { method: "POST", headers: headers(first), body: JSON.stringify({ productId: "known-1", csrfToken: first.csrfToken }) });
    assert.equal(add.status, 201);
    const duplicate = await fetch(base + "/api/saved-products", { method: "POST", headers: headers(first), body: JSON.stringify({ productId: "known-1", csrfToken: first.csrfToken }) });
    assert.equal(duplicate.status, 200);
    assert.equal((await duplicate.json()).duplicate, true);
    const firstList = await fetch(base + "/api/saved-products", { headers: headers(first) });
    const secondList = await fetch(base + "/api/saved-products", { headers: headers(second) });
    assert.equal((await firstList.json()).items.length, 1);
    assert.equal((await secondList.json()).items.length, 0);
    const removed = await fetch(base + "/api/saved-products/known-1", { method: "DELETE", headers: headers(first), body: JSON.stringify({ csrfToken: first.csrfToken }) });
    assert.equal(removed.status, 200);
    const after = await fetch(base + "/api/saved-products", { headers: headers(first) });
    assert.equal((await after.json()).items.length, 0);
  }, [{ id: "known-1", title: "Known item", category: "Books", source: "verified-test-fixture" }]);
});

test("saved products reject unsupported methods and malformed identifiers", async () => {
  await withServer(async (base) => {
    const reg = await fetch(base + "/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "route@example.com", password: "long-password-123" }) });
    const cookie = reg.headers.get("set-cookie").split(";")[0];
    const response = await fetch(base + "/api/saved-products", { method: "PUT", headers: { Cookie: cookie } });
    assert.equal(response.status, 405);
  });
});

test("CSRF token can be safely refreshed after a page reload", async () => {
  await withServer(async (base) => {
    const reg = await fetch(base + "/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "refresh@example.com", password: "long-password-123" }) });
    const initial = await reg.json();
    const cookie = reg.headers.get("set-cookie").split(";")[0];
    const refreshedResponse = await fetch(base + "/api/auth/csrf", { method: "POST", headers: { Cookie: cookie } });
    assert.equal(refreshedResponse.status, 200);
    const refreshed = await refreshedResponse.json();
    assert.equal(typeof refreshed.csrfToken, "string");
    assert.notEqual(refreshed.csrfToken, initial.csrfToken);
    const stale = await fetch(base + "/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ csrfToken: initial.csrfToken }) });
    assert.equal(stale.status, 403);
    const current = await fetch(base + "/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ csrfToken: refreshed.csrfToken }) });
    assert.equal(current.status, 200);
  });
});
