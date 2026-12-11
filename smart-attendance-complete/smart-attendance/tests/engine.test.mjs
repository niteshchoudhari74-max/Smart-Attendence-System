import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregate, applyFilters, filterRecords, buildDaily, buildPeriod, buildBy, buildStudentWise, LOW,
} from "../public/js/reports/engine.js";

const ts = (iso) => ({ toMillis: () => Date.parse(iso), toDate: () => new Date(iso) }); // minimal Firestore Timestamp stand-in
const S = (o) => ({ status: "closed", date: "2026-12-08", classId: "c1", className: "FY-A", subjectId: "s1", subjectName: "Gears",
  teacherId: "t1", teacherName: "Dr Rao", totalEligible: 10, presentCount: 8, startsAt: ts("2026-12-08T04:30:00Z"), ...o });

test("aggregate sums counts and percentage", () => {
  const a = aggregate([S({}), S({ presentCount: 5 })]);
  assert.deepEqual(a, { sessions: 2, present: 13, absent: 7, total: 20, pct: 65 });
  assert.deepEqual(aggregate([]), { sessions: 0, present: 0, absent: 0, total: 0, pct: 0 });
});

test("applyFilters keeps only closed sessions in range matching filters", () => {
  const all = [S({}), S({ status: "active" }), S({ date: "2026-12-20" }), S({ classId: "c2" }), S({ teacherId: "t2" })];
  assert.equal(applyFilters(all, { from: "2026-12-01", to: "2026-12-10" }).length, 3);
  assert.equal(applyFilters(all, { from: "2026-12-01", to: "2026-12-10", classId: "c1" }).length, 2);
  assert.equal(applyFilters(all, { from: "2026-12-01", to: "2026-12-10", teacherId: "t2" }).length, 1);
});

test("daily report: sorted by time, total row, summary", () => {
  const r = buildDaily([S({ startsAt: ts("2026-12-08T06:30:00Z"), subjectName: "CAD" }), S({})], "2026-12-08", "Asia/Kolkata");
  assert.equal(r.tables[0].rows[0].time, "10:00 am");
  assert.equal(r.tables[0].rows[0].subjectName, "Gears");
  const total = r.tables[0].rows.at(-1);
  assert.deepEqual([total.present, total.absent, total.total, total.pct, total._total], [16, 4, 20, 80, true]);
  assert.equal(r.summary[3].value, "80%");
});

test("daily report with no sessions has no rows and no total", () => {
  const r = buildDaily([], "2026-12-08", "Asia/Kolkata");
  assert.equal(r.tables[0].rows.length, 0);
  assert.equal(r.summary[0].value, 0);
});

test("weekly/monthly: by day in date order, by subject, by class", () => {
  const sess = [S({ date: "2026-12-09" }), S({ date: "2026-12-08", subjectId: "s2", subjectName: "CAD", presentCount: 10 }), S({ date: "2026-12-08" })];
  const r = buildPeriod("weekly", sess, "2026-12-07", "2026-12-13");
  const byDay = r.tables[0].rows;
  assert.equal(byDay.length, 3); // two days + total
  assert.match(byDay[0].name, /Tue/); // 8 Dec 2026 is a Tuesday
  assert.equal(byDay[0].sessions, 2);
  assert.equal(r.tables[1].rows.map((x) => x.name).join(), "CAD,Gears,Total");
  assert.equal(r.tables[2].rows[0].name, "FY-A");
  assert.equal(buildPeriod("monthly", sess, "2026-12-01", "2026-12-31").subtitle.startsWith("Month: 2026-12"), true);
});

test("by subject / class / teacher", () => {
  const sess = [S({}), S({ teacherId: "t2", teacherName: "Ms Iyer", presentCount: 10 })];
  const r = buildBy("teacher", sess, "2026-12-01", "2026-12-31");
  assert.deepEqual(r.tables[0].rows.map((x) => [x.name, x.pct]), [["Dr Rao", 80], ["Ms Iyer", 100], ["Total", 90]]);
  assert.equal(buildBy("subject", sess, "a", "b").tables[0].rows.length, 2);
  assert.equal(buildBy("class", sess, "a", "b").title, "Class-wise Attendance Report");
});

test("student-wise: lowest attendance first, below-threshold count, per-subject sheet", () => {
  const rec = (id, name, subj, status) => ({ studentId: id, studentName: name, enrollmentNo: `E${id}`, classId: "c1", subjectId: subj, subjectName: subj, status });
  const recs = [
    rec("a", "Asha", "Gears", "present"), rec("a", "Asha", "CAD", "present"), rec("a", "Asha", "CAD", "present"), rec("a", "Asha", "CAD", "present"),
    rec("b", "Bala", "Gears", "absent"), rec("b", "Bala", "CAD", "present"), rec("b", "Bala", "CAD", "absent"),
  ];
  const r = buildStudentWise(recs, () => "FY-A", { from: "2026-12-01", to: "2026-12-31", truncated: true });
  const rows = r.tables[0].rows;
  assert.deepEqual(rows.map((x) => [x.name, x.present, x.absent, x.pct]), [["Bala", 1, 2, 33.3], ["Asha", 4, 0, 100]]);
  assert.equal(r.summary[1].value, 1);
  assert.equal(r.summary[1].label, `Below ${LOW}%`);
  assert.equal(r.notes.length, 1);
  assert.equal(r.tables[1].excelOnly, true);
  assert.equal(r.tables[1].rows.find((x) => x.name === "Asha" && x.subject === "CAD").pct, 100);
});

test("filterRecords by date, class, subject and student text", () => {
  const recs = [
    { date: "2026-12-05", classId: "c1", subjectId: "s1", studentName: "Asha Rao", enrollmentNo: "E1" },
    { date: "2026-12-06", classId: "c2", subjectId: "s2", studentName: "Bala", enrollmentNo: "E22" },
  ];
  const base = { from: "2026-12-01", to: "2026-12-31" };
  assert.equal(filterRecords(recs, base).length, 2);
  assert.equal(filterRecords(recs, { ...base, classId: "c2" }).length, 1);
  assert.equal(filterRecords(recs, { ...base, studentQuery: "e22" }).length, 1);
  assert.equal(filterRecords(recs, { ...base, from: "2026-12-06" }).length, 1);
});
