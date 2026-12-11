// Report data source. Admins read everything; teachers' queries are pinned to teacherId == me
// (the security rules reject anything broader). Aggregation happens in engine.js.
import { db } from "../firebase/firebase-init.js";
import { collection, getDocs, getDoc, doc, query, where, orderBy, limit, Timestamp } from "../firebase/fs.js";

export const ATTENDANCE_LIMIT = 5000;
const SESSION_LIMIT = 3000;

export function createSource(role, uid) {
  const isAdmin = role === "admin";

  async function list(col, ...constraints) {
    const snap = await getDocs(query(collection(db, col), ...constraints));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  return {
    async loadSettings() {
      const s = await getDoc(doc(db, "settings", "college"));
      return s.exists() ? s.data() : null;
    },

    /** Options for the filter dropdowns: { classes, subjects, teachers } each [{id,name}]. */
    async loadLookups() {
      if (isAdmin) {
        const [classes, subjects, teachers] = await Promise.all([
          list("classes", orderBy("name")),
          list("subjects", orderBy("name")),
          list("users", where("role", "==", "teacher"), orderBy("fullName")),
        ]);
        return {
          classes: classes.map((c) => ({ id: c.id, name: c.name })),
          subjects: subjects.map((s) => ({ id: s.id, name: s.name })),
          teachers: teachers.map((t) => ({ id: t.id, name: t.fullName })),
        };
      }
      const assignments = await list("assignments", where("teacherId", "==", uid));
      const uniq = (idKey, nameKey) => [...new Map(assignments.map((a) => [a[idKey], a[nameKey]])).entries()]
        .map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
      return { classes: uniq("classId", "className"), subjects: uniq("subjectId", "subjectName"), teachers: [] };
    },

    /**
     * Sessions starting around [from, to] (YYYY-MM-DD). The timestamp window is padded so that
     * timezone differences cannot cut a day off; engine.applyFilters() trims by the exact `date`.
     */
    async loadSessions(from, to) {
      const lo = Timestamp.fromMillis(Date.parse(`${from}T00:00:00Z`) - 36 * 3600e3);
      const hi = Timestamp.fromMillis(Date.parse(`${to}T00:00:00Z`) + 60 * 3600e3);
      const cons = [where("startsAt", ">=", lo), where("startsAt", "<=", hi)];
      if (!isAdmin) cons.unshift(where("teacherId", "==", uid));
      cons.push(orderBy("startsAt", "desc"), limit(SESSION_LIMIT));
      return list("sessions", ...cons);
    },

    /** Attendance records in the date range. One server-side equality filter at most (index-backed). */
    async loadAttendance(from, to, { classId, subjectId } = {}) {
      const cons = [where("date", ">=", from), where("date", "<=", to)];
      if (!isAdmin) cons.push(where("teacherId", "==", uid));
      else if (classId) cons.push(where("classId", "==", classId));
      else if (subjectId) cons.push(where("subjectId", "==", subjectId));
      cons.push(orderBy("date", "desc"), limit(ATTENDANCE_LIMIT));
      const rows = await list("attendance", ...cons);
      return { rows, truncated: rows.length >= ATTENDANCE_LIMIT };
    },
  };
}
