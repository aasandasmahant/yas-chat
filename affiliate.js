"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const USER_SHARE_PERCENT = 30;
const CODE_PATTERN = /^[A-F0-9]{10}$/;

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function createAffiliateService(options = {}) {
  const storeFile = options.storeFile || path.join(__dirname, "data", "private", "affiliate-store.json");
  const now = options.now || (() => Date.now());
  let queue = Promise.resolve();

  async function readStore() {
    try {
      const value = JSON.parse(await fs.promises.readFile(storeFile, "utf8"));
      if (value.version !== 1 || !Array.isArray(value.referrals) || !Array.isArray(value.clicks) || !Array.isArray(value.commissions)) {
        throw new Error("AFFILIATE_STORE_INVALID");
      }
      return value;
    } catch (error) {
      if (error.code === "ENOENT") return { version: 1, referrals: [], clicks: [], commissions: [] };
      throw new Error("AFFILIATE_STORE_UNAVAILABLE");
    }
  }

  async function writeStore(value) {
    await fs.promises.mkdir(path.dirname(storeFile), { recursive: true, mode: 0o700 });
    const temp = storeFile + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
    try {
      await fs.promises.writeFile(temp, JSON.stringify(value), { flag: "wx", mode: 0o600 });
      await fs.promises.rename(temp, storeFile);
    } finally {
      await fs.promises.rm(temp, { force: true }).catch(() => {});
    }
  }

  function serial(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }

  async function getProfile(userId) {
    if (typeof userId !== "string" || !userId || userId.length > 80) throw new Error("INVALID_USER_ID");
    return serial(async () => {
      const store = await readStore();
      let entry = store.referrals.find(item => item.userId === userId);
      if (!entry) {
        let code;
        do { code = crypto.randomBytes(5).toString("hex").toUpperCase(); }
        while (store.referrals.some(item => item.code === code));
        entry = { userId, code, createdAt: new Date(now()).toISOString() };
        store.referrals.push(entry);
        await writeStore(store);
      }
      const clicks = store.clicks.filter(item => item.referralUserId === userId);
      const signups = store.referrals.filter(item => item.referredBy === userId);
      const commissions = store.commissions.filter(item => item.referralUserId === userId && item.status === "approved");
      const totals = new Map();
      for (const item of commissions) totals.set(item.currency, (totals.get(item.currency) || 0) + item.userShareMinor);
      return {
        code: entry.code,
        sharePath: "/r/" + entry.code,
        clicks: clicks.length,
        referredSignups: signups.length,
        approvedUserShare: [...totals.entries()].map(([currency, amountMinor]) => ({ currency, amountMinor })),
        userSharePercent: USER_SHARE_PERCENT
      };
    });
  }

  async function isValidReferralCode(code) {
    if (typeof code !== "string" || !CODE_PATTERN.test(code)) return false;
    const store = await readStore();
    return store.referrals.some(item => safeEqual(item.code, code));
  }

  async function attributeSignup(userId, code) {
    if (typeof userId !== "string" || !userId || userId.length > 80 || typeof code !== "string" || !CODE_PATTERN.test(code)) return false;
    return serial(async () => {
      const store = await readStore();
      const referrer = store.referrals.find(item => safeEqual(item.code, code));
      if (!referrer || referrer.userId === userId || store.referrals.some(item => item.userId === userId)) return false;
      store.referrals.push({ userId, code: crypto.randomBytes(5).toString("hex").toUpperCase(), referredBy: referrer.userId, createdAt: new Date(now()).toISOString() });
      await writeStore(store);
      return true;
    });
  }

  async function recordClick(product, referralCode, visitorUserId = null) {
    if (!product || typeof product.id !== "string" || !product.id || product.id.length > 120) throw new Error("INVALID_PRODUCT");
    let destination;
    try {
      destination = new URL(product.purchaseUrl);
      if (destination.protocol !== "https:" && destination.protocol !== "http:") throw new Error("UNSAFE_URL");
      if (destination.username || destination.password || destination.hostname === "localhost" || destination.hostname.endsWith(".local")) throw new Error("UNSAFE_URL");
    } catch { throw new Error("UNSAFE_URL"); }
    return serial(async () => {
      const store = await readStore();
      const referrer = typeof referralCode === "string" && CODE_PATTERN.test(referralCode)
        ? store.referrals.find(item => safeEqual(item.code, referralCode) && item.userId !== visitorUserId)
        : null;
      const click = {
        id: crypto.randomUUID(),
        productId: product.id,
        source: String(product.source || "").slice(0, 100),
        referralUserId: referrer ? referrer.userId : null,
        createdAt: new Date(now()).toISOString()
      };
      store.clicks.push(click);
      if (store.clicks.length > 100000) store.clicks.splice(0, store.clicks.length - 100000);
      await writeStore(store);
      return { clickId: click.id, destination: destination.href };
    });
  }

  // Trusted server-side reconciliation only. Never expose this method through a public HTTP route.
  async function recordCommission(input) {
    if (!input || typeof input.commissionId !== "string" || !/^[A-Za-z0-9._:-]{1,120}$/.test(input.commissionId) ||
        typeof input.clickId !== "string" || !Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0 ||
        typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency) ||
        !["pending", "approved", "reversed"].includes(input.status)) return { ok: false, code: "INVALID_COMMISSION" };
    return serial(async () => {
      const store = await readStore();
      const existing = store.commissions.find(item => item.commissionId === input.commissionId);
      if (existing) {
        if (existing.clickId !== input.clickId || existing.amountMinor !== input.amountMinor || existing.currency !== input.currency) {
          return { ok: false, code: "COMMISSION_CONFLICT" };
        }
        if (existing.status === input.status) return { ok: false, code: "DUPLICATE_COMMISSION" };
        const allowed = (existing.status === "pending" && ["approved", "reversed"].includes(input.status)) ||
          (existing.status === "approved" && input.status === "reversed");
        if (!allowed) return { ok: false, code: "INVALID_COMMISSION_TRANSITION" };
        existing.status = input.status;
        existing.userShareMinor = input.status === "approved" && existing.referralUserId
          ? Math.floor(existing.amountMinor * USER_SHARE_PERCENT / 100) : 0;
        existing.updatedAt = new Date(now()).toISOString();
        await writeStore(store);
        return { ok: true, userShareMinor: existing.userShareMinor, currency: existing.currency };
      }
      const click = store.clicks.find(item => item.id === input.clickId);
      if (!click) return { ok: false, code: "CLICK_NOT_FOUND" };
      const userShareMinor = input.status === "approved" && click.referralUserId
        ? Math.floor(input.amountMinor * USER_SHARE_PERCENT / 100) : 0;
      store.commissions.push({
        commissionId: input.commissionId,
        clickId: click.id,
        referralUserId: click.referralUserId,
        amountMinor: input.amountMinor,
        currency: input.currency,
        status: input.status,
        userShareMinor,
        createdAt: new Date(now()).toISOString()
      });
      await writeStore(store);
      return { ok: true, userShareMinor, currency: input.currency };
    });
  }

  return { getProfile, isValidReferralCode, attributeSignup, recordClick, recordCommission, storeFile };
}

module.exports = { createAffiliateService, USER_SHARE_PERCENT, CODE_PATTERN };
