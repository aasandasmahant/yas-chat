"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

test("VPS staging templates use a non-root, loopback-only, least-privilege container", async () => {
  const root = __dirname;
  const [dockerfile, compose, nginx, envExample, ignore, guide] = await Promise.all([
    fs.readFile(path.join(root, "Dockerfile"), "utf8"),
    fs.readFile(path.join(root, "docker-compose.yml"), "utf8"),
    fs.readFile(path.join(root, "deploy", "nginx-yas-chat.conf.example"), "utf8"),
    fs.readFile(path.join(root, ".env.example"), "utf8"),
    fs.readFile(path.join(root, ".dockerignore"), "utf8"),
    fs.readFile(path.join(root, "deploy", "README.md"), "utf8")
  ]);
  assert.match(dockerfile, /FROM node:22-bookworm-slim/);
  assert.match(dockerfile, /USER node/);
  assert.match(compose, /127\.0\.0\.1:3000:3000/);
  assert.match(compose, /read_only: true/);
  assert.match(compose, /cap_drop:[\s\S]*ALL/);
  assert.match(compose, /no-new-privileges:true/);
  assert.match(compose, /yas_private_data:\/app\/data\/private/);
  assert.match(nginx, /proxy_set_header X-Forwarded-For \$remote_addr/);
  assert.match(envExample, /YAS_TRUST_PROXY_TLS=1/);
  assert.match(envExample, /GENERATE_WITH_openssl_rand_hex_32/);
  assert.match(ignore, /data\/private/);
  assert.match(guide, /single-instance staging\/demo deployment/);
  assert.match(guide, /productionReady: false/);
  assert.doesNotMatch(compose, /PASSWORD=|API_KEY=|PRIVATE_KEY=/i);
});
