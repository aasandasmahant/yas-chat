"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const SUPPORTED_LANGUAGES = Object.freeze(["en", "hi", "es", "fr", "pt", "ar", "bn", "id"]);
const DEFAULT_PREFERENCES = Object.freeze({ language: "en", theme: "system", compactMode: false });

function createPreferencesService(options = {}) {
  const storeFile = options.storeFile || path.join(__dirname, "data", "private", "user-preferences.json");
  let queue = Promise.resolve();

  async function readStore() {
    try {
      const data = JSON.parse(await fs.promises.readFile(storeFile, "utf8"));
      if (data.version !== 1 || !Array.isArray(data.preferences)) throw new Error("PREFERENCES_STORE_INVALID");
      return data;
    } catch (error) {
      if (error.code === "ENOENT") return { version: 1, preferences: [] };
      throw new Error("PREFERENCES_STORE_UNAVAILABLE");
    }
  }

  async function writeStore(data) {
    await fs.promises.mkdir(path.dirname(storeFile), { recursive: true, mode: 0o700 });
    const temp = storeFile + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
    try {
      await fs.promises.writeFile(temp, JSON.stringify(data), { flag: "wx", mode: 0o600 });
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

  async function get(userId) {
    const store = await readStore();
    const row = store.preferences.find(item => item.userId === userId);
    return { ...DEFAULT_PREFERENCES, ...(row ? row.values : {}) };
  }

  async function update(userId, input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return { status: 400, code: "INVALID_PREFERENCES" };
    const allowed = ["language", "theme", "compactMode"];
    if (Object.keys(input).some(key => !allowed.includes(key)) || Object.keys(input).length === 0) {
      return { status: 400, code: "INVALID_PREFERENCES" };
    }
    if (Object.hasOwn(input, "language") && (typeof input.language !== "string" || !SUPPORTED_LANGUAGES.includes(input.language))) {
      return { status: 400, code: "UNSUPPORTED_LANGUAGE" };
    }
    if (Object.hasOwn(input, "theme") && !["system", "light", "dark"].includes(input.theme)) {
      return { status: 400, code: "INVALID_THEME" };
    }
    if (Object.hasOwn(input, "compactMode") && typeof input.compactMode !== "boolean") {
      return { status: 400, code: "INVALID_COMPACT_MODE" };
    }
    return serial(async () => {
      const store = await readStore();
      let row = store.preferences.find(item => item.userId === userId);
      if (!row) {
        row = { userId, values: { ...DEFAULT_PREFERENCES }, updatedAt: new Date().toISOString() };
        store.preferences.push(row);
      }
      row.values = { ...DEFAULT_PREFERENCES, ...row.values, ...input };
      row.updatedAt = new Date().toISOString();
      await writeStore(store);
      return { status: 200, preferences: { ...row.values } };
    });
  }

  return { get, update, storeFile };
}

module.exports = { createPreferencesService, SUPPORTED_LANGUAGES, DEFAULT_PREFERENCES };
