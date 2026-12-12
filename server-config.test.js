"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createServer, securityHeaders, clientAddress } = require("./server");

test("server exposes truthful non-production readiness and bounded HTTP timeouts", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yas-deploy-health-"));
  const previousMode = process.env.NODE_ENV;
  const previousProxy = process.env.YAS_TRUST_PROXY;
  const previousTls = process.env.YAS_TRUST_PROXY_TLS;
  delete process.env.NODE_ENV;
  delete process.env.YAS_TRUST_PROXY;
  delete process.env.YAS_TRUST_PROXY_TLS;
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
    assert.equal(server.headersTimeout, 10000);
    assert.equal(server.requestTimeout, 15000);
    assert.equal(server.keepAliveTimeout, 5000);
    assert.equal(server.timeout, 30000);
    assert.equal(securityHeaders()["Strict-Transport-Security"], undefined);
    assert.equal(clientAddress({ headers: { "x-forwarded-for": "203.0.113.10" }, socket: { remoteAddress: "127.0.0.1" } }), "127.0.0.1");
    process.env.YAS_TRUST_PROXY = "1";
    assert.equal(clientAddress({ headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.2" }, socket: { remoteAddress: "127.0.0.1" } }), "203.0.113.10");
    process.env.NODE_ENV = "production";
    process.env.YAS_TRUST_PROXY_TLS = "1";
    assert.match(securityHeaders()["Strict-Transport-Security"], /max-age=31536000/);

    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const response = await fetch("http://127.0.0.1:" + server.address().port + "/api/health");
    assert.equal(response.status, 200);
    const health = await response.json();
    assert.equal(health.ok, true);
    assert.equal(health.productionReady, false);
    assert.equal(health.storage.mode, "private-json-single-process");
    assert.ok(health.blockers.length >= 4);
    assert.equal(health.integrations.payments, false);
  } finally {
    await new Promise(resolve => server.close(resolve));
    if (previousMode === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previousMode;
    if (previousProxy === undefined) delete process.env.YAS_TRUST_PROXY; else process.env.YAS_TRUST_PROXY = previousProxy;
    if (previousTls === undefined) delete process.env.YAS_TRUST_PROXY_TLS; else process.env.YAS_TRUST_PROXY_TLS = previousTls;
    await fs.rm(dir, { recursive: true, force: true });
  }
});
