"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function createAdsService(options = {}) {
  const storeFile = options.storeFile || path.join(__dirname, "data", "private", "ads-store.json");
  const now = options.now || (() => Date.now());
  let queue = Promise.resolve();

  async function readStore() {
    try {
      const value = JSON.parse(await fs.promises.readFile(storeFile, "utf8"));
      if (value.version !== 1 || !Array.isArray(value.campaigns)) throw new Error("ADS_STORE_INVALID");
      return value;
    } catch (error) {
      if (error.code === "ENOENT") return { version: 1, campaigns: [] };
      throw new Error("ADS_STORE_UNAVAILABLE");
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

  function validate(input, partial = false) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "INVALID_CAMPAIGN" };
    const fields = ["advertiser", "title", "description", "targetUrl", "imageUrl", "startsAt", "endsAt", "status"];
    if (Object.keys(input).some(key => !fields.includes(key))) return { error: partial ? "UNKNOWN_CAMPAIGN_FIELD" : "INVALID_CAMPAIGN" };
    const current = input;
    const required = partial ? [] : ["advertiser", "title", "description", "targetUrl", "startsAt", "endsAt"];
    for (const key of required) if (typeof current[key] !== "string" || !current[key].trim()) return { error: "INVALID_" + key.toUpperCase() };
    for (const key of ["advertiser", "title", "description"]) {
      if (current[key] !== undefined && (typeof current[key] !== "string" || !current[key].trim() || current[key].length > (key === "description" ? 500 : 120))) return { error: "INVALID_" + key.toUpperCase() };
    }
    for (const key of ["targetUrl", "imageUrl"]) {
      if (current[key] === undefined) continue;
      if (typeof current[key] !== "string" || current[key].length > 2048) return { error: "INVALID_" + key.toUpperCase() };
      try {
        const url = new URL(current[key]);
        if (url.protocol !== "https:" || url.username || url.password || url.hostname === "localhost" || url.hostname.endsWith(".local")) return { error: "UNSAFE_" + key.toUpperCase() };
      } catch { return { error: "INVALID_" + key.toUpperCase() }; }
    }
    for (const key of ["startsAt", "endsAt"]) {
      if (current[key] !== undefined && (typeof current[key] !== "string" || !Number.isFinite(Date.parse(current[key])) || !/Z$/.test(current[key]))) return { error: "INVALID_" + key.toUpperCase() };
    }
    if (current.startsAt && current.endsAt && Date.parse(current.endsAt) <= Date.parse(current.startsAt)) return { error: "INVALID_CAMPAIGN_WINDOW" };
    if (current.status !== undefined && !["draft", "active", "paused"].includes(current.status)) return { error: "INVALID_STATUS" };
    return { value: current };
  }

  function publicCampaign(item) {
    return { id: item.id, advertiser: item.advertiser, title: item.title, description: item.description,
      targetUrl: "/ads/" + item.id + "/click", ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}) };
  }

  async function listActive() {
    const store = await readStore(), time = now();
    return store.campaigns.filter(item => item.status === "active" && Date.parse(item.startsAt) <= time && Date.parse(item.endsAt) > time).map(publicCampaign);
  }

  async function listAdmin() {
    const store = await readStore();
    return store.campaigns.map(({ id, advertiser, title, description, targetUrl, imageUrl, startsAt, endsAt, status, clicks, createdAt, updatedAt }) =>
      ({ id, advertiser, title, description, targetUrl, ...(imageUrl ? { imageUrl } : {}), startsAt, endsAt, status, clicks, createdAt, updatedAt }));
  }

  async function create(input) {
    const checked = validate(input);
    if (checked.error) return { ok: false, code: checked.error };
    return serial(async () => {
      const store = await readStore();
      const time = now();
      const item = { id: crypto.randomUUID(), ...checked.value, status: checked.value.status || "draft",
        clicks: 0, createdAt: new Date(time).toISOString(), updatedAt: new Date(time).toISOString() };
      store.campaigns.push(item);
      await writeStore(store);
      return { ok: true, campaign: item };
    });
  }

  async function update(id, input) {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, code: "INVALID_CAMPAIGN_ID" };
    const checked = validate(input, true);
    if (checked.error) return { ok: false, code: checked.error };
    if (!Object.keys(checked.value).length) return { ok: false, code: "EMPTY_CAMPAIGN_UPDATE" };
    return serial(async () => {
      const store = await readStore(), item = store.campaigns.find(entry => entry.id === id);
      if (!item) return { ok: false, code: "CAMPAIGN_NOT_FOUND" };
      const next = { ...item, ...checked.value };
      if (Date.parse(next.endsAt) <= Date.parse(next.startsAt)) return { ok: false, code: "INVALID_CAMPAIGN_WINDOW" };
      Object.assign(item, checked.value, { updatedAt: new Date(now()).toISOString() });
      await writeStore(store);
      return { ok: true, campaign: item };
    });
  }

  async function recordClick(id) {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, code: "INVALID_CAMPAIGN_ID" };
    return serial(async () => {
      const store = await readStore(), item = store.campaigns.find(entry => entry.id === id);
      const time = now();
      if (!item || item.status !== "active" || Date.parse(item.startsAt) > time || Date.parse(item.endsAt) <= time) return { ok: false, code: "CAMPAIGN_NOT_AVAILABLE" };
      item.clicks = Math.min(Number.isSafeInteger(item.clicks) ? item.clicks + 1 : 1, 2147483647);
      await writeStore(store);
      return { ok: true, destination: item.targetUrl };
    });
  }

  return { listActive, listAdmin, create, update, recordClick, storeFile };
}

module.exports = { createAdsService };
