#!/usr/bin/env node
"use strict";
/**
 * One-time bootstrap: create (or promote) the FIRST administrator.
 * Runs on YOUR machine with the Admin SDK; no credentials live in this repository.
 *
 *   # real project (download a service-account key from the Firebase console, keep it OUT of git)
 *   export GOOGLE_APPLICATION_CREDENTIALS=/secure/path/serviceAccount.json
 *   export FIREBASE_PROJECT_ID=your-project-id
 *   export ADMIN_PASSWORD='choose-a-strong-password'      # only needed when creating a new user
 *   node scripts/make-admin.js admin@yourcollege.edu "Full Name"
 *
 *   # local emulators
 *   export FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
 *   export FIREBASE_PROJECT_ID=demo-smart-attendance ADMIN_PASSWORD='Demo12345'
 *   node scripts/make-admin.js admin@example.com "Demo Admin"
 */
const admin = require("firebase-admin");

const [email, ...nameParts] = process.argv.slice(2);
const fullName = nameParts.join(" ").trim();
const projectId = process.env.FIREBASE_PROJECT_ID;

if (!email || !fullName || !projectId) {
  console.error('Usage: FIREBASE_PROJECT_ID=<id> node scripts/make-admin.js <email> "<Full Name>"');
  process.exit(1);
}

admin.initializeApp({ projectId });

(async () => {
  let user;
  try {
    user = await admin.auth().getUserByEmail(email);
    console.log(`Found existing user ${user.uid}; promoting to admin.`);
  } catch (err) {
    if (err.code !== "auth/user-not-found") throw err;
    const password = process.env.ADMIN_PASSWORD;
    if (!password || password.length < 8) {
      console.error("Set ADMIN_PASSWORD (8+ characters) in the environment to create a new user.");
      process.exit(1);
    }
    user = await admin.auth().createUser({ email, password, displayName: fullName });
    console.log(`Created user ${user.uid}.`);
  }

  await admin.auth().setCustomUserClaims(user.uid, { role: "admin", active: true });
  await admin.auth().updateUser(user.uid, { disabled: false });
  const ref = admin.firestore().doc(`users/${user.uid}`);
  const now = admin.firestore.FieldValue.serverTimestamp();
  const exists = (await ref.get()).exists;
  await ref.set({
    role: "admin", status: "active", fullName, email: email.toLowerCase(),
    phone: "", departmentId: null, classId: null, enrollmentNo: "", rollNo: "", employeeId: "",
    ...(exists ? {} : { createdAt: now, createdBy: "bootstrap" }),
    updatedAt: now,
  }, { merge: true });

  console.log(`✔ ${email} is now an active administrator. Sign in at /pages/login.html`);
})().catch((e) => { console.error(e); process.exit(1); });
