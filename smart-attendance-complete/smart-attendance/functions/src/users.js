"use strict";
// Account management. ONLY these functions can create users or touch roles/claims,
// and only admins can reach the privileged ones. registerStudent always creates a
// *pending student*; there is no way to request another role from the browser.

const { onCall } = require("firebase-functions/v2/https");
const {
  admin, db, FieldValue, HttpsError, ROLES, STATUSES, requireRole, wrap, audit,
} = require("./common");
const {
  str, emailOf, phoneOf, enrollmentOf, passwordOf, idOf, oneOf,
} = require("./util");

// ---------- enrollment-number uniqueness (race-safe via create()) ----------
const enrollKey = (no) => `enrollment_${encodeURIComponent(no.toLowerCase())}`;

async function claimEnrollment(no, uid) {
  const ref = db.collection("uniqueKeys").doc(enrollKey(no));
  try {
    await ref.create({ uid, createdAt: FieldValue.serverTimestamp() });
  } catch (err) {
    if (err.code === 6) { // ALREADY_EXISTS
      const snap = await ref.get();
      if (snap.exists && snap.data().uid === uid) return; // same owner (idempotent)
      throw new HttpsError("already-exists", "That enrollment number is already registered.");
    }
    throw err;
  }
}

async function releaseEnrollment(no, uid) {
  const ref = db.collection("uniqueKeys").doc(enrollKey(no));
  const snap = await ref.get();
  if (snap.exists && snap.data().uid === uid) await ref.delete();
}

async function assertClassExists(classId) {
  const snap = await db.doc(`classes/${classId}`).get();
  if (!snap.exists || snap.data().active !== true) {
    throw new HttpsError("failed-precondition", "The selected class does not exist or is inactive.");
  }
}

/** Create Auth user + claims + profile document. Rolls back on failure. */
async function createAccount(p, createdBy) {
  const active = p.status === "active";
  const record = await admin.auth().createUser({
    email: p.email, password: p.password, displayName: p.fullName, disabled: false,
  });
  const uid = record.uid;
  try {
    if (p.role === "student") await claimEnrollment(p.enrollmentNo, uid);
    await admin.auth().setCustomUserClaims(uid, { role: p.role, active });
    await db.doc(`users/${uid}`).set({
      role: p.role,
      status: p.status,
      fullName: p.fullName,
      email: p.email,
      phone: p.phone || "",
      departmentId: p.departmentId || null,
      classId: p.classId || null,
      enrollmentNo: p.role === "student" ? p.enrollmentNo : "",
      rollNo: p.rollNo || "",
      employeeId: p.employeeId || "",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdBy,
    });
  } catch (err) {
    await admin.auth().deleteUser(uid).catch(() => {});
    if (p.role === "student") await releaseEnrollment(p.enrollmentNo, uid).catch(() => {});
    throw err;
  }
  return uid;
}

// ---------- public self-registration (students only, always pending) ----------
exports.registerStudent = onCall(wrap(async (req) => {
  const d = req.data || {};
  const uid = await createAccount({
    role: "student",
    status: "pending",
    fullName: str(d.fullName, { name: "Full name", min: 2, max: 100 }),
    email: emailOf(d.email),
    password: passwordOf(d.password),
    phone: phoneOf(d.phone),
    enrollmentNo: enrollmentOf(d.enrollmentNo),
  }, "self");
  return { uid, status: "pending" };
}));

// ---------- admin: create user ----------
exports.adminCreateUser = onCall(wrap(async (req) => {
  const actor = await requireRole(req, ["admin"]);
  const d = req.data || {};
  const role = oneOf(d.role, ROLES, "Role");
  const status = d.status ? oneOf(d.status, ["active", "inactive"], "Status") : "active";

  const p = {
    role,
    status,
    fullName: str(d.fullName, { name: "Full name", min: 2, max: 100 }),
    email: emailOf(d.email),
    password: passwordOf(d.password),
    phone: phoneOf(d.phone),
    departmentId: d.departmentId ? idOf(d.departmentId, "Department") : null,
    classId: null,
    enrollmentNo: "",
    rollNo: "",
    employeeId: "",
  };
  if (role === "student") {
    p.enrollmentNo = enrollmentOf(d.enrollmentNo);
    p.rollNo = str(d.rollNo, { name: "Roll number", max: 20, optional: true });
    p.classId = d.classId ? idOf(d.classId, "Class") : null;
    if (status === "active" && !p.classId) {
      throw new HttpsError("invalid-argument", "Select a class for an active student.");
    }
    if (p.classId) await assertClassExists(p.classId);
  }
  if (role === "teacher") {
    p.employeeId = str(d.employeeId, { name: "Employee id", max: 30, optional: true });
  }

  const uid = await createAccount(p, actor.uid);
  await audit(actor, "user.create", "user", uid, { role, email: p.email, status });
  return { uid };
}));

