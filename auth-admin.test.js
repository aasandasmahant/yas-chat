"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createAuthService } = require("./auth");

test("admin account controls disable login, revoke sessions and return no credential fields", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yas-auth-admin-"));
  const auth = createAuthService({ storeFile: path.join(dir, "auth.json") });
  try {
    const registered = await auth.handle("register", { email: "member@example.test", password: "long-test-password-123" }, "", "test-client");
    assert.equal(registered.status, 201);
    const session = await auth.authenticate(registered.cookie);
    assert.ok(session);
    const users = await auth.listUsers();
    assert.equal(users.length, 1);
    assert.deepEqual(Object.keys(users[0]).sort(), ["createdAt", "email", "id", "status"]);
    const disabled = await auth.setUserStatus(users[0].id, "disabled");
    assert.equal(disabled.ok, true);
    assert.equal(disabled.revokedSessions, 1);
    assert.equal(await auth.authenticate(registered.cookie), null);
    const login = await auth.handle("login", { email: "member@example.test", password: "long-test-password-123" }, "", "test-client");
    assert.equal(login.status, 403);
    assert.equal(login.body.code, "ACCOUNT_DISABLED");
    assert.equal((await auth.setUserStatus(users[0].id, "active")).status, "active");
    const reactivated = await auth.handle("login", { email: "member@example.test", password: "long-test-password-123" }, "", "test-client");
    assert.equal(reactivated.status, 200);
    assert.equal((await auth.revokeUserSessions(users[0].id)).revokedSessions, 1);
    assert.equal(await auth.authenticate(reactivated.cookie), null);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
