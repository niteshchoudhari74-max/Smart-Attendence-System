// Shared Reports screen for Admin and Teacher.
import { esc, showToast, friendlyError, withButtonLoading, emptyState } from "../utils/ui.js";
import { tableHtml } from "../utils/table.js";
import {
  DEFAULT_TZ, dateStr, addDays, startOfWeek, startOfMonth, endOfMonth, formatDateTime,
} from "../utils/dates.js";
import { createSource } from "./data.js";
import { LOW, applyFilters, filterRecords, buildDaily, buildPeriod, buildBy, buildStudentWise } from "./engine.js";
import { exportPdf, exportExcel } from "./export.js";

const MAX_DAYS = 366;

export async function renderReports(outlet, ctx) {
  const { role, uid, profile } = ctx.session;
  const isAdmin = role === "admin";
  const src = createSource(role, uid);
  const [lookups, settings] = await Promise.all([src.loadLookups(), src.loadSettings()]);
  const tz = settings?.timezone || DEFAULT_TZ;
  const today = dateStr(new Date(), tz);

  const TYPES = [
    ["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"],
    ["student", "Student-wise"], ["subject", "Subject-wise"], ["class", "Class-wise"],
    ...(isAdmin ? [["teacher", "Teacher-wise"]] : []),
  ];
  const opts = (list) => list.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("");
  const nameOf = (list, id) => list.find((x) => x.id === id)?.name || "";

  outlet.innerHTML = `
    <div id="root">
      <form class="card card-body mb-3" id="form" novalidate>
        <div class="row g-2 align-items-end">
          <div class="col-6 col-md-3"><label class="form-label small" for="type">Report</label>
            <select class="form-select" id="type">${TYPES.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></div>
          <div class="col-6 col-md-3" data-types="daily weekly"><label class="form-label small" for="date" id="date-label">Date</label>
            <input type="date" class="form-control" id="date" value="${today}"></div>
          <div class="col-6 col-md-3" data-types="monthly"><label class="form-label small" for="month">Month</label>
            <input type="month" class="form-control" id="month" value="${today.slice(0, 7)}"></div>
          <div class="col-6 col-md-3" data-types="student subject class teacher"><label class="form-label small" for="from">From</label>
            <input type="date" class="form-control" id="from" value="${startOfMonth(today)}"></div>
          <div class="col-6 col-md-3" data-types="student subject class teacher"><label class="form-label small" for="to">To</label>
            <input type="date" class="form-control" id="to" value="${today}"></div>
          <div class="col-6 col-md-3"><label class="form-label small" for="classId">Class</label>
            <select class="form-select" id="classId"><option value="">All</option>${opts(lookups.classes)}</select></div>
          <div class="col-6 col-md-3"><label class="form-label small" for="subjectId">Subject</label>
            <select class="form-select" id="subjectId"><option value="">All</option>${opts(lookups.subjects)}</select></div>
          ${isAdmin ? `<div class="col-6 col-md-3" data-types="daily weekly monthly subject class"><label class="form-label small" for="teacherId">Teacher</label>
            <select class="form-select" id="teacherId"><option value="">All</option>${opts(lookups.teachers)}</select></div>` : ""}
          <div class="col-6 col-md-3" data-types="student"><label class="form-label small" for="studentQuery">Student</label>
            <input class="form-control" id="studentQuery" placeholder="Name or enrollment no."></div>
        </div>
        <div class="mt-3"><button class="btn btn-primary" type="submit"><i class="bi bi-bar-chart-line me-1"></i>Generate report</button>
          <span class="small text-muted ms-2">Only closed sessions are included.</span></div>
      </form>
      <div id="result"></div>
    </div>`;
  const root = outlet.querySelector("#root");
  const $ = (id) => root.querySelector(`#${id}`);
  let current = null;

  function syncControls() {
    const type = $("type").value;
    root.querySelectorAll("[data-types]").forEach((el) => { el.hidden = !el.dataset.types.split(" ").includes(type); });
    $("date-label").textContent = type === "weekly" ? "Any date in the week" : "Date";
  }

  function period(type) {
    if (type === "daily") { const d = $("date").value; return { from: d, to: d }; }
    if (type === "weekly") { const f = startOfWeek($("date").value); return { from: f, to: addDays(f, 6) }; }
    if (type === "monthly") { const f = `${$("month").value}-01`; return { from: f, to: endOfMonth(f) }; }
    return { from: $("from").value, to: $("to").value };
  }

  async function generate() {
    const type = $("type").value;
    const { from, to } = period(type);
    const valid = /^\d{4}-\d{2}-\d{2}$/;
    if (!valid.test(from) || !valid.test(to) || from.length !== 10) return showToast("Choose a valid date or period.", "warning");
    if (from > to) return showToast("“From” must not be after “To”.", "warning");
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > MAX_DAYS) return showToast("Choose a range of at most one year.", "warning");

    const classId = $("classId").value, subjectId = $("subjectId").value;
    const teacherId = isAdmin && $("teacherId") && !$("teacherId").closest("[hidden]") ? $("teacherId").value : "";
    let report;
    if (type === "student") {
      const { rows, truncated } = await src.loadAttendance(from, to, { classId, subjectId });
      const recs = filterRecords(rows, { from, to, classId, subjectId, studentQuery: $("studentQuery").value });
      report = buildStudentWise(recs, (id) => nameOf(lookups.classes, id) || "—", { from, to, truncated });
    } else {
      const sessions = applyFilters(await src.loadSessions(from, to), { from, to, classId, subjectId, teacherId });
      report = type === "daily" ? buildDaily(sessions, from, tz)
        : type === "weekly" || type === "monthly" ? buildPeriod(type, sessions, from, to)
        : buildBy(type, sessions, from, to);
    }
    const filters = [
      classId && `Class: ${nameOf(lookups.classes, classId)}`,
      subjectId && `Subject: ${nameOf(lookups.subjects, subjectId)}`,
      teacherId && `Teacher: ${nameOf(lookups.teachers, teacherId)}`,
    ].filter(Boolean);
    if (filters.length) report.subtitle += ` · ${filters.join(" · ")}`;
    current = report;
    draw(report);
  }

  const fmt = (c, v) => (c.type === "pct" ? `${v}%` : esc(v ?? ""));

  function draw(report) {
    const shown = report.tables.filter((t) => !t.excelOnly);
    const empty = shown.every((t) => !t.rows.length);
    const tablesHtml = empty
      ? emptyState("bi-bar-chart", "No data for this selection", "There are no closed sessions or records in this period with these filters.")
      : shown.filter((t) => t.rows.length).map((t) => `
        <h3 class="h6 mt-4 mb-2">${esc(t.title)}</h3>
        <div class="card">${tableHtml(t.columns.map((c) => ({
          label: c.label,
          class: c.type === "text" ? "" : "text-end text-nowrap",
          render: (r) => {
            const low = c.type === "pct" && !r._total && r[c.key] < LOW && r.total !== 0;
            const cell = `<span class="${low ? "text-danger fw-semibold" : ""}">${fmt(c, r[c.key])}</span>`;
            return r._total ? `<strong>${cell}</strong>` : cell;
          },
        })), t.rows)}</div>`).join("");

    $("result").innerHTML = `
      <div class="card"><div class="card-header d-flex flex-wrap gap-2 justify-content-between align-items-center">
        <div><div class="fw-semibold">${esc(report.title)}</div><div class="small text-muted">${esc(report.subtitle)}</div></div>
        <div class="d-flex gap-2">
          <button class="btn btn-sm btn-outline-danger" data-action="pdf" ${empty ? "disabled" : ""}><i class="bi bi-file-earmark-pdf me-1"></i>PDF</button>
          <button class="btn btn-sm btn-outline-success" data-action="xlsx" ${empty ? "disabled" : ""}><i class="bi bi-file-earmark-excel me-1"></i>Excel</button>
        </div></div>
        <div class="card-body">
          <div class="row row-cols-2 row-cols-md-4 g-3">${report.summary.map((s) => `
            <div class="col"><div class="border rounded p-2 text-center"><div class="fs-4 fw-bold">${esc(s.value)}</div><div class="small text-muted">${esc(s.label)}</div></div></div>`).join("")}</div>
          ${report.notes.map((n) => `<div class="alert alert-warning mt-3 mb-0 py-2 small">${esc(n)}</div>`).join("")}
          ${tablesHtml}
        </div></div>`;
  }

  const meta = () => ({
    college: settings?.name || "", generatedBy: profile?.fullName || "", generatedAt: formatDateTime(new Date(), tz),
  });

  $("type").addEventListener("change", syncControls);
  root.addEventListener("click", (e) => {
    const act = e.target.closest("[data-action]")?.dataset.action;
    if (!act || !current) return;
    try {
      if (act === "pdf") exportPdf(current, meta());
      if (act === "xlsx") exportExcel(current, meta());
    } catch (err) {
      showToast(friendlyError(err.message ? { name: "ValidationError", message: err.message } : err), "danger");
    }
  });
  $("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await withButtonLoading($("form").querySelector("[type=submit]"), generate);
    } catch (err) {
      showToast(friendlyError(err), "danger");
    }
  });

  syncControls();
}
