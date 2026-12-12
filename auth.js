"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const scrypt = promisify(crypto.scrypt);

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PASSWORD_MIN = 12;
const PASSWORD_MAX = 256;
const EMAIL_MAX = 254;

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function createAuthService(options = {}) {
  const storeFile = options.storeFile || path.join(__dirname, "data", "private", "auth-store.json");
  const now = options.now || (() => Date.now());
  let writeQueue = Promise.resolve();
  let mutationQueue = Promise.resolve();

  function serializeMutation(task) {
    const operation = mutationQueue.then(task);
    mutationQueue = operation.catch(() => {});
    return operation;
  }
  const attempts = new Map();

  async function readStore() {
    try {
      const parsed = JSON.parse(await fs.promises.readFile(storeFile, "utf8"));
      if (parsed.version !== 1 || !Array.isArray(parsed.users) || !Array.isArray(parsed.sessions)) {
        throw new Error("AUTH_STORE_INVALID");
      }
      return parsed;
    } catch (error) {
      if (error.code === "ENOENT") return { version: 1, users: [], sessions: [] };
      throw new Error("AUTH_STORE_UNAVAILABLE");
    }
  }

  function writeStore(store) {
    const operation = writeQueue.then(async () => {
      await fs.promises.mkdir(path.dirname(storeFile), { recursive: true, mode: 0o700 });
      const temp = storeFile + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
      try {
        await fs.promises.writeFile(temp, JSON.stringify(store), { mode: 0o600, flag: "wx" });
        await fs.promises.rename(temp, storeFile);
      } finally {
        await fs.promises.rm(temp, { force: true }).catch(() => {});
      }
    });
    writeQueue = operation.catch(() => {});
    return operation;
  }

  function checkRate(key) {
    const currentTime = now();
    const cutoff = currentTime - 15 * 60 * 1000;
    const safeKey = String(key).slice(0, 200);
    const recent = (attempts.get(safeKey) || []).filter((time) => time > cutoff);
    if (recent.length >= 10) {
      attempts.delete(safeKey);
      attempts.set(safeKey, recent);
      return false;
    }
    recent.push(currentTime);
    attempts.delete(safeKey);
    attempts.set(safeKey, recent);

    // Bound memory even if requests arrive from many distinct network addresses.
    if (attempts.size > 10000) {
      for (const [entryKey, timestamps] of attempts) {
        if (!timestamps.some((time) => time > cutoff)) attempts.delete(entryKey);
        if (attempts.size <= 9000) break;
      }
      while (attempts.size > 10000) attempts.delete(attempts.keys().next().value);
    }
    return true;
  }

  async function createSession(store, user) {
    const token = crypto.randomBytes(32).toString("base64url");
    const csrf = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const csrfHash = crypto.createHash("sha256").update(csrf).digest("hex");
    const expiresAt = now() + SESSION_TTL_MS;
    store.sessions = store.sessions.filter((s) => s.expiresAt > now() && s.userId !== user.id);
    store.sessions.push({ tokenHash, csrfHash, userId: user.id, expiresAt });
    await writeStore(store);
    return { token, csrf, expiresAt };
  }

  async function register(email, password) {
    const normalized = String(email || "").trim().toLowerCase();
    if (normalized.length > EMAIL_MAX || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      return { status: 400, body: { ok: false, code: "INVALID_EMAIL" } };
    }
    if (typeof password !== "string" || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
      return { status: 400, body: { ok: false, code: "PASSWORD_POLICY_FAILED", minimumLength: PASSWORD_MIN } };
    }
    const store = await readStore();
    if (store.users.some((u) => u.email === normalized)) {
      return { status: 409, body: { ok: false, code: "ACCOUNT_ALREADY_EXISTS" } };
    }
    const salt = crypto.randomBytes(16);
    const passwordHash = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    const user = { id: crypto.randomUUID(), email: normalized, status: "active", salt: salt.toString("hex"), passwordHash: passwordHash.toString("hex"), createdAt: new Date(now()).toISOString() };
    store.users.push(user);
    const session = await createSession(store, user);
    return { status: 201, cookie: session.token, body: { ok: true, user: { id: user.id, email: user.email }, csrfToken: session.csrf, expiresAt: session.expiresAt } };
  }

  async function login(email, password) {
    const normalized = String(email || "").trim().toLowerCase();
    if (normalized.length > EMAIL_MAX || typeof password !== "string" || password.length > PASSWORD_MAX) {
      return { status: 400, body: { ok: false, code: "INVALID_CREDENTIALS" } };
    }
    const store = await readStore();
    const user = store.users.find((u) => u.email === normalized);
    const salt = user ? Buffer.from(user.salt, "hex") : Buffer.alloc(16);
    const expected = user ? Buffer.from(user.passwordHash, "hex") : Buffer.alloc(64);
    const actual = await scrypt(typeof password === "string" ? password : "", salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    if (!user || !safeEqual(actual, expected)) {
      return { status: 401, body: { ok: false, code: "INVALID_CREDENTIALS" } };
    }
    if (user.status === "disabled") return { status: 403, body: { ok: false, code: "ACCOUNT_DISABLED" } };
    const session = await createSession(store, user);
    return { status: 200, cookie: session.token, body: { ok: true, user: { id: user.id, email: user.email }, csrfToken: session.csrf, expiresAt: session.expiresAt } };
  }

  async function authenticate(token) {
    if (!token || token.length > 128) return null;
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const store = await readStore();
    const session = store.sessions.find((s) => safeEqual(s.tokenHash, tokenHash) && s.expiresAt > now());
    if (!session) return null;
    const user = store.users.find((u) => u.id === session.userId);
    if (!user || user.status === "disabled") return null;
    return { user: { id: user.id, email: user.email }, csrfHash: session.csrfHash, tokenHash };
  }

  async function refreshCsrf(token) {
    const auth = await authenticate(token);
    if (!auth) return { status: 401, body: { ok: false, code: "AUTHENTICATION_REQUIRED" } };
    const csrf = crypto.randomBytes(32).toString("base64url");
    const csrfHash = crypto.createHash("sha256").update(csrf).digest("hex");
    const store = await readStore();
    const session = store.sessions.find((item) => safeEqual(item.tokenHash, auth.tokenHash) && item.expiresAt > now());
    if (!session) return { status: 401, body: { ok: false, code: "AUTHENTICATION_REQUIRED" } };
    session.csrfHash = csrfHash;
    await writeStore(store);
    return { status: 200, body: { ok: true, csrfToken: csrf } };
  }

  async function logout(auth, csrfToken) {
    if (!auth || !csrfToken) return { status: 401, body: { ok: false, code: "AUTHENTICATION_REQUIRED" } };
    const supplied = crypto.createHash("sha256").update(csrfToken).digest("hex");
    if (!safeEqual(supplied, auth.csrfHash)) return { status: 403, body: { ok: false, code: "CSRF_VALIDATION_FAILED" } };
    const store = await readStore();
    store.sessions = store.sessions.filter((s) => !safeEqual(s.tokenHash, auth.tokenHash));
    await writeStore(store);
    return { status: 200, body: { ok: true } };
  }

  async function handle(action, input, token, rateKey) {
    if ((action === "register" || action === "login") && !checkRate(action + ":" + rateKey)) {
      return { status: 429, body: { ok: false, code: "AUTH_RATE_LIMITED" } };
    }
    if (action === "register") return serializeMutation(() => register(input.email, input.password));
    if (action === "login") return serializeMutation(() => login(input.email, input.password));
    if (action === "csrf") return serializeMutation(() => refreshCsrf(token));
    if (action === "me") {
      const auth = await authenticate(token);
      return auth ? { status: 200, body: { ok: true, user: auth.user, csrfHash: auth.csrfHash } } : { status: 401, body: { ok: false, code: "AUTHENTICATION_REQUIRED" } };
    }
    if (action === "logout") return serializeMutation(async () => {
      const auth = await authenticate(token);
      return logout(auth, input.csrfToken);
    });
    return { status: 404, body: { ok: false, code: "AUTH_ROUTE_NOT_FOUND" } };
  }

  async function findUserByEmail(email) {
    const normalized = String(email || "").trim().toLowerCase();
    if (!normalized || normalized.length > EMAIL_MAX) return null;
    const store = await readStore();
    const user = store.users.find((item) => item.email === normalized && item.status !== "disabled");
    return user ? { id: user.id, email: user.email } : null;
  }


  async function listUsers() {
    const store = await readStore();
    return store.users.map(user => ({ id: user.id, email: user.email, status: user.status === "disabled" ? "disabled" : "active", createdAt: user.createdAt }));
  }


  async function findUserById(userId) {
    if (typeof userId !== "string" || !userId) return null;
    const store = await readStore();
    const user = store.users.find(item => item.id === userId);
    return user ? { id: user.id, email: user.email, status: user.status === "disabled" ? "disabled" : "active", createdAt: user.createdAt } : null;
  }

  async function listUsersPage(limit = 50, offset = 0) {
    const safeLimit = Number.isInteger(limit) ? Math.max(1, Math.min(100, limit)) : 50;
    const safeOffset = Number.isInteger(offset) ? Math.max(0, Math.min(1000000, offset)) : 0;
    const store = await readStore();
    const total = store.users.length;
    const users = store.users.slice(safeOffset, safeOffset + safeLimit).map(user => ({
      id: user.id, email: user.email, status: user.status === "disabled" ? "disabled" : "active", createdAt: user.createdAt
    }));
    return { users, pagination: { limit: safeLimit, offset: safeOffset, total, hasMore: safeOffset + users.length < total } };
  }

  async function setUserStatus(userId, status) {
    if (typeof userId !== "string" || !userId || !["active", "disabled"].includes(status)) return { ok: false, code: "INVALID_ACCOUNT_STATUS" };
    return serializeMutation(async () => {
      const store = await readStore();
      const user = store.users.find(item => item.id === userId);
      if (!user) return { ok: false, code: "USER_NOT_FOUND" };
      user.status = status;
      let revokedSessions = 0;
      if (status === "disabled") {
        const before = store.sessions.length;
        store.sessions = store.sessions.filter(session => session.userId !== userId);
        revokedSessions = before - store.sessions.length;
      }
      await writeStore(store);
      return { ok: true, status, revokedSessions };
    });
  }

  async function revokeUserSessions(userId) {
    if (typeof userId !== "string" || !userId) return { ok: false, code: "INVALID_USER_ID" };
    return serializeMutation(async () => {
      const store = await readStore();
      if (!store.users.some(user => user.id === userId)) return { ok: false, code: "USER_NOT_FOUND" };
      const before = store.sessions.length;
      store.sessions = store.sessions.filter(session => session.userId !== userId);
      const revokedSessions = before - store.sessions.length;
      await writeStore(store);
      return { ok: true, revokedSessions };
    });
  }

  function verifyCsrf(auth, token) {
    if (!auth || typeof token !== "string" || token.length > 128) return false;
    const supplied = crypto.createHash("sha256").update(token).digest("hex");
    return safeEqual(supplied, auth.csrfHash);
  }

  return { handle, authenticate, verifyCsrf, findUserByEmail, listUsers, findUserById, listUsersPage, setUserStatus, revokeUserSessions, storeFile };
}

module.exports = { createAuthService, SESSION_TTL_MS, PASSWORD_MIN };
