"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createServer } = require("./server");

test("ads API protects campaign administration and serves only scheduled sponsored campaigns", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yas-ads-api-"));
  const previousToken = process.env.YAS_AD_ADMIN_TOKEN;
  const token = "test-only-secret-token-with-more-than-32-characters";
  process.env.YAS_AD_ADMIN_TOKEN = token;
  const dataFile = path.join(dir, "products.json");
  await fs.writeFile(dataFile, JSON.stringify({ version: 1, products: [] }));
  const server = createServer({
    dataFile,
    publicDir: path.join(__dirname, "public"),
    authStoreFile: path.join(dir, "auth.json"),
    savedProductsStoreFile: path.join(dir, "saved.json"),
    chatStoreFile: path.join(dir, "chat.json"),
    preferencesStoreFile: path.join(dir, "preferences.json"),
    affiliateStoreFile: path.join(dir, "affiliate.json"),
    adsStoreFile: path.join(dir, "ads.json")
  });
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const base = "http://127.0.0.1:" + server.address().port;
    const publicEmpty = await fetch(base + "/api/ads");
    assert.equal(publicEmpty.status, 200);
    assert.deepEqual((await publicEmpty.json()).campaigns, []);

    const denied = await fetch(base + "/api/admin/ads", { headers: { "X-YAS-Ads-Admin-Token": "wrong-token" } });
    assert.equal(denied.status, 401);
    const campaign = { advertiser: "Verified advertiser", title: "Sponsored offer", description: "A clearly labelled paid placement.", targetUrl: "https://advertiser.example/offer", startsAt: "2026-01-01T00:00:00.000Z", endsAt: "2027-01-01T00:00:00.000Z" };
    const createdResponse = await fetch(base + "/api/admin/ads", { method: "POST", headers: { "Content-Type": "application/json", "X-YAS-Ads-Admin-Token": token }, body: JSON.stringify(campaign) });
    assert.equal(createdResponse.status, 201);
    const created = await createdResponse.json();
    assert.equal(created.campaign.status, "draft");

    const activate = await fetch(base + "/api/admin/ads/" + created.campaign.id, { method: "PATCH", headers: { "Content-Type": "application/json", "X-YAS-Ads-Admin-Token": token }, body: JSON.stringify({ status: "active" }) });
    assert.equal(activate.status, 200);
    const publicActive = await fetch(base + "/api/ads");
    const publicPayload = await publicActive.json();
    assert.equal(publicPayload.campaigns.length, 1);
    assert.equal(publicPayload.campaigns[0].advertiser, "Verified advertiser");

    const click = await fetch(base + publicPayload.campaigns[0].targetUrl, { redirect: "manual" });
    assert.equal(click.status, 302);
    assert.equal(click.headers.get("location"), "https://advertiser.example/offer");
    const adminList = await fetch(base + "/api/admin/ads", { headers: { "X-YAS-Ads-Admin-Token": token } });
    assert.equal((await adminList.json()).campaigns[0].clicks, 1);

    const pause = await fetch(base + "/api/admin/ads/" + created.campaign.id, { method: "PATCH", headers: { "Content-Type": "application/json", "X-YAS-Ads-Admin-Token": token }, body: JSON.stringify({ status: "paused" }) });
    assert.equal(pause.status, 200);
    assert.deepEqual((await (await fetch(base + "/api/ads")).json()).campaigns, []);
  } finally {
    await new Promise(resolve => server.close(resolve));
    if (previousToken === undefined) delete process.env.YAS_AD_ADMIN_TOKEN;
    else process.env.YAS_AD_ADMIN_TOKEN = previousToken;
    await fs.rm(dir, { recursive: true, force: true });
  }
});
