"use strict";
// markAttendance — the ONLY code path that can create a "present" record.
// The browser sends: scanned QR text + GPS reading. It never sends a status.

const { onCall } = require("firebase-functions/v2/https");
const { db, FieldValue, Timestamp, HttpsError, requireRole, wrap, getSettings } = require("./common");
const { parseQr, verifyQrToken, parseLocation, haversineMeters } = require("./util");

// Deliberately vague: do not tell an attacker whether the session id or the token was wrong.
const BAD_QR = "This QR code is invalid or has expired. Ask your teacher to show the current code.";

exports.markAttendance = onCall(wrap(async (req) => {
  const actor = await requireRole(req, ["student"]);
  const d = req.data || {};

  const parsed = parseQr(d.qr);
  if (!parsed) throw new HttpsError("invalid-argument", "This is not an attendance QR code.");
  const loc = parseLocation(d);

  const settings = await getSettings();
  if (!settings.configured) {
    throw new HttpsError("failed-precondition",
      "The college location has not been configured. Please contact the administrator.");
  }

  const { sessionId, token } = parsed;
  const sessRef = db.doc(`sessions/${sessionId}`);
  const attRef = db.doc(`attendance/${sessionId}_${actor.uid}`);
  const [sSnap, secSnap, aSnap] = await Promise.all([
    sessRef.get(), db.doc(`sessionSecrets/${sessionId}`).get(), attRef.get(),
  ]);
  if (!sSnap.exists || !secSnap.exists) throw new HttpsError("failed-precondition", BAD_QR);

  const s = sSnap.data();
  const nowMs = Date.now();

  // 1. Session must be live (server clock).
  if (s.status !== "active" || s.expiresAt.toMillis() <= nowMs) {
    throw new HttpsError("failed-precondition", "This attendance session has ended.");
  }

  // 2. Token must be the current (or previous) rotating HMAC for this session.
  if (!verifyQrToken(secSnap.data().secret, sessionId, token, nowMs, s.qrWindowSeconds)) {
    throw new HttpsError("failed-precondition", BAD_QR);
  }

  // 3. Eligibility: student must be in this session's class snapshot AND still in that class.
  const me = secSnap.data().eligible && secSnap.data().eligible[actor.uid];
  if (!me || actor.profile.classId !== s.classId) {
    throw new HttpsError("permission-denied", "You are not enrolled in the class for this session.");
  }

  // 4. Duplicate (fast path; the transaction below is the authoritative check).
  if (aSnap.exists) {
    throw new HttpsError("already-exists", "Your attendance is already recorded for this session.");
  }

  // 5. Location. NOTE: browser GPS is self-reported and can be spoofed; this is one
  //    signal alongside the live QR, never proof of presence on its own.
  if (loc.accuracy > settings.maxAccuracyMeters) {
    throw new HttpsError("failed-precondition",
      `Your GPS accuracy is too low (±${Math.round(loc.accuracy)} m, need ±${settings.maxAccuracyMeters} m or better). ` +
      "Move near a window or outdoors, wait a few seconds and try again.");
  }
  const distance = haversineMeters(loc.latitude, loc.longitude, settings.latitude, settings.longitude);
  if (distance > settings.radiusMeters) {
    throw new HttpsError("failed-precondition",
      `You appear to be ${Math.round(distance)} m from the college; the allowed radius is ${settings.radiusMeters} m.`);
  }

  // 6. Atomic create. Re-checks session state inside the transaction so a close/expiry that
  //    happens mid-request wins, and the deterministic document id blocks duplicates.
  const ua = String(req.rawRequest?.headers?.["user-agent"] || "").slice(0, 200);
  await db.runTransaction(async (tx) => {
    const [fresh, existing] = await Promise.all([tx.get(sessRef), tx.get(attRef)]);
    const f = fresh.data();
    if (f.status !== "active" || f.expiresAt.toMillis() <= Date.now()) {
      throw new HttpsError("failed-precondition", "This attendance session has ended.");
    }
    if (existing.exists) {
      throw new HttpsError("already-exists", "Your attendance is already recorded for this session.");
    }
    tx.create(attRef, {
      sessionId,
      studentId: actor.uid,
      studentName: me.name,
      enrollmentNo: me.enrollmentNo,
      classId: s.classId,
      subjectId: s.subjectId,
      subjectName: s.subjectName,
      teacherId: s.teacherId,
      date: s.date,
      status: "present",
      markedAt: FieldValue.serverTimestamp(),
      location: {
        latitude: loc.latitude,
        longitude: loc.longitude,
        accuracy: Math.round(loc.accuracy),
        distanceMeters: Math.round(distance),
        radiusMeters: settings.radiusMeters,
        withinRadius: true,
      },
      method: "qr+gps",
      userAgent: ua,
    });
    tx.update(sessRef, { presentCount: FieldValue.increment(1) });
  });

  return {
    status: "present",
    subjectName: s.subjectName,
    className: s.className,
    distanceMeters: Math.round(distance),
    markedAt: Timestamp.now().toMillis(),
  };
}));
