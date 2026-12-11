// Firestore security-rules tests. Run against the emulator:
//   npm install            (installs the dev dependencies below)
//   npm run test:rules     (starts the emulator, runs these tests, shuts it down)
import test, { before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, serverTimestamp,
} from "firebase/firestore";

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-attendance",
    firestore: { rules: readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8") },
  });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users/admin1"), { role: "admin", status: "active", fullName: "Admin" });
    await setDoc(doc(db, "users/teacher1"), { role: "teacher", status: "active", fullName: "Teacher One" });
    await setDoc(doc(db, "users/teacher2"), { role: "teacher", status: "active", fullName: "Teacher Two" });
    await setDoc(doc(db, "users/stud1"), { role: "student", status: "active", fullName: "Stud One", classId: "c1" });
    await setDoc(doc(db, "users/stud2"), { role: "student", status: "active", fullName: "Stud Two", classId: "c2" });
    await setDoc(doc(db, "departments/d1"), { name: "Mech", code: "ME", active: true });
    await setDoc(doc(db, "sessions/s1"), { teacherId: "teacher1", classId: "c1", status: "active" });
    await setDoc(doc(db, "sessionSecrets/s1"), { secret: "x", eligible: {} });
    await setDoc(doc(db, "attendance/s1_stud1"), { sessionId: "s1", studentId: "stud1", teacherId: "teacher1", status: "present" });
    await setDoc(doc(db, "attendance/s1_stud2"), { sessionId: "s1", studentId: "stud2", teacherId: "teacher1", status: "present" });
    await setDoc(doc(db, "assignments/c1_sub1"), { classId: "c1", subjectId: "sub1", teacherId: "teacher1", active: true });
    await setDoc(doc(db, "assignments/c1_sub2"), { classId: "c1", subjectId: "sub2", teacherId: "teacher2", active: true });
    await setDoc(doc(db, "auditLogs/a1"), { actorId: "admin1", action: "x" });
  });
});

const as = (uid, role, active = true) => env.authenticatedContext(uid, { role, active }).firestore();
const admin = () => as("admin1", "admin");
const teacher = () => as("teacher1", "teacher");
const student = () => as("stud1", "student");
const stamp = (uid) => ({ updatedBy: uid, updatedAt: serverTimestamp() });

test("signed-out users can read nothing", async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, "departments/d1")));
  await assertFails(getDoc(doc(db, "users/stud1")));
  await assertFails(getDocs(collection(db, "settings")));
});

test("deactivated / pending accounts (active=false) are locked out", async () => {
  const db = as("stud1", "student", false);
  await assertFails(getDoc(doc(db, "departments/d1")));
  await assertFails(getDoc(doc(db, "attendance/s1_stud1")));
});

// ---------- role escalation ----------
test("nobody can write the users collection from the client (no self-promotion)", async () => {
  await assertFails(updateDoc(doc(student(), "users/stud1"), { role: "admin" }));
  await assertFails(setDoc(doc(student(), "users/stud1"), { role: "admin", status: "active" }));
  await assertFails(setDoc(doc(student(), "users/evil"), { role: "admin", status: "active" }));
  await assertFails(updateDoc(doc(teacher(), "users/teacher1"), { role: "admin" }));
  await assertFails(updateDoc(doc(admin(), "users/stud1"), { status: "inactive" })); // even admins go through functions
  await assertFails(deleteDoc(doc(admin(), "users/stud1")));
});

test("users can read their own profile but not others'", async () => {
  await assertSucceeds(getDoc(doc(student(), "users/stud1")));
  await assertFails(getDoc(doc(student(), "users/stud2")));
  await assertSucceeds(getDoc(doc(admin(), "users/stud2")));
});

test("listing users: admin yes; student no; teacher only when filtered to students", async () => {
  await assertSucceeds(getDocs(collection(admin(), "users")));
  await assertFails(getDocs(collection(student(), "users")));
  await assertFails(getDocs(collection(teacher(), "users")));
  await assertSucceeds(getDocs(query(collection(teacher(), "users"), where("role", "==", "student"))));
  await assertFails(getDocs(query(collection(teacher(), "users"), where("role", "==", "admin"))));
});

// ---------- master data ----------
test("admin can create/update master data only when stamped with their own uid + server time", async () => {
  const db = admin();
  await assertSucceeds(setDoc(doc(db, "departments/d2"), { name: "Civil", code: "CE", active: true, ...stamp("admin1") }));
  await assertSucceeds(updateDoc(doc(db, "departments/d1"), { active: false, ...stamp("admin1") }));
  await assertFails(setDoc(doc(db, "departments/d3"), { name: "No stamp", code: "NS", active: true }));
  await assertFails(setDoc(doc(db, "departments/d3"), { name: "Forged", code: "FG", active: true, ...stamp("teacher1") }));
  await assertFails(setDoc(doc(db, "departments/d3"), { name: "", code: "X", active: true, ...stamp("admin1") }));
  await assertFails(setDoc(doc(db, "departments/d3"), { name: "Bad", code: "X", active: "yes", ...stamp("admin1") }));
  await assertFails(deleteDoc(doc(db, "departments/d1")));
});

test("teachers and students cannot write master data but can read it", async () => {
  for (const db of [teacher(), student()]) {
    await assertSucceeds(getDoc(doc(db, "departments/d1")));
    await assertFails(setDoc(doc(db, "departments/dx"), { name: "X", code: "X", active: true, ...stamp("x") }));
    await assertFails(updateDoc(doc(db, "departments/d1"), { name: "Hacked" }));
  }
});

