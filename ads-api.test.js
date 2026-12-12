"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createServer } = require("./server");

test("public ad inventory is readable but campaign administration requires an authenticated role", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yas-ads-api-"));
  await fs.writeFile(path.join(dir, "products.json"), JSON.stringify({ version: 1, products: [] }));
  const server = createServer({
    dataFile: path.join(dir, "products.json"),
    publicDir: path.join(__dirname, "public"),
    authStoreFile: path.join(dir, "auth.json"),
    savedProductsStoreFile: path.join(dir, "saved.json"),
    chatStoreFile: path.join(dir, "chat.json"),
    preferencesStoreFile: path.join(dir, "preferences.json"),
    affiliateStoreFile: path.join(dir, "affiliate.json"),
    adsStoreFile: path.join(dir, "ads.json"),
    adminStoreFile: path.join(dir, "admin.json")
  });
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const base = "http://127.0.0.1:" + server.address().port;
    const publicEmpty = await fetch(base + "/api/ads");
    assert.equal(publicEmpty.status, 200);
    assert.deepEqual((await publicEmpty.json()).campaigns, []);
    const adminDenied = await fetch(base + "/api/admin/ads");
    assert.equal(adminDenied.status, 401);
    const bootstrapDenied = await fetch(base + "/api/admin/bootstrap-owner", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrfToken: "missing-session" }) });
    assert.equal(bootstrapDenied.status, 401);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await fs.rm(dir, { recursive: true, force: true });
  }
});
