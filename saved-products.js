"use strict";

const fs = require("node:fs");
const path = require("node:path");

const MAX_SAVED_PER_USER = 500;

function createSavedProductsService(options = {}) {
  const storeFile = options.storeFile || path.join(__dirname, "data", "private", "saved-products.json");
  let queue = Promise.resolve();

  async function readStore() {
    try {
      const store = JSON.parse(await fs.promises.readFile(storeFile, "utf8"));
      if (store.version !== 1 || !store.users || typeof store.users !== "object" || Array.isArray(store.users)) {
        throw new Error("SAVED_STORE_INVALID");
      }
      return store;
    } catch (error) {
      if (error.code === "ENOENT") return { version: 1, users: {} };
      throw new Error("SAVED_STORE_UNAVAILABLE");
    }
  }

  function writeStore(store) {
    const operation = queue.then(async () => {
      await fs.promises.mkdir(path.dirname(storeFile), { recursive: true, mode: 0o700 });
      const temp = storeFile + "." + require("node:crypto").randomBytes(8).toString("hex") + ".tmp";
      try {
        await fs.promises.writeFile(temp, JSON.stringify(store), { flag: "wx", mode: 0o600 });
        await fs.promises.rename(temp, storeFile);
      } finally {
        await fs.promises.rm(temp, { force: true }).catch(() => {});
      }
    });
    queue = operation.catch(() => {});
    return operation;
  }

  function serialize(task) {
    const operation = queue.then(task);
    queue = operation.catch(() => {});
    return operation;
  }

  async function list(userId) {
    const store = await readStore();
    return Array.isArray(store.users[userId]) ? store.users[userId] : [];
  }

  async function add(userId, productId) {
    return serialize(async () => {
      const store = await readStore();
      const items = Array.isArray(store.users[userId]) ? store.users[userId] : [];
      if (items.some((item) => item.productId === productId)) return { status: 200, item: items.find((item) => item.productId === productId), duplicate: true };
      if (items.length >= MAX_SAVED_PER_USER) return { status: 409, code: "SAVED_PRODUCTS_LIMIT_REACHED" };
      const item = { productId, savedAt: new Date().toISOString() };
      store.users[userId] = [...items, item];
      await writeStore(store);
      return { status: 201, item, duplicate: false };
    });
  }

  async function remove(userId, productId) {
    return serialize(async () => {
      const store = await readStore();
      const items = Array.isArray(store.users[userId]) ? store.users[userId] : [];
      const next = items.filter((item) => item.productId !== productId);
      if (next.length === items.length) return { status: 404, code: "SAVED_PRODUCT_NOT_FOUND" };
      store.users[userId] = next;
      await writeStore(store);
      return { status: 200 };
    });
  }

  return { list, add, remove, storeFile };
}

module.exports = { createSavedProductsService, MAX_SAVED_PER_USER };
