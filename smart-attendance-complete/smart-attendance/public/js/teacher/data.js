// Firestore reads for the teacher area. Every query repeats `teacherId == me` because the
// security rules only allow teachers to read their own documents (and a query must prove it).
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

export const loadMyAssignments = () =>
  list("assignments", where("teacherId", "==", myUid()), where("active", "==", true));

export const loadMySessions = (max = 100) =>
  list("sessions", where("teacherId", "==", myUid()), orderBy("startsAt", "desc"), limit(max));

export const loadSessionAttendance = (sessionId) =>
  list("attendance", where("sessionId", "==", sessionId), where("teacherId", "==", myUid()));

/** Query object for live onSnapshot listeners. */
export const sessionAttendanceQuery = (sessionId) =>
  query(collection(db, "attendance"), where("sessionId", "==", sessionId), where("teacherId", "==", myUid()));

/** Active students of a class (teachers may list users only when the query pins role == student). */
export const loadClassStudents = (classId) =>
  list("users", where("role", "==", "student"), where("classId", "==", classId), where("status", "==", "active"));
