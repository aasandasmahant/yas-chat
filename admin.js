"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROLE_PERMISSIONS = Object.freeze({
  owner: ["users:read", "roles:manage", "accounts:manage", "audit:read", "ads:manage"],
  admin: ["users:read", "accounts:manage", "audit:read"],
  ads_manager: ["ads:manage"],
  support: []
});
const ASSIGNABLE_ROLES = new Set(["user", "admin", "ads_manager", "support"]);

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function createAdminService(options = {}) {
  const storeFile = options.storeFile || path.join(__dirname, "data", "private", "admin-store.json");
  const now = options.now || (() => Date.now());
  let queue = Promise.resolve();

  async function readStore() {
    try {
      const value = JSON.parse(await fs.promises.readFile(storeFile, "utf8"));
      if (value.version !== 1 || !value.roles || typeof value.roles !== "object" || Array.isArray(value.roles) || !Array.isArray(value.audit)) throw new Error("ADMIN_STORE_INVALID");
      return value;
    } catch (error) {
      if (error.code === "ENOENT") return { version: 1, ownerId: null, roles: {}, audit: [] };
      throw new Error("ADMIN_STORE_UNAVAILABLE");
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

  function audit(store, actorId, action, targetId, details = {}) {
    store.audit.push({ id: crypto.randomUUID(), actorId, action, targetId: targetId || null,
      details, createdAt: new Date(now()).toISOString() });
    if (store.audit.length > 10000) store.audit.splice(0, store.audit.length - 10000);
  }

  async function bootstrapOwner(userId, suppliedToken, configuredToken) {
    if (typeof userId !== "string" || !userId || userId.length > 80) return { ok: false, code: "INVALID_USER_ID" };
    if (typeof configuredToken !== "string" || configuredToken.length < 32 || !safeEqual(suppliedToken, configuredToken)) return { ok: false, code: "OWNER_BOOTSTRAP_INVALID" };
    return serial(async () => {
      const store = await readStore();
      if (store.ownerId) return { ok: false, code: "OWNER_ALREADY_CONFIGURED" };
      store.ownerId = userId;
      store.roles[userId] = "owner";
      audit(store, userId, "owner.bootstrap", userId);
      await writeStore(store);
      return { ok: true, role: "owner" };
    });
  }

  async function getRole(userId) {
    const store = await readStore();
    return store.roles[userId] || "user";
  }

  async function permissionsFor(userId) {
    const role = await getRole(userId);
    return { role, permissions: ROLE_PERMISSIONS[role] || [] };
  }

  async function hasPermission(userId, permission) {
    const result = await permissionsFor(userId);
    return result.permissions.includes(permission);
  }

  async function assignRole(actorId, targetId, role) {
    if (typeof targetId !== "string" || !targetId || targetId.length > 80 || !ASSIGNABLE_ROLES.has(role)) return { ok: false, code: "INVALID_ROLE_ASSIGNMENT" };
    return serial(async () => {
      const store = await readStore();
      if (store.ownerId !== actorId) return { ok: false, code: "OWNER_PERMISSION_REQUIRED" };
      if (targetId === store.ownerId) return { ok: false, code: "OWNER_ROLE_IMMUTABLE" };
      const previousRole = store.roles[targetId] || "user";
      if (previousRole === role) return { ok: true, unchanged: true, role };
      if (role === "user") delete store.roles[targetId];
      else store.roles[targetId] = role;
      audit(store, actorId, "role.changed", targetId, { from: previousRole, to: role });
      await writeStore(store);
      return { ok: true, role };
    });
  }

  async function recordAccountAction(actorId, targetId, action, details = {}) {
    return serial(async () => {
      const store = await readStore();
      const actorRole = store.roles[actorId] || "user";
      if (!(ROLE_PERMISSIONS[actorRole] || []).includes("accounts:manage")) return { ok: false, code: "ACCOUNT_PERMISSION_REQUIRED" };
      if (targetId === store.ownerId && action !== "owner.protected") return { ok: false, code: "OWNER_ACCOUNT_PROTECTED" };
      audit(store, actorId, action, targetId, details);
      await writeStore(store);
      return { ok: true };
    });
  }


  async function recordEvent(actorId, targetId, action, details = {}, permission = "audit:read") {
    return serial(async () => {
      const store = await readStore();
      const actorRole = store.roles[actorId] || "user";
      if (!(ROLE_PERMISSIONS[actorRole] || []).includes(permission)) return { ok: false, code: "ADMIN_PERMISSION_REQUIRED" };
      if (targetId && targetId === store.ownerId) return { ok: false, code: "OWNER_ACCOUNT_PROTECTED" };
      audit(store, actorId, action, targetId, details);
      await writeStore(store);
      return { ok: true };
    });
  }

  async function listAudit(actorId, limit = 100) {
    const store = await readStore();
    const actorRole = store.roles[actorId] || "user";
    if (!(ROLE_PERMISSIONS[actorRole] || []).includes("audit:read")) return { ok: false, code: "AUDIT_PERMISSION_REQUIRED" };
    const safeLimit = Number.isInteger(limit) ? Math.max(1, Math.min(200, limit)) : 100;
    return { ok: true, events: store.audit.slice(-safeLimit).reverse() };
  }

  async function roleMap() {
    const store = await readStore();
    return { ...store.roles };
  }

  async function isOwnerConfigured() {
    const store = await readStore();
    return Boolean(store.ownerId);
  }

  return { bootstrapOwner, getRole, permissionsFor, hasPermission, assignRole, recordAccountAction, recordEvent, listAudit, roleMap, isOwnerConfigured, storeFile };
}

module.exports = { createAdminService, ROLE_PERMISSIONS, ASSIGNABLE_ROLES };
