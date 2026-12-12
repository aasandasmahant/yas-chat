"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createAffiliateService, USER_SHARE_PERCENT } = require("./affiliate");

test("referral codes, signup attribution, click tracking and approved 30% commission are private and idempotent", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yas-affiliate-"));
  const service = createAffiliateService({ storeFile: path.join(dir, "affiliate.json"), now: () => Date.parse("2026-12-12T00:00:00.000Z") });
  try {
    const owner = await service.getProfile("owner-user");
    assert.match(owner.code, /^[A-F0-9]{10}$/);
    assert.equal(await service.isValidReferralCode(owner.code), true);
    assert.equal(await service.attributeSignup("new-user", owner.code), true);
    assert.equal(await service.attributeSignup("new-user", owner.code), false);
    assert.equal(await service.attributeSignup("owner-user", owner.code), false);

    const selfClick = await service.recordClick({ id: "product-self", source: "approved-provider", purchaseUrl: "https://merchant.example/item" }, owner.code, "owner-user");
    assert.equal(selfClick.destination, "https://merchant.example/item");
    const click = await service.recordClick({ id: "product-1", source: "approved-provider", purchaseUrl: "https://merchant.example/item" }, owner.code, "new-user");
    assert.equal(click.destination, "https://merchant.example/item");
    const pending = await service.recordCommission({ commissionId: "commission-1", clickId: click.clickId, amountMinor: 10000, currency: "INR", status: "pending" });
    assert.equal(pending.userShareMinor, 0);
    const approved = await service.recordCommission({ commissionId: "commission-1", clickId: click.clickId, amountMinor: 10000, currency: "INR", status: "approved" });
    assert.equal(approved.userShareMinor, 3000);
    assert.equal(USER_SHARE_PERCENT, 30);
    assert.equal((await service.recordCommission({ commissionId: "commission-1", clickId: click.clickId, amountMinor: 10000, currency: "INR", status: "approved" })).code, "DUPLICATE_COMMISSION");
    const reversed = await service.recordCommission({ commissionId: "commission-1", clickId: click.clickId, amountMinor: 10000, currency: "INR", status: "reversed" });
    assert.equal(reversed.userShareMinor, 0);
    const second = await service.recordCommission({ commissionId: "commission-2", clickId: click.clickId, amountMinor: 5000, currency: "INR", status: "approved" });
    assert.equal(second.userShareMinor, 1500);

    const profile = await service.getProfile("owner-user");
    assert.equal(profile.clicks, 1);
    assert.equal(profile.referredSignups, 1);
    assert.deepEqual(profile.approvedUserShare, [{ currency: "INR", amountMinor: 1500 }]);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("affiliate click rejects unsafe and invalid destinations", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yas-affiliate-"));
  const service = createAffiliateService({ storeFile: path.join(dir, "affiliate.json") });
  try {
    await assert.rejects(service.recordClick({ id: "p1", purchaseUrl: "javascript:alert(1)" }), /UNSAFE_URL/);
    await assert.rejects(service.recordClick({ id: "p1", purchaseUrl: "https://user:pass@merchant.example/item" }), /UNSAFE_URL/);
    await assert.rejects(service.recordClick({ id: "", purchaseUrl: "https://merchant.example/item" }), /INVALID_PRODUCT/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
