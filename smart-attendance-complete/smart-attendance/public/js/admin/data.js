// Firestore access helpers for the admin area.
import { auth, db } from "../firebase/firebase-init.js";
import {
  collection, getDocs, getDoc, query, where, orderBy, doc, serverTimestamp,
  writeBatch, getCountFromServer,
} from "../firebase/fs.js";

/**
 * Fields the Firestore rules REQUIRE on every admin master-data write:
 * updatedBy must be the caller's uid and updatedAt must be the server time.
 */
export const stamp = () => ({ updatedBy: auth.currentUser.uid, updatedAt: serverTimestamp() });

export async function fetchList(col, ...constraints) {
  const snap = await getDocs(query(collection(db, col), ...constraints));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export const loadDepartments = () => fetchList("departments", orderBy("name"));
export const loadClasses = () => fetchList("classes", orderBy("name"));
export const loadSubjects = () => fetchList("subjects", orderBy("name"));
export const loadUsers = (role) => fetchList("users", where("role", "==", role), orderBy("fullName"));
export const loadAssignments = () => fetchList("assignments");

export async function count(col, ...constraints) {
  const snap = await getCountFromServer(query(collection(db, col), ...constraints));
  return snap.data().count;
}

export async function loadSettings() {
  const snap = await getDoc(doc(db, "settings", "college"));
  return snap.exists() ? snap.data() : null;
}

/**
 * Keep denormalised names in step after a rename, e.g. a class renamed → update
 * `className` on its assignments. Chunked to stay under the 500-writes batch limit.
 */
export async function cascade(col, field, value, patch) {
  const snap = await getDocs(query(collection(db, col), where(field, "==", value)));
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = writeBatch(db);
    snap.docs.slice(i, i + 400).forEach((d) => batch.update(d.ref, { ...patch, ...stamp() }));
    await batch.commit();
  }
}

export const selectOptions = (rows, label = (r) => r.name) =>
  rows.map((r) => ({ value: r.id, label: label(r) }));
