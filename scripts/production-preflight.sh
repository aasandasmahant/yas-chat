#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

node - <<'NODE'
const major = Number(process.versions.node.split(".")[0]);
if (!Number.isInteger(major) || major < 22) {
  console.error("Production validation requires Node.js 22 or newer.");
  process.exit(1);
}
console.log("Runtime version:", process.version);
NODE

for file in ./*.js ./public/*.js; do
  [ -f "$file" ] || continue
  node --check "$file"
done

for file in ./scripts/*.sh; do
  [ -f "$file" ] || continue
  bash -n "$file"
done

if command -v git >/dev/null 2>&1; then
  while IFS= read -r tracked; do
    base="${tracked##*/}"
    case "$base" in
      .env|.env.*)
        if [ "$base" != ".env.example" ]; then
          echo "Refusing validation: secret environment file is tracked: $tracked" >&2
          exit 1
        fi
        ;;
    esac
  done < <(git ls-files)
fi

node - <<'NODE'
const fs = require("node:fs");
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
if (!pkg.scripts || pkg.scripts.test !== "node --test") {
  throw new Error("Expected built-in Node test runner configuration.");
}
const envExample = fs.readFileSync(".env.example", "utf8");
if (!envExample.includes("YAS_OWNER_BOOTSTRAP_TOKEN=") ||
    !envExample.includes("GENERATE_WITH_openssl_rand_hex_32")) {
  throw new Error("Owner bootstrap example must use a generated placeholder, never a real secret.");
}
const compose = fs.readFileSync("docker-compose.yml", "utf8");
if (!compose.includes('127.0.0.1:3000:3000') ||
    !compose.includes("read_only: true") ||
    !compose.includes("cap_drop:")) {
  throw new Error("Container staging security baseline is incomplete.");
}
console.log("Secret-file, bootstrap-placeholder and container-baseline checks passed.");
NODE

npm test
echo "YAS Chat production preflight checks passed."
