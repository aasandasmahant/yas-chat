"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");
const { createAuthService } = require("./auth");
const { createSavedProductsService } = require("./saved-products");
const { createChatService } = require("./chat");
const { createPreferencesService, SUPPORTED_LANGUAGES } = require("./preferences");
const { evaluateRecommendation } = require("./product-recommendations");
const { searchCatalogue, createProviderRegistry } = require("./product-discovery");
const { createAffiliateService } = require("./affiliate");
const { createAdsService } = require("./ads");
const { createAdminService } = require("./admin");

const ROOT = __dirname;
const DEFAULT_DATA_FILE = path.join(ROOT, "data", "products.json");
const DEFAULT_PUBLIC_DIR = path.join(ROOT, "public");
const PORT = Number(process.env.PORT || 3000);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error("INVALID_PORT");
const MAX_LIMIT = 50;
const MAX_QUERY_LENGTH = 100;
const MAX_REQUEST_TARGET = 2048;
const MAX_AUTH_BODY = 16 * 1024;

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on("data", (chunk) => {
      if (tooLarge) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > MAX_AUTH_BODY) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(buffer);
    });
    req.on("end", () => {
      if (tooLarge) return reject(new Error("BODY_TOO_LARGE"));
      try {
        const body = Buffer.concat(chunks, size).toString("utf8");
        const parsed = body ? JSON.parse(body) : {};
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return reject(new Error("INVALID_JSON"));
        resolve(parsed);
      } catch { reject(new Error("INVALID_JSON")); }
    });
    req.on("aborted", () => reject(new Error("REQUEST_ABORTED")));
    req.on("error", reject);
  });
}

function readSessionCookie(header) {
  const pair = String(header || "").split(";").map((part) => part.trim()).find((part) => part.startsWith("yas_session="));
  return pair ? pair.slice("yas_session=".length) : "";
}

function readCookie(header, name) {
  const prefix = name + "=";
  const pair = String(header || "").split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  return pair ? pair.slice(prefix.length) : "";
}

function readCatalogue(dataFile) {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(dataFile, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") throw new Error("CATALOGUE_STORAGE_UNAVAILABLE");
    throw new Error("CATALOGUE_STORAGE_UNAVAILABLE");
  }
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.products)) {
    throw new Error("CATALOGUE_STORAGE_INVALID");
  }
  return parsed.products.filter((p) =>
    p && typeof p.id === "string" &&
    typeof p.title === "string" &&
    typeof p.category === "string" &&
    typeof p.source === "string" &&
    p.source.trim().length > 0
  );
}

function withProductEvidence(product) { return { ...product, recommendation: evaluateRecommendation(product) }; }

function securityHeaders() {
  const headers = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' https: data:; connect-src 'self'; script-src 'self'; style-src 'self'"
  };
  if (process.env.NODE_ENV === "production" && process.env.YAS_TRUST_PROXY_TLS === "1") headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  return headers;
}

function clientAddress(req) {
  if (process.env.YAS_TRUST_PROXY === "1" && typeof req.headers["x-forwarded-for"] === "string") {
    const forwarded = req.headers["x-forwarded-for"].split(",")[0].trim();
    if (forwarded && forwarded.length <= 64) return forwarded;
  }
  return req.socket.remoteAddress || "unknown";
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    ...securityHeaders(),
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(body));
}

