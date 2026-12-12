"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createAdsService } = require("./ads");

test("campaigns remain draft until activated and public ads are clearly sourced", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yas-ads-"));
  let time = Date.parse("2026-12-12T00:00:00.000Z");
  const service = createAdsService({ storeFile: path.join(dir, "ads.json"), now: () => time });
  try {
    const created = await service.create({ advertiser: "Example advertiser", title: "Example offer", description: "Sponsored campaign description", targetUrl: "https://advertiser.example/offer", startsAt: "2026-12-11T00:00:00.000Z", endsAt: "2026-12-13T00:00:00.000Z" });
    assert.equal(created.ok, true);
    assert.equal(created.campaign.status, "draft");
    assert.deepEqual(await service.listActive(), []);
    assert.equal((await service.update(created.campaign.id, { status: "active" })).ok, true);
    const active = await service.listActive();
    assert.equal(active.length, 1);
    assert.equal(active[0].advertiser, "Example advertiser");
    assert.equal(active[0].targetUrl, "/ads/" + created.campaign.id + "/click");
    const click = await service.recordClick(created.campaign.id);
    assert.equal(click.destination, "https://advertiser.example/offer");
    assert.equal((await service.listAdmin())[0].clicks, 1);
    assert.equal((await service.update(created.campaign.id, { status: "paused" })).ok, true);
    assert.deepEqual(await service.listActive(), []);
    assert.equal((await service.recordClick(created.campaign.id)).code, "CAMPAIGN_NOT_AVAILABLE");
    time = Date.parse("2026-12-14T00:00:00.000Z");
    assert.deepEqual(await service.listActive(), []);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("campaign validator rejects unsafe links, malformed windows and unknown fields", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yas-ads-"));
  const service = createAdsService({ storeFile: path.join(dir, "ads.json") });
  const base = { advertiser: "Brand", title: "Offer", description: "Sponsored", targetUrl: "https://brand.example", startsAt: "2026-12-11T00:00:00.000Z", endsAt: "2026-12-13T00:00:00.000Z" };
  try {
    assert.equal((await service.create({ ...base, targetUrl: "javascript:alert(1)" })).code, "INVALID_TARGETURL");
    assert.equal((await service.create({ ...base, targetUrl: "http://brand.example" })).code, "UNSAFE_TARGETURL");
    assert.equal((await service.create({ ...base, startsAt: "2026-12-14T00:00:00.000Z" })).code, "INVALID_CAMPAIGN_WINDOW");
    assert.equal((await service.create({ ...base, owner: "attacker" })).code, "INVALID_CAMPAIGN");
    assert.equal((await service.create({ ...base, status: "approved" })).code, "INVALID_STATUS");
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
