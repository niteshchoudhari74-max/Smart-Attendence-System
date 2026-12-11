// Report aggregation — pure functions (no Firebase, no DOM) so they can be unit-tested.
//
// Every builder returns a report object that the screen, the PDF exporter and the Excel
// exporter all consume:
//   { id, title, subtitle, stem, summary:[{label,value}], notes:[string],
//     tables:[{ title, excelOnly?, columns:[{key,label,type:'text'|'int'|'pct'}], rows:[{...,_total?}] }] }

import { percent, formatTime } from "../utils/dates.js";

export const LOW = 75; // % below which a student / subject is flagged

const n = (v) => (Number.isFinite(v) ? v : 0);

// ---------- session-based numbers ----------
/** A closed session's present / absent / eligible counts. */
export function counts(s) {
  const total = n(s.totalEligible);
  const present = n(s.presentCount);
  return { present, absent: Math.max(0, total - present), total };
}

export function aggregate(items) {
  let present = 0, absent = 0, total = 0;
  for (const s of items) {
    const c = counts(s);
    present += c.present; absent += c.absent; total += c.total;
  }
  return { sessions: items.length, present, absent, total, pct: percent(present, total) };
}

/** Only CLOSED sessions count (open ones have no absent records yet). */
export function applyFilters(sessions, { from, to, classId, subjectId, teacherId }) {
  return sessions.filter((s) =>
    s.status === "closed" && s.date >= from && s.date <= to &&
    (!classId || s.classId === classId) &&
    (!subjectId || s.subjectId === subjectId) &&
    (!teacherId || s.teacherId === teacherId));
}

export function filterRecords(records, { from, to, classId, subjectId, studentQuery }) {
  const q = (studentQuery || "").trim().toLowerCase();
  return records.filter((r) =>
    r.date >= from && r.date <= to &&
    (!classId || r.classId === classId) &&
    (!subjectId || r.subjectId === subjectId) &&
    (!q || `${r.studentName} ${r.enrollmentNo}`.toLowerCase().includes(q)));
}

// ---------- table helpers ----------
const nameCols = (first) => [
  { key: "name", label: first, type: "text" },
  { key: "sessions", label: "Sessions", type: "int" },
  { key: "present", label: "Present", type: "int" },
  { key: "absent", label: "Absent", type: "int" },
  { key: "pct", label: "Attendance %", type: "pct" },
];

function group(items, keyFn, labelFn) {
  const m = new Map();
  for (const s of items) {
    const k = keyFn(s);
    if (!m.has(k)) m.set(k, { label: labelFn(s), items: [] });
    m.get(k).items.push(s);
  }
  return [...m.values()].map((g) => ({ name: g.label, ...aggregate(g.items) }));
}

function summaryTable(title, firstLabel, rows, items) {
  return {
    title,
    columns: nameCols(firstLabel),
    rows: rows.length ? [...rows, { name: "Total", ...aggregate(items), _total: true }] : [],
  };
}

const summaryOf = (items) => {
  const a = aggregate(items);
  return [
    { label: "Sessions", value: a.sessions },
    { label: "Present", value: a.present },
    { label: "Absent", value: a.absent },
    { label: "Attendance %", value: `${a.pct}%` },
  ];
};

const byName = (a, b) => String(a.name).localeCompare(String(b.name));
const dayLabel = (ymd) => new Intl.DateTimeFormat("en-IN", {
  weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
}).format(new Date(`${ymd}T00:00:00Z`));

// ---------- builders ----------
export function buildDaily(sessions, date, tz) {
  const items = [...sessions].sort((a, b) => a.startsAt.toMillis() - b.startsAt.toMillis());
  const rows = items.map((s) => {
    const c = counts(s);
    return { time: formatTime(s.startsAt, tz), className: s.className, subjectName: s.subjectName,
      teacherName: s.teacherName, present: c.present, absent: c.absent, total: c.total, pct: percent(c.present, c.total) };
  });
  if (rows.length) {
    const a = aggregate(items);
    rows.push({ time: "Total", className: "", subjectName: "", teacherName: "", present: a.present,
      absent: a.absent, total: a.total, pct: a.pct, _total: true });
  }
  return {
    id: "daily", title: "Daily Attendance Report", subtitle: `Date: ${date}`, stem: `daily_${date}`,
    summary: summaryOf(items), notes: [],
    tables: [{
      title: "Sessions",
      columns: [
        { key: "time", label: "Time", type: "text" }, { key: "className", label: "Class", type: "text" },
        { key: "subjectName", label: "Subject", type: "text" }, { key: "teacherName", label: "Teacher", type: "text" },
        { key: "present", label: "Present", type: "int" }, { key: "absent", label: "Absent", type: "int" },
        { key: "total", label: "Eligible", type: "int" }, { key: "pct", label: "Attendance %", type: "pct" },
      ],
      rows,
    }],
  };
}

