"use strict";

const net = require("node:net");
const { normalizeIdentity } = require("./product-identity");
const { normalizeAttributedReviews } = require("./product-reviews");

const LIMITS = Object.freeze({
  id: 120,
  title: 180,
  category: 80,
  brand: 100,
  description: 1200,
  sourceId: 64,
  sourceName: 100,
  sourceUrl: 500,
  reviewSources: 12,
  reviewSummary: 500
});

function finiteNumber(value) {
  if (typeof value !== "number" && typeof value !== "string") return NaN;
  if (typeof value === "string" && !value.trim()) return NaN;
  return Number(value);
}

function cleanText(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, maxLength);
}

function safeHttpsUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return undefined;
  try {
    const parsed = new URL(value);
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return undefined;
    if (!hostname || net.isIP(hostname)) return undefined;
    if (hostname === "localhost" || hostname.endsWith(".localhost") ||
        hostname.endsWith(".local") || hostname.endsWith(".internal") ||
        hostname.endsWith(".test") || hostname.endsWith(".invalid") ||
        hostname === "example" || hostname.endsWith(".example") ||
        ["example.com", "example.net", "example.org"].some((domain) =>
          hostname === domain || hostname.endsWith("." + domain))) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function normalizeReviewSources(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, LIMITS.reviewSources).flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const url = safeHttpsUrl(item.url);
    const rating = Number(item.rating);
    const reviewCount = Number(item.reviewCount);
    return [{
      platform: cleanText(item.platform, 40) || "Other",
      ...(url ? { url } : {}),
      ...(item.rating !== null && item.rating !== undefined && item.rating !== "" &&
          Number.isFinite(rating) && rating >= 0 && rating <= 5 ? { rating } : {}),
      ...(item.reviewCount !== null && item.reviewCount !== undefined && item.reviewCount !== "" &&
          Number.isSafeInteger(reviewCount) && reviewCount >= 0 ? { reviewCount } : {}),
      ...(cleanText(item.summary, LIMITS.reviewSummary)
        ? { summary: cleanText(item.summary, LIMITS.reviewSummary) } : {}),
      verified: item.verified === true && Boolean(url)
    }];
  });
}

/**
 * Convert one product from an explicitly authorised provider into the YAS Chat
 * catalogue contract. This function does not fetch remote URLs or accept secrets.
 */
function normalizeAuthorizedProduct(input, source) {
  if (!source || typeof source !== "object" || source.authorized !== true) return null;
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;

  const sourceId = cleanText(source.id, LIMITS.sourceId);
  const sourceName = cleanText(source.name, LIMITS.sourceName);
  const sourceUrl = safeHttpsUrl(source.url);
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(sourceId) || !sourceName || !sourceUrl) return null;

  const providerId = cleanText(input.id, LIMITS.id);
  const title = cleanText(input.title, LIMITS.title);
  const category = cleanText(input.category, LIMITS.category);
  const currency = cleanText(input.currency, 3).toUpperCase();
  let validCurrency = false;
  try {
    validCurrency = /^[A-Z]{3}$/.test(currency) && Intl.supportedValuesOf("currency").includes(currency);
  } catch {
    validCurrency = false;
  }
  const price = typeof input.price === "number" || typeof input.price === "string"
    ? Number(input.price) : NaN;

  if (!providerId || !title || !category || !validCurrency ||
      !Number.isFinite(price) || price < 0) return null;

  const productUrl = safeHttpsUrl(input.buyUrl);
  const imageUrl = safeHttpsUrl(input.imageUrl);
  const originalPrice = input.originalPrice === null || input.originalPrice === undefined ||
    input.originalPrice === "" ? NaN : Number(input.originalPrice);
  const updatedAt = cleanText(input.updatedAt, 40);
  const timestamp = updatedAt ? Date.parse(updatedAt) : NaN;

  return {
    id: sourceId + ":" + providerId,
    title,
    category,
    price,
    currency,
    source: sourceId,
    sourceName,
    sourceUrl,
    ...(cleanText(input.brand, LIMITS.brand) ? { brand: cleanText(input.brand, LIMITS.brand) } : {}),
    ...(cleanText(input.description, LIMITS.description)
      ? { description: cleanText(input.description, LIMITS.description) } : {}),
    ...(productUrl ? { buyUrl: productUrl } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(Number.isFinite(originalPrice) && originalPrice > price ? { originalPrice } : {}),
    ...(Number.isFinite(timestamp) ? { updatedAt: new Date(timestamp).toISOString() } : {}),
    ...normalizeIdentity(input, source),
    reviewSources: normalizeAttributedReviews(input.reviewSources, source)
  };
}

module.exports = { normalizeAuthorizedProduct, normalizeReviewSources, safeHttpsUrl, finiteNumber };