function createServer(options = {}) {
  const dataFile = options.dataFile || DEFAULT_DATA_FILE;
  const publicDir = path.resolve(options.publicDir || DEFAULT_PUBLIC_DIR);
  const authService = createAuthService({ storeFile: options.authStoreFile });
  const savedProducts = createSavedProductsService({ storeFile: options.savedProductsStoreFile });
  const chat = createChatService({ storeFile: options.chatStoreFile });
  const preferences = createPreferencesService({ storeFile: options.preferencesStoreFile });
  const affiliate = createAffiliateService({ storeFile: options.affiliateStoreFile });
  const ads = createAdsService({ storeFile: options.adsStoreFile });
  const admin = createAdminService({ storeFile: options.adminStoreFile });
  const chatSendAttempts = new Map();
  const chatCreateAttempts = new Map();
  const providerRegistry = options.providerRegistry || createProviderRegistry({
    providers: options.productProviders || [],
    timeoutMs: options.providerTimeoutMs,
    cacheTtlMs: options.providerCacheTtlMs
  });

  const server = http.createServer((req, res) => {
    try {
      if (typeof req.url !== "string" || req.url.length > MAX_REQUEST_TARGET) {
        return sendJson(res, 414, { ok: false, code: "REQUEST_TARGET_TOO_LARGE" });
      }
      const requestUrl = new URL(req.url, "http://localhost");
      const pathname = requestUrl.pathname;

      if (pathname.startsWith("/api/auth/")) {
        const route = pathname.slice("/api/auth/".length);
        const allowed = (route === "me" && req.method === "GET") ||
          (["register", "login", "logout", "csrf"].includes(route) && req.method === "POST");
        if (!allowed) return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED" });
        (async () => {
          let input = {};
          if (req.method === "POST") input = await readRequestBody(req);
          const token = readSessionCookie(req.headers.cookie);
          const result = await authService.handle(route, input, token, req.socket.remoteAddress || "unknown");
          const referralCookie = readCookie(req.headers.cookie, "yas_ref");
          if (route === "register" && result.status === 201 && result.body.user && referralCookie) {
            await affiliate.attributeSignup(result.body.user.id, referralCookie);
          }
          const headers = { ...securityHeaders(), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
          if (route === "register" && referralCookie) headers["Set-Cookie"] = ["yas_ref=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0"];
          if (result.cookie) {
            const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
            const sessionCookie = "yas_session=" + result.cookie + "; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800" + secure;
            headers["Set-Cookie"] = headers["Set-Cookie"] ? [sessionCookie, ...headers["Set-Cookie"]] : sessionCookie;
          } else if (route === "logout" && result.status === 200) {
            const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
            headers["Set-Cookie"] = "yas_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0" + secure;
          }
          res.writeHead(result.status, headers);
          const body = { ...result.body };
          delete body.csrfHash;
          res.end(JSON.stringify(body));
        })().catch((error) => {
          if (!res.headersSent && !res.destroyed) {
            const status = error.message === "INVALID_JSON" ? 400 : error.message === "BODY_TOO_LARGE" ? 413 : 503;
            sendJson(res, status, { ok: false, code: error.message === "INVALID_JSON" ? "INVALID_JSON" : error.message === "BODY_TOO_LARGE" ? "REQUEST_BODY_TOO_LARGE" : "AUTH_SERVICE_UNAVAILABLE" });
          }
        });
        return;
      }

      if (pathname === "/api/saved-products" || pathname.startsWith("/api/saved-products/")) {
        (async () => {
          const token = readSessionCookie(req.headers.cookie);
          const auth = await authService.authenticate(token);
          if (!auth) return sendJson(res, 401, { ok: false, code: "AUTHENTICATION_REQUIRED" });
          if (req.method === "GET" && pathname === "/api/saved-products") {
            const items = await savedProducts.list(auth.user.id);
            return sendJson(res, 200, { ok: true, items });
          }
          if (req.method === "POST" && pathname === "/api/saved-products") {
            const input = await readRequestBody(req);
            if (!authService.verifyCsrf(auth, input.csrfToken)) return sendJson(res, 403, { ok: false, code: "CSRF_VALIDATION_FAILED" });
            if (typeof input.productId !== "string" || !/^[A-Za-z0-9._:-]{1,120}$/.test(input.productId)) {
              return sendJson(res, 400, { ok: false, code: "INVALID_PRODUCT_ID" });
            }
            const product = readCatalogue(dataFile).find((item) => item.id === input.productId);
            if (!product) return sendJson(res, 404, { ok: false, code: "PRODUCT_NOT_FOUND" });
            const result = await savedProducts.add(auth.user.id, input.productId);
            return sendJson(res, result.status, { ok: result.status < 400, ...(result.item ? { item: result.item, duplicate: result.duplicate } : { code: result.code }) });
          }
          const match = pathname.match(/^\/api\/saved-products\/([^/]+)$/);
          if (req.method === "DELETE" && match) {
            const input = await readRequestBody(req);
            if (!authService.verifyCsrf(auth, input.csrfToken)) return sendJson(res, 403, { ok: false, code: "CSRF_VALIDATION_FAILED" });
            let productId;
            try { productId = decodeURIComponent(match[1]); } catch { return sendJson(res, 400, { ok: false, code: "INVALID_PRODUCT_ID" }); }
            const result = await savedProducts.remove(auth.user.id, productId);
            return sendJson(res, result.status, { ok: result.status < 400, ...(result.code ? { code: result.code } : {}) });
          }
          return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED" });
        })().catch((error) => {
          const status = error.message === "INVALID_JSON" ? 400 : error.message === "BODY_TOO_LARGE" ? 413 : 503;
          if (!res.headersSent && !res.destroyed) sendJson(res, status, { ok: false, code: status === 400 ? "INVALID_JSON" : status === 413 ? "REQUEST_BODY_TOO_LARGE" : "SAVED_PRODUCTS_UNAVAILABLE" });
        });
        return;
      }


      if (pathname === "/api/chat/conversations" || pathname.startsWith("/api/chat/conversations/")) {
        (async () => {
          const token = readSessionCookie(req.headers.cookie);
          const auth = await authService.authenticate(token);
          if (!auth) return sendJson(res, 401, { ok: false, code: "AUTHENTICATION_REQUIRED" });
          if (req.method === "GET" && pathname === "/api/chat/conversations") {
            return sendJson(res, 200, { ok: true, conversations: await chat.list(auth.user.id) });
          }
          if (req.method === "POST" && pathname === "/api/chat/conversations") {
            const input = await readRequestBody(req);
            if (!authService.verifyCsrf(auth, input.csrfToken)) return sendJson(res, 403, { ok: false, code: "CSRF_VALIDATION_FAILED" });
            if (typeof input.recipientEmail !== "string" || input.recipientEmail.length > 254) return sendJson(res, 400, { ok: false, code: "INVALID_RECIPIENT" });
            const recipient = await authService.findUserByEmail(input.recipientEmail);
            if (!recipient) return sendJson(res, 404, { ok: false, code: "RECIPIENT_NOT_FOUND" });
            const result = await chat.create(auth.user.id, recipient.id);
            return sendJson(res, result.status, result.conversation ? { ok: true, conversation: result.conversation, duplicate: result.duplicate } : { ok: false, code: result.code });
          }
          const match = pathname.match(/^\/api\/chat\/conversations\/([A-Za-z0-9-]+)(?:\/(messages|read))?$/);
          if (!match) return sendJson(res, 404, { ok: false, code: "CHAT_ROUTE_NOT_FOUND" });
          const conversationId = match[1], action = match[2] || "";
          if (req.method === "GET" && action === "messages") {
            const rawLimit = requestUrl.searchParams.get("limit") || "50";
            const limit = Number(rawLimit);
            if (!Number.isInteger(limit) || limit < 1 || limit > 100) return sendJson(res, 400, { ok: false, code: "INVALID_MESSAGE_QUERY" });
            const before = requestUrl.searchParams.get("before") || "";
            if (before && (before.length > 40 || !Number.isFinite(Date.parse(before)))) return sendJson(res, 400, { ok: false, code: "INVALID_MESSAGE_QUERY" });
            const result = await chat.messages(auth.user.id, conversationId, limit, before);
            return sendJson(res, result.status, result.status === 200 ? { ok: true, messages: result.messages } : { ok: false, code: result.code });
          }
          if (req.method === "POST" && action === "messages") {
            const input = await readRequestBody(req);
            if (!authService.verifyCsrf(auth, input.csrfToken)) return sendJson(res, 403, { ok: false, code: "CSRF_VALIDATION_FAILED" });
            const now = Date.now(), key = auth.user.id, cutoff = now - 60_000;
            const recent = (chatSendAttempts.get(key) || []).filter(time => time > cutoff);
            if (recent.length >= 30) return sendJson(res, 429, { ok: false, code: "CHAT_RATE_LIMITED" });
            recent.push(now); chatSendAttempts.set(key, recent);
            if (chatSendAttempts.size > 5000) for (const [entry, times] of chatSendAttempts) { if (!times.some(time => time > cutoff)) chatSendAttempts.delete(entry); if (chatSendAttempts.size <= 4500) break; }
            const result = await chat.send(auth.user.id, conversationId, input.text);
            return sendJson(res, result.status, result.message ? { ok: true, message: result.message } : { ok: false, code: result.code });
          }
          if (req.method === "POST" && action === "read") {
            const input = await readRequestBody(req);
            if (!authService.verifyCsrf(auth, input.csrfToken)) return sendJson(res, 403, { ok: false, code: "CSRF_VALIDATION_FAILED" });
            const result = await chat.markRead(auth.user.id, conversationId);
            return sendJson(res, result.status, { ok: result.status === 200, ...(result.code ? { code: result.code } : {}) });
          }
          return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED" });
        })().catch((error) => {
          const status = error.message === "INVALID_JSON" ? 400 : error.message === "BODY_TOO_LARGE" ? 413 : 503;
          if (!res.headersSent && !res.destroyed) sendJson(res, status, { ok: false, code: status === 400 ? "INVALID_JSON" : status === 413 ? "REQUEST_BODY_TOO_LARGE" : "CHAT_SERVICE_UNAVAILABLE" });
        });
        return;
      }


      if (pathname === "/api/preferences") {
        (async () => {
          const token = readSessionCookie(req.headers.cookie);
          const auth = await authService.authenticate(token);
          if (!auth) return sendJson(res, 401, { ok: false, code: "AUTHENTICATION_REQUIRED" });
          if (req.method === "GET") {
            return sendJson(res, 200, { ok: true, preferences: await preferences.get(auth.user.id), supportedLanguages: SUPPORTED_LANGUAGES });
          }
          if (req.method === "PUT") {
            const input = await readRequestBody(req);
            if (!authService.verifyCsrf(auth, input.csrfToken)) return sendJson(res, 403, { ok: false, code: "CSRF_VALIDATION_FAILED" });
            const { csrfToken, ...values } = input;
            const result = await preferences.update(auth.user.id, values);
            return sendJson(res, result.status, result.preferences
              ? { ok: true, preferences: result.preferences }
              : { ok: false, code: result.code });
          }
          return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED" });
        })().catch((error) => {
          const status = error.message === "INVALID_JSON" ? 400 : error.message === "BODY_TOO_LARGE" ? 413 : 503;
          if (!res.headersSent && !res.destroyed) sendJson(res, status, { ok: false, code: status === 400 ? "INVALID_JSON" : status === 413 ? "REQUEST_BODY_TOO_LARGE" : "PREFERENCES_UNAVAILABLE" });
        });
        return;
      }


      if (pathname === "/api/ads") {
        if (req.method !== "GET") return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED" });
        (async () => sendJson(res, 200, { ok: true, campaigns: await ads.listActive() }))()
          .catch(() => { if (!res.headersSent) sendJson(res, 503, { ok: false, code: "ADS_UNAVAILABLE" }); });
        return;
      }

      if (pathname === "/api/admin/bootstrap-owner") {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED" });
        (async () => {
          const auth = await authService.authenticate(readSessionCookie(req.headers.cookie));
          if (!auth) return sendJson(res, 401, { ok: false, code: "AUTHENTICATION_REQUIRED" });
          const input = await readRequestBody(req);
          if (!authService.verifyCsrf(auth, input.csrfToken)) return sendJson(res, 403, { ok: false, code: "CSRF_VALIDATION_FAILED" });
          if (await admin.isOwnerConfigured()) return sendJson(res, 409, { ok: false, code: "OWNER_ALREADY_CONFIGURED" });
          const result = await admin.bootstrapOwner(auth.user.id, req.headers["x-yas-owner-bootstrap-token"], process.env.YAS_OWNER_BOOTSTRAP_TOKEN || "");
          if (result.ok) process.env.YAS_OWNER_BOOTSTRAP_TOKEN = "";
          return sendJson(res, result.ok ? 201 : result.code === "OWNER_ALREADY_CONFIGURED" ? 409 : 403, result);
        })().catch(() => { if (!res.headersSent) sendJson(res, 503, { ok: false, code: "OWNER_BOOTSTRAP_UNAVAILABLE" }); });
        return;
      }

      if (pathname.startsWith("/api/admin/")) {
        (async () => {
          const auth = await authService.authenticate(readSessionCookie(req.headers.cookie));
          if (!auth) return sendJson(res, 401, { ok: false, code: "AUTHENTICATION_REQUIRED" });
          const adminPath = pathname.slice("/api/admin/".length);
          const adsAdminMatch = adminPath.match(/^ads(?:\/([0-9a-f-]{36}))?$/i);
          if (adsAdminMatch) {
            if (!await admin.hasPermission(auth.user.id, "ads:manage")) return sendJson(res, 403, { ok: false, code: "ADMIN_PERMISSION_REQUIRED" });
            if (req.method === "GET" && !adsAdminMatch[1]) return sendJson(res, 200, { ok: true, campaigns: await ads.listAdmin() });
            if (req.method === "POST" && !adsAdminMatch[1]) {
              const input = await readRequestBody(req);
              if (!authService.verifyCsrf(auth, input.csrfToken)) return sendJson(res, 403, { ok: false, code: "CSRF_VALIDATION_FAILED" });
              delete input.csrfToken;
              const result = await ads.create(input);
              if (result.ok) await admin.recordEvent(auth.user.id, result.campaign.id, "ads.campaign.created", { status: result.campaign.status }, "ads:manage");
              return sendJson(res, result.ok ? 201 : 400, result.ok ? result : { ok: false, code: result.code });
            }
            if (req.method === "PATCH" && adsAdminMatch[1]) {
              const input = await readRequestBody(req);
              if (!authService.verifyCsrf(auth, input.csrfToken)) return sendJson(res, 403, { ok: false, code: "CSRF_VALIDATION_FAILED" });
              delete input.csrfToken;
              const result = await ads.update(adsAdminMatch[1], input);
              if (result.ok) await admin.recordEvent(auth.user.id, result.campaign.id, "ads.campaign.updated", { status: result.campaign.status }, "ads:manage");
              return sendJson(res, result.ok ? 200 : result.code === "CAMPAIGN_NOT_FOUND" ? 404 : 400, result.ok ? result : { ok: false, code: result.code });
            }
            return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED" });
          }
          if (adminPath === "me" && req.method === "GET") {
            const profile = await admin.permissionsFor(auth.user.id);
            return sendJson(res, 200, { ok: true, ...profile });
          }
          if (adminPath === "users" && req.method === "GET") {
            if (!await admin.hasPermission(auth.user.id, "users:read")) return sendJson(res, 403, { ok: false, code: "ADMIN_PERMISSION_REQUIRED" });
            const limit = Number(requestUrl.searchParams.get("limit") || "50");
            const offset = Number(requestUrl.searchParams.get("offset") || "0");
            if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0 || offset > 1000000) return sendJson(res, 400, { ok: false, code: "INVALID_USER_PAGE" });
            const [page, roles] = await Promise.all([authService.listUsersPage(limit, offset), admin.roleMap()]);
            return sendJson(res, 200, { ok: true, users: page.users.map(user => ({ ...user, role: roles[user.id] || "user" })), pagination: page.pagination });
          }
          if (adminPath === "audit" && req.method === "GET") {
            const limit = Number(requestUrl.searchParams.get("limit") || "100");
            if (!Number.isInteger(limit) || limit < 1 || limit > 200) return sendJson(res, 400, { ok: false, code: "INVALID_AUDIT_LIMIT" });
            const result = await admin.listAudit(auth.user.id, limit);
            return sendJson(res, result.ok ? 200 : 403, result);
          }
          const userMatch = adminPath.match(/^users\/([0-9a-f-]{36})\/(role|status|sessions)$/i);
          if (userMatch) {
            const targetId = userMatch[1], action = userMatch[2];
            if (req.method !== "PATCH" && !(req.method === "POST" && action === "sessions")) return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED" });
            const input = await readRequestBody(req);
            if (!authService.verifyCsrf(auth, input.csrfToken)) return sendJson(res, 403, { ok: false, code: "CSRF_VALIDATION_FAILED" });
            if (action === "role") {
              if (!await admin.hasPermission(auth.user.id, "roles:manage")) return sendJson(res, 403, { ok: false, code: "ADMIN_PERMISSION_REQUIRED" });
              if (!await authService.findUserById(targetId)) return sendJson(res, 404, { ok: false, code: "USER_NOT_FOUND" });
              const result = await admin.assignRole(auth.user.id, targetId, input.role);
              return sendJson(res, result.ok ? 200 : 403, result);
            }
            if (action === "status") {
              if (!await admin.hasPermission(auth.user.id, "accounts:manage")) return sendJson(res, 403, { ok: false, code: "ADMIN_PERMISSION_REQUIRED" });
              if (await admin.getRole(targetId) === "owner") return sendJson(res, 403, { ok: false, code: "OWNER_ACCOUNT_PROTECTED" });
              const result = await authService.setUserStatus(targetId, input.status);
              if (!result.ok) return sendJson(res, result.code === "USER_NOT_FOUND" ? 404 : 400, result);
              await admin.recordAccountAction(auth.user.id, targetId, "account.status.changed", { status: result.status, revokedSessions: result.revokedSessions });
              return sendJson(res, 200, result);
            }
            if (!await admin.hasPermission(auth.user.id, "accounts:manage")) return sendJson(res, 403, { ok: false, code: "ADMIN_PERMISSION_REQUIRED" });
            if (await admin.getRole(targetId) === "owner") return sendJson(res, 403, { ok: false, code: "OWNER_ACCOUNT_PROTECTED" });
            const result = await authService.revokeUserSessions(targetId);
            if (!result.ok) return sendJson(res, 404, result);
            await admin.recordAccountAction(auth.user.id, targetId, "account.sessions.revoked", { revokedSessions: result.revokedSessions });
            return sendJson(res, 200, result);
          }
          return sendJson(res, 404, { ok: false, code: "ADMIN_ROUTE_NOT_FOUND" });
        })().catch(() => { if (!res.headersSent) sendJson(res, 503, { ok: false, code: "ADMIN_SERVICE_UNAVAILABLE" }); });
        return;
      }

      const adClickRoute = pathname.match(/^\/ads\/([0-9a-f-]{36})\/click$/i);
      if (req.method === "GET" && adClickRoute) {
        (async () => {
          const result = await ads.recordClick(adClickRoute[1]);
          if (!result.ok) return sendJson(res, 404, { ok: false, code: result.code });
          res.writeHead(302, { ...securityHeaders(), "Location": result.destination, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
          res.end();
        })().catch(() => { if (!res.headersSent) sendJson(res, 503, { ok: false, code: "AD_CLICK_UNAVAILABLE" }); });
        return;
      }

      const referralRoute = pathname.match(/^\/r\/([A-Fa-f0-9]{10})$/);
      if (req.method === "GET" && referralRoute) {
        (async () => {
          const code = referralRoute[1].toUpperCase();
          if (!await affiliate.isValidReferralCode(code)) return sendJson(res, 404, { ok: false, code: "REFERRAL_NOT_FOUND" });
          const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
          res.writeHead(302, { ...securityHeaders(), "Location": "/", "Cache-Control": "no-store",
            "Set-Cookie": "yas_ref=" + code + "; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000" + secure });
          res.end();
        })().catch(() => { if (!res.headersSent) sendJson(res, 503, { ok: false, code: "REFERRAL_UNAVAILABLE" }); });
        return;
      }

      const affiliateGo = pathname.match(/^\/go\/([^/]+)$/);
      if (req.method === "GET" && affiliateGo) {
        (async () => {
          let productId;
          try { productId = decodeURIComponent(affiliateGo[1]); } catch { return sendJson(res, 400, { ok: false, code: "INVALID_PRODUCT_ID" }); }
          let product;
          try { product = readCatalogue(dataFile).find(item => item.id === productId); }
          catch { return sendJson(res, 503, { ok: false, code: "CATALOGUE_UNAVAILABLE" }); }
          if (!product || typeof product.purchaseUrl !== "string") return sendJson(res, 404, { ok: false, code: "PURCHASE_LINK_NOT_AVAILABLE" });
          try {
            const visitor = await authService.authenticate(readSessionCookie(req.headers.cookie));
            const tracked = await affiliate.recordClick(product, readCookie(req.headers.cookie, "yas_ref"), visitor ? visitor.user.id : null);
            res.writeHead(302, { ...securityHeaders(), "Location": tracked.destination, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
            res.end();
          } catch { return sendJson(res, 400, { ok: false, code: "PURCHASE_LINK_NOT_SAFE" }); }
        })().catch(() => { if (!res.headersSent) sendJson(res, 503, { ok: false, code: "AFFILIATE_TRACKING_UNAVAILABLE" }); });
        return;
      }

      if (pathname === "/api/referrals/me") {
        (async () => {
          const auth = await authService.authenticate(readSessionCookie(req.headers.cookie));
          if (!auth) return sendJson(res, 401, { ok: false, code: "AUTHENTICATION_REQUIRED" });
          if (req.method !== "GET") return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED" });
          const profile = await affiliate.getProfile(auth.user.id);
          return sendJson(res, 200, { ok: true, profile });
        })().catch(() => { if (!res.headersSent) sendJson(res, 503, { ok: false, code: "REFERRAL_PROFILE_UNAVAILABLE" }); });
        return;
      }

      if (req.method === "GET" && pathname === "/api/discover/providers") {
        return sendJson(res, 200, { ok: true, providers: providerRegistry.list() });
      }

      if (req.method === "GET" && pathname === "/api/discover/products") {
        (async () => {
          const params = {
            q: requestUrl.searchParams.get("q") || "",
            category: requestUrl.searchParams.get("category") || "",
            source: requestUrl.searchParams.get("source") || "",
            currency: requestUrl.searchParams.get("currency") || "",
            minPrice: requestUrl.searchParams.has("minPrice") ? requestUrl.searchParams.get("minPrice") : undefined,
            maxPrice: requestUrl.searchParams.has("maxPrice") ? requestUrl.searchParams.get("maxPrice") : undefined,
            sort: requestUrl.searchParams.get("sort") || "relevance",
            limit: requestUrl.searchParams.get("limit") || "20",
            offset: requestUrl.searchParams.get("offset") || "0"
          };
          try {
            const stored = readCatalogue(dataFile);
            const validation = searchCatalogue(stored, params);
            if (validation.error) return sendJson(res, 400, { ok: false, code: validation.error });
            const remote = await providerRegistry.discover(params);
            const combined = [...new Map([...stored, ...remote].map(product => [product.id, product])).values()];
            const result = searchCatalogue(combined, params);
            result.products = result.products.map(withProductEvidence);
            return sendJson(res, 200, { ok: true, ...result, providers: providerRegistry.list().length });
          } catch {
            return sendJson(res, 503, { ok: false, code: "DISCOVERY_UNAVAILABLE" });
          }
        })();
        return;
      }

      if (req.method === "GET" && pathname === "/api/health") {
        try {
          const productCount = readCatalogue(dataFile).length;
          return sendJson(res, 200, {
            ok: true, service: "yas-chat", catalogue: "read-only", productCount,
            storage: { mode: "private-json-single-process", productionReady: false },
            integrations: { productProviders: providerRegistry.list().length, affiliateNetwork: false, payments: false, adNetwork: false },
            productionReady: false,
            blockers: ["Transactional multi-instance database is not configured.", "Email verification, password recovery and owner recovery are not configured.", "Production affiliate, payment and ad-network providers are not connected.", "Legal policies still require operator identity details and qualified review.", "No VPS deployment or live operational monitoring has been completed."]
          });
        } catch {
          return sendJson(res, 503, { ok: false, code: "CATALOGUE_UNAVAILABLE" });
        }
      }

      const productMatch = pathname.match(/^\/api\/products\/([^/]+)$/);
      if (req.method === "GET" && productMatch) {
        let productId;
        try { productId = decodeURIComponent(productMatch[1]); }
        catch { return sendJson(res, 400, { ok: false, code: "INVALID_PRODUCT_ID" }); }
        if (!productId || productId.length > 120 || /[\u0000-\u001f]/.test(productId)) {
          return sendJson(res, 400, { ok: false, code: "INVALID_PRODUCT_ID" });
        }
        try {
          const product = readCatalogue(dataFile).find((item) => item.id === productId);
          if (!product) return sendJson(res, 404, { ok: false, code: "PRODUCT_NOT_FOUND" });
          return sendJson(res, 200, { ok: true, product: withProductEvidence(product) });
        } catch {
          return sendJson(res, 503, { ok: false, code: "CATALOGUE_UNAVAILABLE" });
        }
      }

      if (req.method === "GET" && pathname === "/api/products") {
        const q = (requestUrl.searchParams.get("q") || "").trim();
        const category = (requestUrl.searchParams.get("category") || "").trim();
        const limitRaw = requestUrl.searchParams.get("limit") || "20";
        const offsetRaw = requestUrl.searchParams.get("offset") || "0";
        const limit = Number(limitRaw);
        const offset = Number(offsetRaw);

        if (q.length > MAX_QUERY_LENGTH || category.length > 60 ||
            !Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT ||
            !Number.isInteger(offset) || offset < 0 || offset > 1000000) {
          return sendJson(res, 400, { ok: false, code: "INVALID_CATALOGUE_QUERY" });
        }

        try {
          const all = readCatalogue(dataFile);
          const needle = q.toLocaleLowerCase();
          const filtered = all.filter((p) =>
            (!category || p.category.toLocaleLowerCase() === category.toLocaleLowerCase()) &&
            (!needle || [p.title, p.brand, p.category, p.description]
              .filter(Boolean).join(" ").toLocaleLowerCase().includes(needle))
          );
          const products = filtered.slice(offset, offset + limit).map(withProductEvidence);
          return sendJson(res, 200, {
            ok: true,
            products,
            pagination: { limit, offset, total: filtered.length, hasMore: offset + products.length < filtered.length }
          });
        } catch {
          return sendJson(res, 503, { ok: false, code: "CATALOGUE_UNAVAILABLE" });
        }
      }

      if (pathname.startsWith("/api/")) {
        return sendJson(res, 404, { ok: false, code: "API_ROUTE_NOT_FOUND" });
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED" });
      }

      let relative;
      try { relative = decodeURIComponent(pathname).replace(/^\/+/, ""); }
      catch { return sendJson(res, 400, { ok: false, code: "INVALID_PATH_ENCODING" }); }
      if (/[\u0000-\u001f]/.test(relative)) {
        return sendJson(res, 400, { ok: false, code: "INVALID_PATH" });
      }
      const filePath = path.resolve(publicDir, relative || "index.html");
      if (filePath !== publicDir && !filePath.startsWith(publicDir + path.sep)) {
        return sendJson(res, 403, { ok: false, code: "PATH_NOT_ALLOWED" });
      }

      fs.realpath(publicDir, (rootError, realPublicDir) => {
        if (rootError) return sendJson(res, 503, { ok: false, code: "STATIC_STORAGE_UNAVAILABLE" });
        fs.realpath(filePath, (fileError, realFilePath) => {
          if (fileError) return sendJson(res, 404, { ok: false, code: "FILE_NOT_FOUND" });
          if (realFilePath !== realPublicDir && !realFilePath.startsWith(realPublicDir + path.sep)) {
            return sendJson(res, 403, { ok: false, code: "PATH_NOT_ALLOWED" });
          }
          fs.readFile(realFilePath, (readError, data) => {
            if (readError) return sendJson(res, 404, { ok: false, code: "FILE_NOT_FOUND" });
            const ext = path.extname(realFilePath).toLowerCase();
            const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
            res.writeHead(200, {
              ...securityHeaders(),
              "Content-Type": types[ext] || "application/octet-stream",
              "Cache-Control": "no-store"
            });
            if (req.method === "HEAD") return res.end();
            res.end(data);
          });
        });
      });
    } catch {
      if (!res.headersSent) return sendJson(res, 400, { ok: false, code: "INVALID_REQUEST" });
      res.destroy();
    }
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 15000;
  server.keepAliveTimeout = 5000;
  server.timeout = 30000;
  server.maxRequestsPerSocket = 1000;
  server.maxHeadersCount = 100;
  return server;
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, "0.0.0.0", () => {
    console.log("YAS Chat server listening on port " + PORT);
    console.warn("YAS Chat uses private single-process JSON stores. This build is not production-ready for multi-instance or high-concurrency workloads.");
  });
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log("Received " + signal + "; draining HTTP connections.");
    server.close(() => process.exit(0));
    const forceTimer = setTimeout(() => {
      server.closeAllConnections();
      process.exit(1);
    }, 10000);
    forceTimer.unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

module.exports = { createServer, readCatalogue, securityHeaders, clientAddress };