/** kind: "weekly" | "monthly" */
export function buildPeriod(kind, sessions, from, to) {
  const sorted = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  const byDay = group(sorted, (s) => s.date, (s) => dayLabel(s.date));
  const bySubject = group(sessions, (s) => s.subjectId, (s) => s.subjectName).sort(byName);
  const byClass = group(sessions, (s) => s.classId, (s) => s.className).sort(byName);
  const isWeek = kind === "weekly";
  return {
    id: kind,
    title: isWeek ? "Weekly Attendance Report" : "Monthly Attendance Report",
    subtitle: isWeek ? `Week: ${from} to ${to}` : `Month: ${from.slice(0, 7)} (${from} to ${to})`,
    stem: `${kind}_${from}_${to}`,
    summary: summaryOf(sessions), notes: [],
    tables: [
      summaryTable("By day", "Day", byDay, sorted),
      summaryTable("By subject", "Subject", bySubject, sessions),
      summaryTable("By class", "Class", byClass, sessions),
    ],
  };
}

const DIMENSIONS = {
  subject: { title: "Subject-wise Attendance Report", label: "Subject", key: (s) => s.subjectId, name: (s) => s.subjectName },
  class: { title: "Class-wise Attendance Report", label: "Class", key: (s) => s.classId, name: (s) => s.className },
  teacher: { title: "Teacher-wise Attendance Report", label: "Teacher", key: (s) => s.teacherId, name: (s) => s.teacherName },
};

/** dim: "subject" | "class" | "teacher" */
export function buildBy(dim, sessions, from, to) {
  const d = DIMENSIONS[dim];
  const rows = group(sessions, d.key, d.name).sort(byName);
  return {
    id: dim, title: d.title, subtitle: `Period: ${from} to ${to}`, stem: `${dim}-wise_${from}_${to}`,
    summary: summaryOf(sessions), notes: [],
    tables: [summaryTable(`By ${d.label.toLowerCase()}`, d.label, rows, sessions)],
  };
}

/** records = attendance documents (present/absent). classNameOf(classId) → string. */
export function buildStudentWise(records, classNameOf, { from, to, truncated = false } = {}) {
  const students = new Map();
  const perSubject = new Map();
  for (const r of records) {
    const s = students.get(r.studentId) ||
      { name: r.studentName, enrollmentNo: r.enrollmentNo, className: classNameOf(r.classId), present: 0, absent: 0 };
    if (r.status === "present") s.present++; else s.absent++;
    students.set(r.studentId, s);

    const k = `${r.studentId}|${r.subjectId}`;
    const p = perSubject.get(k) || { name: r.studentName, enrollmentNo: r.enrollmentNo, subject: r.subjectName, present: 0, total: 0 };
    p.total++; if (r.status === "present") p.present++;
    perSubject.set(k, p);
  }

  const rows = [...students.values()].map((s) => {
    const total = s.present + s.absent;
    return { ...s, total, pct: percent(s.present, total) };
  }).sort((a, b) => a.pct - b.pct || String(a.name).localeCompare(String(b.name)));

  const present = rows.reduce((t, r) => t + r.present, 0);
  const total = rows.reduce((t, r) => t + r.total, 0);
  const subjectRows = [...perSubject.values()]
    .map((p) => ({ ...p, pct: percent(p.present, p.total) }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)) || a.subject.localeCompare(b.subject));

  return {
    id: "student", title: "Student-wise Attendance Report", subtitle: `Period: ${from} to ${to}`, stem: `student-wise_${from}_${to}`,
    summary: [
      { label: "Students", value: rows.length },
      { label: `Below ${LOW}%`, value: rows.filter((r) => r.pct < LOW).length },
      { label: "Overall attendance %", value: `${percent(present, total)}%` },
    ],
    notes: truncated ? ["Only the latest 5000 records were loaded. Narrow the date range or filter by class for a complete report."] : [],
    tables: [
      {
        title: "Students (lowest attendance first)",
        columns: [
          { key: "name", label: "Student", type: "text" }, { key: "enrollmentNo", label: "Enrollment", type: "text" },
          { key: "className", label: "Class", type: "text" }, { key: "present", label: "Present", type: "int" },
          { key: "absent", label: "Absent", type: "int" }, { key: "total", label: "Total", type: "int" },
          { key: "pct", label: "Attendance %", type: "pct" },
        ],
        rows,
      },
      {
        title: "Student by subject", excelOnly: true,
        columns: [
          { key: "name", label: "Student", type: "text" }, { key: "enrollmentNo", label: "Enrollment", type: "text" },
          { key: "subject", label: "Subject", type: "text" }, { key: "present", label: "Present", type: "int" },
          { key: "total", label: "Total", type: "int" }, { key: "pct", label: "Attendance %", type: "pct" },
        ],
        rows: subjectRows,
      },
    ],
  };
}
