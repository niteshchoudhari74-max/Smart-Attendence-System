// Student reads. Rules let a student read only their own attendance and their own class's
// sessions, so each query pins studentId / classId to prove it.
import { auth, db } from "../firebase/firebase-init.js";
import { collection, getDocs, getDoc, doc, query, where, orderBy, limit } from "../firebase/fs.js";

export const myUid = () => auth.currentUser.uid;

async function list(col, ...constraints) {
  const snap = await getDocs(query(collection(db, col), ...constraints));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function loadSettings() {
  const snap = await getDoc(doc(db, "settings", "college"));
  return snap.exists() ? snap.data() : null;
}

export async function loadClass(classId) {
  if (!classId) return null;
  const snap = await getDoc(doc(db, "classes", classId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

/** Everything for the stats (latest 2000 records ≈ several semesters). */
export const loadMyAttendance = (max = 2000) =>
  list("attendance", where("studentId", "==", myUid()), orderBy("date", "desc"), limit(max));

/** Records between two YYYY-MM-DD dates, inclusive. */
export const loadRange = (from, to) =>
  list("attendance", where("studentId", "==", myUid()), where("date", ">=", from), where("date", "<=", to), orderBy("date", "desc"));

export const loadLiveSessions = (classId) =>
  classId
    ? list("sessions", where("classId", "==", classId), where("status", "==", "active"), orderBy("startsAt", "desc"))
    : Promise.resolve([]);
