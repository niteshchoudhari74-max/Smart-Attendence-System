#!/usr/bin/env node
"use strict";
/**
 * Creates DEMO data so you can try every role quickly. Safe to re-run (idempotent).
 * For development / emulator / a throw-away project only — NEVER run against a real college deployment.
 *
 * Required environment variables (nothing secret is stored in this repository):
 *   FIREBASE_PROJECT_ID   your project id (or demo-smart-attendance for the emulator)
 *   DEMO_PASSWORD         password given to ALL demo accounts (8+ chars, a letter and a number)
 *   CAMPUS_LAT, CAMPUS_LNG  coordinates of the point students must be near (use your own location to test)
 * Optional: CAMPUS_RADIUS (metres, default 200)
 *
 * Emulator:  FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/seed-demo.js
 * Real project: gcloud auth application-default login   (then run the same command without the emulator hosts)
 */
const admin = require("firebase-admin");

const projectId = process.env.FIREBASE_PROJECT_ID;
const password = process.env.DEMO_PASSWORD;
const lat = Number(process.env.CAMPUS_LAT);
const lng = Number(process.env.CAMPUS_LNG);
const radius = Number(process.env.CAMPUS_RADIUS || 200);

const problems = [];
if (!projectId) problems.push("FIREBASE_PROJECT_ID is not set");
if (!password || password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
  problems.push("DEMO_PASSWORD must be 8+ characters with a letter and a number");
}
if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
  problems.push("CAMPUS_LAT / CAMPUS_LNG must be valid coordinates");
}
if (problems.length) { console.error(problems.map((p) => `✖ ${p}`).join("\n")); process.exit(1); }

admin.initializeApp({ projectId });
const db = admin.firestore();
const auth = admin.auth();
const now = admin.firestore.FieldValue.serverTimestamp();
const seedStamp = { updatedBy: "seed", updatedAt: now };

async function upsertUser({ email, fullName, role, status = "active", ...extra }) {
  let user;
  try {
    user = await auth.getUserByEmail(email);
  } catch (err) {
    if (err.code !== "auth/user-not-found") throw err;
    user = await auth.createUser({ email, password, displayName: fullName });
  }
  await auth.setCustomUserClaims(user.uid, { role, active: status === "active" });
  await db.doc(`users/${user.uid}`).set({
    role, status, fullName, email, phone: "", departmentId: extra.departmentId || null, classId: extra.classId || null,
    enrollmentNo: extra.enrollmentNo || "", rollNo: extra.rollNo || "", employeeId: extra.employeeId || "",
    createdAt: now, createdBy: "seed", updatedAt: now,
  }, { merge: true });
  if (extra.enrollmentNo) {
    await db.doc(`uniqueKeys/enrollment_${encodeURIComponent(extra.enrollmentNo.toLowerCase())}`)
      .set({ uid: user.uid, createdAt: now }, { merge: true });
  }
  return user.uid;
}

(async () => {
  const dept = "demo-mech", cls = "demo-fy-a", subA = "demo-me101", subB = "demo-me102";
  await db.doc(`departments/${dept}`).set({ name: "Mechanical Engineering", code: "ME", active: true, ...seedStamp });
  await db.doc(`classes/${cls}`).set({
    name: "FY B.Tech Mechanical - A", departmentId: dept, departmentName: "Mechanical Engineering",
    year: 1, section: "A", active: true, ...seedStamp,
  });
  await db.doc(`subjects/${subA}`).set({ name: "Engineering Mechanics", code: "ME101", departmentId: dept, departmentName: "Mechanical Engineering", active: true, ...seedStamp });
  await db.doc(`subjects/${subB}`).set({ name: "Engineering Graphics and CAD", code: "ME102", departmentId: dept, departmentName: "Mechanical Engineering", active: true, ...seedStamp });

  const teacherId = await upsertUser({ email: "demo.teacher@example.com", fullName: "Demo Teacher", role: "teacher", departmentId: dept, employeeId: "T-001" });
  for (const [i, name] of ["Asha Demo", "Bala Demo", "Chitra Demo"].entries()) {
    await upsertUser({ email: `demo.student${i + 1}@example.com`, fullName: name, role: "student",
      classId: cls, departmentId: dept, enrollmentNo: `DEMO00${i + 1}`, rollNo: String(i + 1) });
  }
  // A self-registered student waiting for approval, to demonstrate the approval flow.
  await upsertUser({ email: "demo.pending@example.com", fullName: "Pending Demo", role: "student", status: "pending", enrollmentNo: "DEMO099" });

  for (const [sub, subName] of [[subA, "Engineering Mechanics"], [subB, "Engineering Graphics and CAD"]]) {
    await db.doc(`assignments/${cls}_${sub}`).set({
      classId: cls, className: "FY B.Tech Mechanical - A", subjectId: sub, subjectName: subName,
      teacherId, teacherName: "Demo Teacher", active: true, ...seedStamp,
    });
  }
  await db.doc("settings/college").set({
    name: "Demo College", latitude: lat, longitude: lng, radiusMeters: radius, maxAccuracyMeters: 100,
    defaultSessionMinutes: 10, qrWindowSeconds: 30, timezone: "Asia/Kolkata", ...seedStamp,
  });

  console.log("✔ Demo data ready. Sign in with these accounts (password = the DEMO_PASSWORD you set):");
  console.log("   teacher  demo.teacher@example.com");
  console.log("   students demo.student1@example.com … demo.student3@example.com");
  console.log("   pending  demo.pending@example.com  (approve it from Admin → Students)");
  console.log("   admin    create with scripts/make-admin.js");
})().catch((e) => { console.error(e); process.exit(1); });
