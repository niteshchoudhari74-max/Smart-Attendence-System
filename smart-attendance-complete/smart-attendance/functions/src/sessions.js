"use strict";
// Attendance sessions: create, rotating QR token, close (manual or automatic).

const { onCall } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const {
  db, FieldValue, Timestamp, HttpsError, logger, requireRole, wrap, getSettings,
} = require("./common");
const { idOf, randomSecret, buildQr, windowIndex, dateInTz, ValidationError } = require("./util");

const BATCH_SIZE = 400;

// ---------- create ----------
exports.createSession = onCall(wrap(async (req) => {
  const actor = await requireRole(req, ["teacher"]);
  const d = req.data || {};
  const assignmentId = idOf(d.assignmentId, "Assignment");
  const settings = await getSettings();

  const minutes = Math.round(Number(d.minutes ?? settings.defaultSessionMinutes));
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 240) {
    throw new ValidationError("Session length must be between 1 and 240 minutes.");
  }

  const aSnap = await db.doc(`assignments/${assignmentId}`).get();
  const a = aSnap.exists ? aSnap.data() : null;
  if (!a || a.active !== true || a.teacherId !== actor.uid) {
    throw new HttpsError("permission-denied", "You are not assigned to that class and subject.");
  }
  const [cSnap, sSnap] = await Promise.all([
    db.doc(`classes/${a.classId}`).get(),
    db.doc(`subjects/${a.subjectId}`).get(),
  ]);
  if (!cSnap.exists || cSnap.data().active !== true || !sSnap.exists || sSnap.data().active !== true) {
    throw new HttpsError("failed-precondition", "The class or subject is inactive.");
  }

  const nowMs = Date.now();

  // One live session per class+subject.
  const open = await db.collection("sessions")
    .where("teacherId", "==", actor.uid).where("status", "==", "active").get();
  const clash = open.docs.find((s) => {
    const v = s.data();
    return v.classId === a.classId && v.subjectId === a.subjectId && v.expiresAt.toMillis() > nowMs;
  });
  if (clash) {
    throw new HttpsError("failed-precondition",
      "You already have an active session for this class and subject. Close it first.");
  }

  // Snapshot of eligible students (kept server-side only).
  const studs = await db.collection("users")
    .where("role", "==", "student").where("classId", "==", a.classId).where("status", "==", "active").get();
  if (studs.empty) throw new HttpsError("failed-precondition", "No active students are enrolled in this class.");
  const eligible = {};
  studs.forEach((s) => {
    const u = s.data();
    eligible[s.id] = { name: u.fullName, enrollmentNo: u.enrollmentNo || "", rollNo: u.rollNo || "" };
  });

  const sessionRef = db.collection("sessions").doc();
  const batch = db.batch();
  batch.set(sessionRef, {
    teacherId: actor.uid,
    teacherName: actor.name,
    classId: a.classId,
    className: a.className,
    subjectId: a.subjectId,
    subjectName: a.subjectName,
    date: dateInTz(new Date(nowMs), settings.timezone),
    startsAt: Timestamp.fromMillis(nowMs),
    expiresAt: Timestamp.fromMillis(nowMs + minutes * 60000),
    status: "active",
    closedAt: null,
    closedBy: null,
    qrWindowSeconds: settings.qrWindowSeconds,
    totalEligible: studs.size,
    presentCount: 0,
    absentCount: 0,
    absentsFinalized: false,
    createdAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.doc(`sessionSecrets/${sessionRef.id}`), {
    secret: randomSecret(),
    eligible,
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
  return { sessionId: sessionRef.id, expiresAt: nowMs + minutes * 60000 };
}));

// ---------- rotating QR token ----------
exports.getQrToken = onCall(wrap(async (req) => {
  const actor = await requireRole(req, ["teacher", "admin"]);
  const sessionId = idOf((req.data || {}).sessionId, "Session");
  const [sSnap, secSnap] = await Promise.all([
    db.doc(`sessions/${sessionId}`).get(),
    db.doc(`sessionSecrets/${sessionId}`).get(),
  ]);
  if (!sSnap.exists || !secSnap.exists) throw new HttpsError("not-found", "Session not found.");
  const s = sSnap.data();
  if (actor.role === "teacher" && s.teacherId !== actor.uid) {
    throw new HttpsError("permission-denied", "This is not your session.");
  }
  const nowMs = Date.now();
  if (s.status !== "active" || s.expiresAt.toMillis() <= nowMs) {
    throw new HttpsError("failed-precondition", "This session is no longer active.");
  }
  const windowMs = s.qrWindowSeconds * 1000;
  const w = windowIndex(nowMs, s.qrWindowSeconds);
  return {
    qr: buildQr(secSnap.data().secret, sessionId, nowMs, s.qrWindowSeconds),
    refreshInMs: (w + 1) * windowMs - nowMs, // when the client should fetch the next token
    sessionExpiresAt: s.expiresAt.toMillis(),
    serverNow: nowMs, // lets the browser correct for a wrong device clock
  };
}));

// ---------- closing ----------
/**
 * Mark the session closed (atomically), then write `absent` records for every eligible
 * student with no record. Idempotent: safe to re-run after a partial failure.
 */
async function closeSessionById(sessionId, closedBy) {
  const ref = db.doc(`sessions/${sessionId}`);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw new HttpsError("not-found", "Session not found.");
    if (s.data().status === "active") {
      tx.update(ref, { status: "closed", closedAt: Timestamp.now(), closedBy });
    }
  });
  await finalizeAbsents(sessionId);
}

