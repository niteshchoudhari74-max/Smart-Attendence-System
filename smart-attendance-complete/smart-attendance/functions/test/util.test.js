"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const u = require("../src/util");

test("haversine: 1 degree of longitude at the equator ≈ 111.19 km", () => {
  const d = u.haversineMeters(0, 0, 0, 1);
  assert.ok(Math.abs(d - 111195) < 200, `got ${d}`);
});

test("haversine: identical points are 0 m, ~50 m offset is ~50 m", () => {
  assert.equal(u.haversineMeters(18.5204, 73.8567, 18.5204, 73.8567), 0);
  const d = u.haversineMeters(18.5204, 73.8567, 18.5204 + 50 / 111195, 73.8567);
  assert.ok(Math.abs(d - 50) < 1, `got ${d}`);
});

test("parseLocation accepts valid and rejects bad input", () => {
  assert.deepEqual(u.parseLocation({ latitude: "18.5", longitude: 73.8, accuracy: 12 }),
    { latitude: 18.5, longitude: 73.8, accuracy: 12 });
  for (const bad of [{}, { latitude: 91, longitude: 0, accuracy: 1 }, { latitude: 0, longitude: 181, accuracy: 1 },
    { latitude: 0, longitude: 0, accuracy: -1 }, { latitude: NaN, longitude: 0, accuracy: 1 },
    { latitude: 0, longitude: 0 }]) {
    assert.throws(() => u.parseLocation(bad), u.ValidationError);
  }
});

const SID = "AbCdEfGhIjKlMnOpQrSt"; // 20 chars like a Firestore auto-id

test("QR token verifies in current and previous window, not older, not forged", () => {
  const secret = u.randomSecret();
  const win = 30;
  const t0 = 1_700_000_000_000;
  const qr = u.buildQr(secret, SID, t0, win);
  const { sessionId, token } = u.parseQr(qr);
  assert.equal(sessionId, SID);
  assert.ok(u.verifyQrToken(secret, sessionId, token, t0, win));
  assert.ok(u.verifyQrToken(secret, sessionId, token, t0 + win * 1000, win), "previous window accepted");
  assert.ok(!u.verifyQrToken(secret, sessionId, token, t0 + 2 * win * 1000, win), "two windows later rejected");
  assert.ok(!u.verifyQrToken(u.randomSecret(), sessionId, token, t0, win), "other secret rejected");
  assert.ok(!u.verifyQrToken(secret, SID.replace("A", "B"), token, t0, win), "other session rejected");
  assert.ok(!u.verifyQrToken(secret, sessionId, token.slice(0, -1) + (token.endsWith("a") ? "b" : "a"), t0, win));
  assert.ok(!u.verifyQrToken(secret, sessionId, "short", t0, win));
});

test("parseQr rejects malformed payloads", () => {
  for (const bad of ["", null, 42, "SA2.x.y", `SA1.${SID}`, `SA1.${SID}.tooShort`, `SA1.${SID}.${"a".repeat(23)}`,
    `SA1.${SID}/../.${"a".repeat(22)}`, "x".repeat(500)]) {
    assert.equal(u.parseQr(bad), null);
  }
});

test("validators", () => {
  assert.equal(u.emailOf("  Foo@Bar.COM "), "foo@bar.com");
  assert.throws(() => u.emailOf("nope"), u.ValidationError);
  assert.throws(() => u.passwordOf("short1"), u.ValidationError);
  assert.throws(() => u.passwordOf("allletters"), u.ValidationError);
  assert.equal(u.passwordOf("abcdefg1"), "abcdefg1");
  assert.equal(u.enrollmentOf("ADYPU/2025/001"), "ADYPU/2025/001");
  assert.throws(() => u.enrollmentOf("a b"), u.ValidationError);
  assert.throws(() => u.idOf("../users/x"), u.ValidationError);
  assert.equal(u.idOf("abc_DEF-123"), "abc_DEF-123");
  assert.throws(() => u.oneOf("owner", ["admin", "teacher", "student"], "Role"), u.ValidationError);
  assert.equal(u.str("  a   b\u0000c ", { min: 1, max: 10 }), "a b c");
  assert.throws(() => u.str("x".repeat(11), { max: 10 }), u.ValidationError);
  assert.equal(u.phoneOf(""), "");
  assert.throws(() => u.phoneOf("abc"), u.ValidationError);
});

test("dateInTz uses the college timezone, not UTC", () => {
  // 20:00 UTC on 6 Dec is already 7 Dec in IST (UTC+5:30)
  assert.equal(u.dateInTz(new Date("2026-12-06T20:00:00Z"), "Asia/Kolkata"), "2026-12-07");
  assert.equal(u.dateInTz(new Date("2026-12-06T20:00:00Z"), "UTC"), "2026-12-06");
});
