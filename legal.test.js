"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

test("legal documents disclose current development limitations and key programme terms", async () => {
  const root = path.join(__dirname, "public");
  const [privacy, terms, commission, about, index] = await Promise.all([
    fs.readFile(path.join(root, "privacy.html"), "utf8"),
    fs.readFile(path.join(root, "terms.html"), "utf8"),
    fs.readFile(path.join(root, "commission.html"), "utf8"),
    fs.readFile(path.join(root, "about.html"), "utf8"),
    fs.readFile(path.join(root, "index.html"), "utf8")
  ]);
  for (const document of [privacy, terms, commission]) {
    assert.match(document, /DRAFT|draft/i);
    assert.match(document, /12 December 2026/);
  }
  assert.match(privacy, /qualified counsel/i);
  assert.match(terms, /qualified legal review/i);
  assert.match(commission, /qualified legal and tax advisers/i);
  assert.match(privacy, /yas_session/);
  assert.match(privacy, /yas_ref/);
  assert.match(privacy, /single server process|single-process/i);
  assert.match(terms, /Sponsored placements are labelled/);
  assert.match(terms, /not 30% of the product purchase price/i);
  assert.match(commission, /30% of the net affiliate commission actually received and approved/i);
  assert.match(commission, /USD \$10 equivalent/);
  assert.match(commission, /No payout is currently available/i);
  assert.match(about, /not a video feed/i);
  assert.match(about, /early development build/i);
  for (const route of ["/about.html", "/privacy.html", "/terms.html", "/commission.html"]) assert.ok(index.includes(route));
});
