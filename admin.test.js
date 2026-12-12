"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createAdminService } = require("./admin");

test("owner bootstrap is one-time, role assignment is owner-only and audit events are permission-gated", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yas-admin-"));
  const service = createAdminService({ storeFile: path.join(dir, "admin.json"), now: () => Date.parse("2026-12-12T00:00:00.000Z") });
  const secret = "owner-bootstrap-test-secret-longer-than-32-characters";
  try {
    assert.equal((await service.bootstrapOwner("owner-1", secret, "wrong-secret")).code, "OWNER_BOOTSTRAP_INVALID");
    assert.equal((await service.bootstrapOwner("owner-1", secret, secret)).role, "owner");
    assert.equal((await service.bootstrapOwner("owner-2", secret, secret)).code, "OWNER_ALREADY_CONFIGURED");
    assert.equal(await service.hasPermission("owner-1", "roles:manage"), true);
    assert.equal((await service.assignRole("owner-1", "member-1", "ads_manager")).role, "ads_manager");
    assert.equal(await service.hasPermission("member-1", "ads:manage"), true);
    assert.equal(await service.hasPermission("member-1", "roles:manage"), false);
    assert.equal((await service.assignRole("member-1", "member-2", "admin")).code, "OWNER_PERMISSION_REQUIRED");
    assert.equal((await service.assignRole("owner-1", "owner-1", "admin")).code, "OWNER_ROLE_IMMUTABLE");
    assert.equal((await service.assignRole("owner-1", "member-2", "owner")).code, "INVALID_ROLE_ASSIGNMENT");
    assert.equal((await service.recordEvent("member-1", "campaign-1", "ads.campaign.created", {}, "ads:manage")).ok, true);
    assert.equal((await service.recordEvent("member-1", "member-2", "role.changed", {}, "roles:manage")).code, "ADMIN_PERMISSION_REQUIRED");
    assert.equal((await service.listAudit("owner-1", 20)).events.length, 3);
    assert.equal((await service.listAudit("member-1", 20)).code, "AUDIT_PERMISSION_REQUIRED");
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