test("assignments: id must be classId_subjectId; teachers read only their own", async () => {
  const base = { classId: "c9", subjectId: "s9", teacherId: "teacher1", active: true, ...stamp("admin1") };
  await assertSucceeds(setDoc(doc(admin(), "assignments/c9_s9"), base));
  await assertFails(setDoc(doc(admin(), "assignments/random"), base));
  await assertSucceeds(getDocs(query(collection(teacher(), "assignments"), where("teacherId", "==", "teacher1"))));
  await assertFails(getDocs(query(collection(teacher(), "assignments"), where("teacherId", "==", "teacher2"))));
  await assertFails(getDocs(collection(teacher(), "assignments")));
  await assertFails(getDocs(collection(student(), "assignments")));
});

// ---------- settings ----------
test("settings: only admin writes 'college', values must be in range, everyone active can read", async () => {
  const good = { name: "C", latitude: 18.5, longitude: 73.8, radiusMeters: 200, maxAccuracyMeters: 100,
    defaultSessionMinutes: 10, qrWindowSeconds: 30 };
  await assertSucceeds(setDoc(doc(admin(), "settings/college"), { ...good, ...stamp("admin1") }));
  await assertFails(setDoc(doc(admin(), "settings/other"), { ...good, ...stamp("admin1") }));
  await assertFails(setDoc(doc(admin(), "settings/college"), { ...good, radiusMeters: 5, ...stamp("admin1") }));
  await assertFails(setDoc(doc(admin(), "settings/college"), { ...good, radiusMeters: 99999, ...stamp("admin1") }));
  await assertFails(setDoc(doc(admin(), "settings/college"), { ...good, latitude: 123, ...stamp("admin1") }));
  await assertFails(setDoc(doc(admin(), "settings/college"), { ...good, qrWindowSeconds: 1, ...stamp("admin1") }));
  await assertFails(setDoc(doc(teacher(), "settings/college"), { ...good, ...stamp("teacher1") }));
  await assertSucceeds(getDoc(doc(student(), "settings/college")));
});

// ---------- sessions & secrets ----------
test("sessions: owner teacher, admin, and students of that class can read; nobody can write", async () => {
  await assertSucceeds(getDoc(doc(teacher(), "sessions/s1")));
  await assertFails(getDoc(doc(as("teacher2", "teacher"), "sessions/s1")));
  await assertSucceeds(getDoc(doc(admin(), "sessions/s1")));
  await assertSucceeds(getDoc(doc(student(), "sessions/s1")));              // stud1 is in class c1
  await assertFails(getDoc(doc(as("stud2", "student"), "sessions/s1")));    // stud2 is in c2
  await assertFails(setDoc(doc(teacher(), "sessions/s2"), { teacherId: "teacher1", classId: "c1", status: "active" }));
  await assertFails(updateDoc(doc(teacher(), "sessions/s1"), { status: "closed" }));
  await assertFails(updateDoc(doc(admin(), "sessions/s1"), { status: "closed" }));
});

test("sessionSecrets are unreadable and unwritable for everyone, including admins", async () => {
  for (const db of [admin(), teacher(), student()]) {
    await assertFails(getDoc(doc(db, "sessionSecrets/s1")));
    await assertFails(setDoc(doc(db, "sessionSecrets/s1"), { secret: "mine" }));
  }
});

// ---------- attendance ----------
test("attendance: students read only their own records; teachers only theirs; admin all", async () => {
  await assertSucceeds(getDoc(doc(student(), "attendance/s1_stud1")));
  await assertFails(getDoc(doc(student(), "attendance/s1_stud2")));
  await assertSucceeds(getDocs(query(collection(student(), "attendance"), where("studentId", "==", "stud1"))));
  await assertFails(getDocs(collection(student(), "attendance")));
  await assertSucceeds(getDocs(query(collection(teacher(), "attendance"), where("teacherId", "==", "teacher1"))));
  await assertFails(getDocs(query(collection(as("teacher2", "teacher"), "attendance"), where("teacherId", "==", "teacher1"))));
  await assertSucceeds(getDocs(collection(admin(), "attendance")));
});

test("attendance can never be written from the browser (no self-marking, no edits, no deletes)", async () => {
  const rec = { sessionId: "s1", studentId: "stud1", teacherId: "teacher1", status: "present" };
  await assertFails(setDoc(doc(student(), "attendance/s9_stud1"), rec));
  await assertFails(updateDoc(doc(student(), "attendance/s1_stud1"), { status: "present" }));
  await assertFails(setDoc(doc(teacher(), "attendance/s9_stud1"), rec));
  await assertFails(updateDoc(doc(teacher(), "attendance/s1_stud1"), { status: "absent" }));
  await assertFails(setDoc(doc(admin(), "attendance/s9_stud1"), rec));
  await assertFails(deleteDoc(doc(admin(), "attendance/s1_stud1")));
});

// ---------- audit + default deny ----------
test("auditLogs: admin read-only; nobody writes", async () => {
  await assertSucceeds(getDocs(collection(admin(), "auditLogs")));
  await assertFails(getDocs(collection(teacher(), "auditLogs")));
  await assertFails(setDoc(doc(admin(), "auditLogs/forged"), { actorId: "admin1", action: "x" }));
  await assertFails(deleteDoc(doc(admin(), "auditLogs/a1")));
});

test("unlisted collections are denied by default (uniqueKeys, anything else)", async () => {
  await assertFails(getDoc(doc(admin(), "uniqueKeys/enrollment_x")));
  await assertFails(setDoc(doc(admin(), "uniqueKeys/enrollment_x"), { uid: "x" }));
  await assertFails(setDoc(doc(admin(), "anything/else"), { a: 1 }));
});
