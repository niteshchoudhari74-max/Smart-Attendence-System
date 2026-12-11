"use strict";
// Audit trail for admin master-data changes. Firestore rules force `updatedBy` to be the
// caller's uid on these writes, so the actor recorded here cannot be forged.

const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { db, FieldValue, logger } = require("./common");

const IGNORED = new Set(["updatedAt", "updatedBy"]);

function diff(before, after) {
  const changes = {};
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  for (const k of keys) {
    if (IGNORED.has(k)) continue;
    const a = before ? before[k] : undefined;
    const b = after ? after[k] : undefined;
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    const prim = (v) => v === undefined || v === null || ["string", "number", "boolean"].includes(typeof v);
    changes[k] = { from: prim(a) ? (a ?? null) : "…", to: prim(b) ? (b ?? null) : "…" };
    if (Object.keys(changes).length >= 10) break;
  }
  return changes;
}

function makeTrigger(collection) {
  return onDocumentWritten(`${collection}/{id}`, async (event) => {
    const before = event.data.before;
    const after = event.data.after;
    if (!after.exists) return; // hard deletes are blocked by rules
    const data = after.data();
    if (!data.updatedBy) return;

    const changes = diff(before.exists ? before.data() : null, data);
    if (before.exists && Object.keys(changes).length === 0) return;

    try {
      const actor = await db.doc(`users/${data.updatedBy}`).get();
      await db.collection("auditLogs").add({
        actorId: data.updatedBy,
        actorName: actor.exists ? actor.data().fullName : "",
        action: `${collection}.${before.exists ? "update" : "create"}`,
        targetType: collection,
        targetId: event.params.id,
        details: {
          label: data.name || data.subjectName || "",
          active: typeof data.active === "boolean" ? data.active : null,
          changes: before.exists ? changes : {},
        },
        createdAt: FieldValue.serverTimestamp(),
      });
    } catch (err) {
      logger.error(`audit trigger failed for ${collection}`, err);
    }
  });
}

exports.auditDepartments = makeTrigger("departments");
exports.auditClasses = makeTrigger("classes");
exports.auditSubjects = makeTrigger("subjects");
exports.auditAssignments = makeTrigger("assignments");
exports.auditSettings = makeTrigger("settings");
