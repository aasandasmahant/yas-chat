"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createServer } = require("./server");

function cookieFrom(response) {
  const value = response.headers.get("set-cookie") || "";
  const match = value.match(/yas_session=([^;]+)/);
  if (!match) throw new Error("Session cookie missing");
  return "yas_session=" + match[1];
}

test("Owner Admin bootstrap, CSRF, role permissions, account suspension and ad administration are enforced", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yas-owner-admin-api-"));
  const previousToken = process.env.YAS_OWNER_BOOTSTRAP_TOKEN;
  const bootstrapToken = "one-time-owner-bootstrap-secret-more-than-32-characters";
  process.env.YAS_OWNER_BOOTSTRAP_TOKEN = bootstrapToken;
  await fs.writeFile(path.join(dir, "products.json"), JSON.stringify({ version: 1, products: [] }));
  const server = createServer({
    dataFile: path.join(dir, "products.json"),
    publicDir: path.join(__dirname, "public"),
    authStoreFile: path.join(dir, "auth.json"),
    savedProductsStoreFile: path.join(dir, "saved.json"),
    chatStoreFile: path.join(dir, "chat.json"),
    preferencesStoreFile: path.join(dir, "preferences.json"),
    affiliateStoreFile: path.join(dir, "affiliate.json"),
    adsStoreFile: path.join(dir, "ads.json"),
    adminStoreFile: path.join(dir, "admin.json")
  });
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const base = "http://127.0.0.1:" + server.address().port;
    const ownerRegister = await fetch(base + "/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "owner@example.test", password: "owner-test-password-123" }) });
    assert.equal(ownerRegister.status, 201);
    const ownerCookie = cookieFrom(ownerRegister);
    const ownerSession = await ownerRegister.json();
    const bootstrap = await fetch(base + "/api/admin/bootstrap-owner", { method: "POST", headers: { "Content-Type": "application/json", "Cookie": ownerCookie, "X-YAS-Owner-Bootstrap-Token": bootstrapToken }, body: JSON.stringify({ csrfToken: ownerSession.csrfToken }) });
    assert.equal(bootstrap.status, 201);
    assert.equal((await (await fetch(base + "/api/admin/me", { headers: { "Cookie": ownerCookie } })).json()).role, "owner");
    const repeated = await fetch(base + "/api/admin/bootstrap-owner", { method: "POST", headers: { "Content-Type": "application/json", "Cookie": ownerCookie, "X-YAS-Owner-Bootstrap-Token": bootstrapToken }, body: JSON.stringify({ csrfToken: ownerSession.csrfToken }) });
    assert.equal(repeated.status, 409);

    const memberRegister = await fetch(base + "/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "member@example.test", password: "member-test-password-123" }) });
    assert.equal(memberRegister.status, 201);
    const memberCookie = cookieFrom(memberRegister);
    const memberSession = await memberRegister.json();
    const users = await fetch(base + "/api/admin/users", { headers: { "Cookie": ownerCookie } });
    assert.equal(users.status, 200);
    const member = (await users.json()).users.find(user => user.email === "member@example.test");
    assert.ok(member);
    assert.equal(member.role, "user");

    const noCsrf = await fetch(base + "/api/admin/users/" + member.id + "/role", { method: "PATCH", headers: { "Content-Type": "application/json", "Cookie": ownerCookie }, body: JSON.stringify({ role: "ads_manager" }) });
    assert.equal(noCsrf.status, 403);
    const assigned = await fetch(base + "/api/admin/users/" + member.id + "/role", { method: "PATCH", headers: { "Content-Type": "application/json", "Cookie": ownerCookie }, body: JSON.stringify({ role: "ads_manager", csrfToken: ownerSession.csrfToken }) });
    assert.equal(assigned.status, 200);

    const forbiddenUsers = await fetch(base + "/api/admin/users", { headers: { "Cookie": memberCookie } });
    assert.equal(forbiddenUsers.status, 403);
    const adList = await fetch(base + "/api/admin/ads", { headers: { "Cookie": memberCookie } });
    assert.equal(adList.status, 200);
    const campaign = await fetch(base + "/api/admin/ads", { method: "POST", headers: { "Content-Type": "application/json", "Cookie": memberCookie }, body: JSON.stringify({ advertiser: "Test advertiser", title: "Test campaign", description: "Test creative", targetUrl: "https://ads.example.test/offer", startsAt: "2026-01-01T00:00:00.000Z", endsAt: "2027-01-01T00:00:00.000Z", csrfToken: memberSession.csrfToken }) });
    assert.equal(campaign.status, 201);
    const noAudit = await fetch(base + "/api/admin/audit", { headers: { "Cookie": memberCookie } });
    assert.equal(noAudit.status, 403);

    const suspended = await fetch(base + "/api/admin/users/" + member.id + "/status", { method: "PATCH", headers: { "Content-Type": "application/json", "Cookie": ownerCookie }, body: JSON.stringify({ status: "disabled", csrfToken: ownerSession.csrfToken }) });
    assert.equal(suspended.status, 200);
    assert.equal((await fetch(base + "/api/auth/me", { headers: { "Cookie": memberCookie } })).status, 401);
    const disabledLogin = await fetch(base + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "member@example.test", password: "member-test-password-123" }) });
    assert.equal(disabledLogin.status, 403);

    const ownerRow = (await (await fetch(base + "/api/admin/users", { headers: { "Cookie": ownerCookie } })).json()).users.find(user => user.role === "owner");
    const protectedOwner = await fetch(base + "/api/admin/users/" + ownerRow.id + "/status", { method: "PATCH", headers: { "Content-Type": "application/json", "Cookie": ownerCookie }, body: JSON.stringify({ status: "disabled", csrfToken: ownerSession.csrfToken }) });
    assert.equal(protectedOwner.status, 403);
    const audit = await fetch(base + "/api/admin/audit", { headers: { "Cookie": ownerCookie } });
    assert.equal(audit.status, 200);
    assert.ok((await audit.json()).events.length >= 3);
  } finally {
    await new Promise(resolve => server.close(resolve));
    if (previousToken === undefined) delete process.env.YAS_OWNER_BOOTSTRAP_TOKEN;
    else process.env.YAS_OWNER_BOOTSTRAP_TOKEN = previousToken;
    await fs.rm(dir, { recursive: true, force: true });
  }
});