// ---------- admin: update / deactivate / approve / change role / reset password ----------
exports.adminUpdateUser = onCall(wrap(async (req) => {
  const actor = await requireRole(req, ["admin"]);
  const d = req.data || {};
  const uid = idOf(d.uid, "User");
  const ref = db.doc(`users/${uid}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "User not found.");
  const cur = snap.data();

  const patch = {};
  if (d.fullName !== undefined) patch.fullName = str(d.fullName, { name: "Full name", min: 2, max: 100 });
  if (d.phone !== undefined) patch.phone = phoneOf(d.phone);
  if (d.departmentId !== undefined) patch.departmentId = d.departmentId ? idOf(d.departmentId, "Department") : null;
  if (d.classId !== undefined) patch.classId = d.classId ? idOf(d.classId, "Class") : null;
  if (d.rollNo !== undefined) patch.rollNo = str(d.rollNo, { name: "Roll number", max: 20, optional: true });
  if (d.employeeId !== undefined) patch.employeeId = str(d.employeeId, { name: "Employee id", max: 30, optional: true });
  if (d.enrollmentNo !== undefined) patch.enrollmentNo = d.enrollmentNo ? enrollmentOf(d.enrollmentNo) : "";
  if (d.role !== undefined) patch.role = oneOf(d.role, ROLES, "Role");
  if (d.status !== undefined) patch.status = oneOf(d.status, STATUSES, "Status");

  const final = { ...cur, ...patch };

  // Admins cannot lock themselves out or demote themselves.
  if (uid === actor.uid && (final.role !== cur.role || final.status !== cur.status)) {
    throw new HttpsError("failed-precondition", "You cannot change your own role or status.");
  }

  // Role-specific consistency.
  if (final.role !== "student") {
    patch.classId = null;
    patch.enrollmentNo = "";
    patch.rollNo = "";
    final.classId = null;
    final.enrollmentNo = "";
  } else {
    if (!final.enrollmentNo) throw new HttpsError("invalid-argument", "Students need an enrollment number.");
    if (final.status === "active" && !final.classId) {
      throw new HttpsError("invalid-argument", "Assign a class before activating a student.");
    }
    if (final.classId && (patch.classId !== undefined || final.status === "active")) {
      await assertClassExists(final.classId);
    }
  }
  if (final.role !== "teacher" && cur.role === "teacher" && patch.role !== undefined) patch.employeeId = "";

  // Enrollment uniqueness bookkeeping.
  const oldNo = cur.role === "student" ? cur.enrollmentNo : null;
  const newNo = final.role === "student" ? final.enrollmentNo : null;
  if (newNo && (!oldNo || enrollKey(newNo) !== enrollKey(oldNo))) await claimEnrollment(newNo, uid);

  // Firebase Auth side.
  const authUpdate = {};
  if (patch.fullName) authUpdate.displayName = patch.fullName;
  if (patch.status !== undefined) authUpdate.disabled = final.status === "inactive";
  const wantsPassword = d.newPassword !== undefined && d.newPassword !== "";
  if (wantsPassword) authUpdate.password = passwordOf(d.newPassword);
  if (Object.keys(authUpdate).length) await admin.auth().updateUser(uid, authUpdate);

  const claimsChanged = final.role !== cur.role || final.status !== cur.status;
  if (claimsChanged) {
    await admin.auth().setCustomUserClaims(uid, { role: final.role, active: final.status === "active" });
  }
  if (claimsChanged || wantsPassword) await admin.auth().revokeRefreshTokens(uid);

  await ref.update({ ...patch, updatedAt: FieldValue.serverTimestamp() });

  if (oldNo && (!newNo || enrollKey(newNo) !== enrollKey(oldNo))) {
    await releaseEnrollment(oldNo, uid).catch(() => {});
  }

  await audit(actor, "user.update", "user", uid, {
    email: cur.email,
    changed: [...Object.keys(patch), ...(wantsPassword ? ["password"] : [])],
    role: final.role,
    status: final.status,
  });
  return { ok: true };
}));
