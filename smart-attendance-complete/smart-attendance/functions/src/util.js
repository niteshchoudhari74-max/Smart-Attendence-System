"use strict";
// Pure helpers (no Firebase imports) so they can be unit-tested with `npm test`.

const crypto = require("crypto");

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
  }
}

// ---------- validation / sanitisation ----------
function cleanText(v, max = 10000) {
  return String(v ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function str(v, { name = "Value", min = 1, max = 100, optional = false } = {}) {
  if (v === undefined || v === null || v === "") {
    if (optional) return "";
    throw new ValidationError(`${name} is required.`);
  }
  if (typeof v !== "string") throw new ValidationError(`${name} must be text.`);
  const out = cleanText(v);
  if (out.length < min) throw new ValidationError(`${name} must be at least ${min} characters.`);
  if (out.length > max) throw new ValidationError(`${name} must be at most ${max} characters.`);
  return out;
}

function emailOf(v) {
  const e = String(v ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) || e.length > 254) {
    throw new ValidationError("Enter a valid email address.");
  }
  return e;
}

function phoneOf(v) {
  if (v === undefined || v === null || v === "") return "";
  const p = String(v).trim();
  if (!/^\+?[0-9 ()-]{7,15}$/.test(p)) throw new ValidationError("Enter a valid phone number.");
  return p;
}

function enrollmentOf(v) {
  const e = String(v ?? "").trim();
  if (!/^[A-Za-z0-9/_-]{3,30}$/.test(e)) {
    throw new ValidationError("Enrollment number must be 3–30 letters, numbers, / _ or -.");
  }
  return e;
}

function passwordOf(v) {
  if (typeof v !== "string" || v.length < 8) throw new ValidationError("Password must be at least 8 characters.");
  if (v.length > 128) throw new ValidationError("Password is too long.");
  if (!/[A-Za-z]/.test(v) || !/[0-9]/.test(v)) throw new ValidationError("Password needs at least one letter and one number.");
  return v;
}

/** Firestore document id supplied by a client (never allow "/" or odd characters). */
function idOf(v, name = "Id") {
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(v)) throw new ValidationError(`${name} is invalid.`);
  return v;
}

function oneOf(v, allowed, name = "Value") {
  if (!allowed.includes(v)) throw new ValidationError(`${name} must be one of: ${allowed.join(", ")}.`);
  return v;
}

// ---------- geo ----------
const EARTH_RADIUS_M = 6371008.8;
const toRad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
function haversineMeters(lat1, lon1, lat2, lon2) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Validates a browser geolocation payload. Returns { latitude, longitude, accuracy }. */
function parseLocation(d) {
  const latitude = Number(d?.latitude);
  const longitude = Number(d?.longitude);
  const accuracy = Number(d?.accuracy);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new ValidationError("Your location could not be read. Allow location access and try again.");
  }
  if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100000) {
    throw new ValidationError("Your location accuracy could not be read. Try again.");
  }
  return { latitude, longitude, accuracy };
}

// ---------- QR tokens ----------
// QR payload: "SA1.<sessionId>.<token>"
// token = base64url(HMAC-SHA256(sessionSecret, "<sessionId>:<windowIndex>")) truncated to 22 chars (132 bits).
// A new window starts every `windowSeconds`; the current and previous window are accepted,
// so a screenshot or forwarded photo stops working after at most 2 windows.

const QR_RE = /^SA1\.([A-Za-z0-9]{20})\.([A-Za-z0-9_-]{22})$/;

function randomSecret() {
  return crypto.randomBytes(32).toString("base64");
}

const windowIndex = (nowMs, windowSeconds) => Math.floor(nowMs / (windowSeconds * 1000));

function qrToken(secret, sessionId, wIndex) {
  return crypto
    .createHmac("sha256", Buffer.from(secret, "base64"))
    .update(`${sessionId}:${wIndex}`)
    .digest("base64url")
    .slice(0, 22);
}

function buildQr(secret, sessionId, nowMs, windowSeconds) {
  return `SA1.${sessionId}.${qrToken(secret, sessionId, windowIndex(nowMs, windowSeconds))}`;
}

function parseQr(qr) {
  if (typeof qr !== "string" || qr.length > 100) return null;
  const m = QR_RE.exec(qr.trim());
  return m ? { sessionId: m[1], token: m[2] } : null;
}

/** Constant-time check against the current and previous window. */
function verifyQrToken(secret, sessionId, token, nowMs, windowSeconds) {
  const w = windowIndex(nowMs, windowSeconds);
  const given = Buffer.from(String(token));
  let ok = false;
  for (const idx of [w, w - 1]) {
    const expected = Buffer.from(qrToken(secret, sessionId, idx));
    if (expected.length === given.length && crypto.timingSafeEqual(expected, given)) ok = true;
  }
  return ok;
}

// ---------- dates ----------
/** YYYY-MM-DD in the given IANA timezone. */
function dateInTz(date = new Date(), tz = "Asia/Kolkata") {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}

module.exports = {
  ValidationError, cleanText, str, emailOf, phoneOf, enrollmentOf, passwordOf, idOf, oneOf,
  haversineMeters, parseLocation,
  randomSecret, windowIndex, qrToken, buildQr, parseQr, verifyQrToken,
  dateInTz,
};
