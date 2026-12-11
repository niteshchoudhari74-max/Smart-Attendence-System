"use strict";

const admin = require("firebase-admin");
const { HttpsError } = require("firebase-functions/v2/https");
const logger = require("firebase-functions/logger");
const { ValidationError } = require("./util");

if (!admin.apps.length) admin.initializeApp();

const db = admin.firestore();
const { FieldValue, Timestamp } = admin.firestore;

const ROLES = ["admin", "teacher", "student"];
const STATUSES = ["active", "inactive", "pending"];

const SETTINGS_DEFAULTS = {
  name: "College",
  radiusMeters: 200,
  maxAccuracyMeters: 100,
  defaultSessionMinutes: 10,
  qrWindowSeconds: 30,
  timezone: "Asia/Kolkata",
};

/**
 * Authorise a callable request. Checks the signed token AND the live user document, so a
 * deactivated or demoted user loses access immediately instead of when their ID token expires.
 * Returns { uid, role, name, profile }.
 */
async function requireRole(request, roles) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in.");
  const uid = request.auth.uid;
  const snap = await db.doc(`users/${uid}`).get();
  const profile = snap.exists ? snap.data() : null;
  if (!profile || profile.status !== "active" || !roles.includes(profile.role) ||
      request.auth.token.role !== profile.role) {
    throw new HttpsError("permission-denied", "You do not have permission to do that.");
  }
  return { uid, role: profile.role, name: profile.fullName || "", profile };
}

/** Wrap a callable handler: map validation / Auth errors to safe HttpsErrors, hide internals. */
const wrap = (fn) => async (request) => {
  try {
    return await fn(request);
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    if (err instanceof ValidationError) throw new HttpsError("invalid-argument", err.message);
    if (err && err.code === "auth/email-already-exists") {
      throw new HttpsError("already-exists", "An account with this email already exists.");
    }
    if (err && err.code === "auth/invalid-password") {
      throw new HttpsError("invalid-argument", "That password is not acceptable.");
    }
    logger.error("Unhandled function error", err);
    throw new HttpsError("internal", "Something went wrong. Please try again.");
  }
};

async function getSettings() {
  const snap = await db.doc("settings/college").get();
  const data = snap.exists ? snap.data() : {};
  const configured = Number.isFinite(data.latitude) && Number.isFinite(data.longitude) &&
    Number.isFinite(data.radiusMeters);
  return { ...SETTINGS_DEFAULTS, ...data, configured };
}

/** Write an audit entry. Never throws (an audit failure must not break the user's action). */
async function audit(actor, action, targetType, targetId, details = {}) {
  try {
    await db.collection("auditLogs").add({
      actorId: actor.uid,
      actorName: actor.name || "",
      action,
      targetType,
      targetId,
      details,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    logger.error("Audit write failed", err);
  }
}

module.exports = {
  admin, db, FieldValue, Timestamp, HttpsError, logger,
  ROLES, STATUSES, SETTINGS_DEFAULTS,
  requireRole, wrap, getSettings, audit,
};