async function finalizeAbsents(sessionId) {
  const ref = db.doc(`sessions/${sessionId}`);
  const [sSnap, secSnap, attSnap] = await Promise.all([
    ref.get(),
    db.doc(`sessionSecrets/${sessionId}`).get(),
    db.collection("attendance").where("sessionId", "==", sessionId).get(),
  ]);
  if (!sSnap.exists) return;
  const s = sSnap.data();
  const eligible = (secSnap.exists && secSnap.data().eligible) || {};
  const have = new Set(attSnap.docs.map((x) => x.data().studentId));
  const absent = Object.entries(eligible).filter(([uid]) => !have.has(uid));

  for (let i = 0; i < absent.length; i += BATCH_SIZE) {
    const chunk = absent.slice(i, i + BATCH_SIZE);
    const docFor = ([uid, st]) => ({
      sessionId, studentId: uid, studentName: st.name, enrollmentNo: st.enrollmentNo,
      classId: s.classId, subjectId: s.subjectId, subjectName: s.subjectName,
      teacherId: s.teacherId, date: s.date, status: "absent", markedAt: null,
      location: null, method: "none", userAgent: "",
    });
    try {
      const batch = db.batch();
      chunk.forEach((e) => batch.create(db.doc(`attendance/${sessionId}_${e[0]}`), docFor(e)));
      await batch.commit();
    } catch (err) {
      // Some record already exists (retry after partial run): fall back to one by one.
      for (const e of chunk) {
        try {
          await db.doc(`attendance/${sessionId}_${e[0]}`).create(docFor(e));
        } catch (inner) {
          if (inner.code !== 6) throw inner;
        }
      }
    }
  }
  const presentTotal = attSnap.docs.filter((x) => x.data().status === "present").length;
  await ref.update({
    absentsFinalized: true,
    absentCount: Math.max(0, Object.keys(eligible).length - presentTotal),
  });
}

exports.closeSession = onCall(wrap(async (req) => {
  const actor = await requireRole(req, ["teacher", "admin"]);
  const sessionId = idOf((req.data || {}).sessionId, "Session");
  const sSnap = await db.doc(`sessions/${sessionId}`).get();
  if (!sSnap.exists) throw new HttpsError("not-found", "Session not found.");
  if (actor.role === "teacher" && sSnap.data().teacherId !== actor.uid) {
    throw new HttpsError("permission-denied", "This is not your session.");
  }
  await closeSessionById(sessionId, actor.role === "admin" ? "admin" : "teacher");
  return { ok: true };
}));

// Every 5 minutes: close expired sessions and repair any that stopped before absents were written.
exports.autoCloseSessions = onSchedule("every 5 minutes", async () => {
  const now = Timestamp.now();
  const expired = await db.collection("sessions")
    .where("status", "==", "active").where("expiresAt", "<=", now).limit(100).get();
  for (const s of expired.docs) {
    try { await closeSessionById(s.id, "auto"); } catch (err) { logger.error("autoClose failed", s.id, err); }
  }
  const unfinished = await db.collection("sessions")
    .where("status", "==", "closed").where("absentsFinalized", "==", false).limit(50).get();
  for (const s of unfinished.docs) {
    try { await finalizeAbsents(s.id); } catch (err) { logger.error("repair failed", s.id, err); }
  }
});
