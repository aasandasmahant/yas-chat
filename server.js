"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

const ROOT = __dirname;
const DEFAULT_DATA_FILE = path.join(ROOT, "data", "products.json");
const DEFAULT_PUBLIC_DIR = path.join(ROOT, "public");
const PORT = Number(process.env.PORT || 3000);
const MAX_LIMIT = 50;
const MAX_QUERY_LENGTH = 100;

function readCatalogue(dataFile) {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(dataFile, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return [];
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

function sendJson(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(JSON.stringify(body));
}

function createServer(options = {}) {
  const dataFile = options.dataFile || DEFAULT_DATA_FILE;
  const publicDir = path.resolve(options.publicDir || DEFAULT_PUBLIC_DIR);

  return http.createServer((req, res) => {
    const requestUrl = new URL(req.url || "/", "http://localhost");
    const pathname = requestUrl.pathname;

    if (req.method === "GET" && pathname === "/api/health") {
      return sendJson(res, 200, { ok: true, service: "yas-chat", catalogue: "read-only", productCount: safeCount(dataFile) });
    }

    const productMatch = pathname.match(/^\\/api\\/products\\/([^/]+)$/);
    if (req.method === "GET" && productMatch) {
      let productId;
      try { productId = decodeURIComponent(productMatch[1]); }
      catch { return sendJson(res, 400, { ok: false, code: "INVALID_PRODUCT_ID" }); }
      if (!productId || productId.length > 120 || /[\\u0000-\\u001f]/.test(productId)) {
        return sendJson(res, 400, { ok: false, code: "INVALID_PRODUCT_ID" });
      }
      try {
        const product = readCatalogue(dataFile).find((item) => item.id === productId);
        if (!product) return sendJson(res, 404, { ok: false, code: "PRODUCT_NOT_FOUND" });
        return sendJson(res, 200, { ok: true, product });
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
        const products = filtered.slice(offset, offset + limit);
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

    const relative = pathname === "/" ? "index.html" : decodeURIComponent(pathname).replace(/^\/+/, "");
    const filePath = path.resolve(publicDir, relative);
    if (filePath !== publicDir && !filePath.startsWith(publicDir + path.sep)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      return res.end("Forbidden");
    }

    fs.readFile(filePath, (error, data) => {
      if (error) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
        return res.end("Not Found");
      }
      const ext = path.extname(filePath).toLowerCase();
      const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
      res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin" });
      if (req.method === "HEAD") return res.end();
      res.end(data);
    });
  });
}

function safeCount(dataFile) {
  try { return readCatalogue(dataFile).length; } catch { return 0; }
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, "0.0.0.0", () => {
    console.log("YAS Chat server listening on port " + PORT);
  });
}

module.exports = { createServer, readCatalogue };
