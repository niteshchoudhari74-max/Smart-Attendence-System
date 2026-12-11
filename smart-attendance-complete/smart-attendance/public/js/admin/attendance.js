// Admin: browse ALL attendance records with filters. Read-only — records can only be created
// by the markAttendance / closeSession Cloud Functions, never edited from the browser.
import { where, orderBy, limit } from "../firebase/fs.js";
import { esc, showToast, friendlyError, statusBadge } from "../utils/ui.js";
import { tableHtml } from "../utils/table.js";
import { DEFAULT_TZ, dateStr, addDays, formatTime, percent } from "../utils/dates.js";
import { fetchList, loadClasses, loadSubjects, loadSettings } from "./data.js";

const MAX_ROWS = 1000;
const PAGE = 50;

export async function renderAttendance(outlet) {
  const [classes, subjects, settings] = await Promise.all([loadClasses(), loadSubjects(), loadSettings()]);
  const tz = settings?.timezone || DEFAULT_TZ;
  const today = dateStr(new Date(), tz);
  const className = (id) => classes.find((c) => c.id === id)?.name || "—";
  let rows = [];
  let shown = PAGE;

  const opts = (list, label) => list.map((x) => `<option value="${esc(x.id)}">${esc(label(x))}</option>`).join("");
  outlet.innerHTML = `
    <form class="card card-body mb-3" id="filters">
      <div class="row g-2 align-items-end">
        <div class="col-6 col-md-2"><label class="form-label small" for="from">From</label>
          <input type="date" class="form-control" id="from" value="${addDays(today, -6)}" max="${today}"></div>
        <div class="col-6 col-md-2"><label class="form-label small" for="to">To</label>
          <input type="date" class="form-control" id="to" value="${today}" max="${today}"></div>
        <div class="col-6 col-md-2"><label class="form-label small" for="cls">Class</label>
          <select class="form-select" id="cls"><option value="">All</option>${opts(classes, (c) => c.name)}</select></div>
        <div class="col-6 col-md-2"><label class="form-label small" for="sub">Subject</label>
          <select class="form-select" id="sub"><option value="">All</option>${opts(subjects, (s) => s.name)}</select></div>
        <div class="col-6 col-md-2"><label class="form-label small" for="sts">Status</label>
          <select class="form-select" id="sts"><option value="">All</option><option value="present">Present</option><option value="absent">Absent</option></select></div>
        <div class="col-6 col-md-2"><label class="form-label small" for="stu">Student</label>
          <input type="search" class="form-control" id="stu" placeholder="Name / enrollment"></div>
      </div>
      <div class="mt-3"><button class="btn btn-primary" type="submit"><i class="bi bi-search me-1"></i>Load records</button></div>
    </form>
    <div id="summary" class="row row-cols-2 row-cols-md-4 g-3 mb-3"></div>
    <div class="card" id="tbl"></div>
    <div class="text-center mt-3" id="more"></div>`;

  const $ = (id) => outlet.querySelector(`#${id}`);

  function visible() {
    const sub = $("sub").value, sts = $("sts").value, needle = $("stu").value.trim().toLowerCase();
    return rows.filter((r) =>
      (!sub || r.subjectId === sub) && (!sts || r.status === sts) &&
      (!needle || `${r.studentName} ${r.enrollmentNo}`.toLowerCase().includes(needle)));
  }

  function draw() {
    const list = visible();
    const present = list.filter((r) => r.status === "present").length;
    const absent = list.length - present;
    $("summary").innerHTML = [
      ["Records", list.length], ["Present", present], ["Absent", absent], ["Attendance", `${percent(present, list.length)}%`],
    ].map(([l, v]) => `<div class="col"><div class="card card-body py-2"><div class="stat-label">${l}</div><div class="fs-4 fw-bold">${esc(v)}</div></div></div>`).join("");

    $("tbl").innerHTML = tableHtml([
      { label: "Date", class: "text-nowrap", render: (r) => esc(r.date) },
      { label: "Student", render: (r) => `<div class="fw-semibold">${esc(r.studentName)}</div><div class="small text-muted">${esc(r.enrollmentNo)}</div>` },
      { label: "Class", render: (r) => esc(className(r.classId)) },
      { label: "Subject", render: (r) => esc(r.subjectName) },
      { label: "Status", render: (r) => statusBadge(r.status) },
      { label: "Time", class: "text-nowrap", render: (r) => esc(r.markedAt ? formatTime(r.markedAt, tz) : "—") },
      { label: "Location check", render: (r) => r.location
        ? `${esc(r.location.distanceMeters)} m <span class="text-muted small">(±${esc(r.location.accuracy)} m)</span>` : "—" },
    ], list.slice(0, shown), { emptyIcon: "bi-calendar-x", emptyTitle: "No records", emptyText: "Try a wider date range or other filters." });

    $("more").innerHTML = list.length > shown
      ? `<button class="btn btn-outline-primary" id="more-btn">Show more (${list.length - shown} left)</button>` : "";
    if (rows.length >= MAX_ROWS) {
      $("more").insertAdjacentHTML("beforeend",
        `<div class="small text-muted mt-2">Showing the latest ${MAX_ROWS} records for this range — narrow the dates for more.</div>`);
    }
  }

  async function load() {
    const from = $("from").value, to = $("to").value;
    if (!from || !to || from > to) return showToast("Choose a valid date range.", "warning");
    const cls = $("cls").value, sub = $("sub").value;
    // Class (or, failing that, subject) is filtered server-side to use the composite indexes;
    // the remaining filters are applied in the browser.
    const cons = [where("date", ">=", from), where("date", "<=", to)];
    if (cls) cons.push(where("classId", "==", cls));
    else if (sub) cons.push(where("subjectId", "==", sub));
    cons.push(orderBy("date", "desc"), limit(MAX_ROWS));
    const btn = $("filters").querySelector("[type=submit]");
    btn.disabled = true;
    $("tbl").innerHTML = `<div class="p-4 text-center text-muted"><span class="spinner-border spinner-border-sm me-2"></span>Loading…</div>`;
    try {
      rows = await fetchList("attendance", ...cons);
      shown = PAGE;
      draw();
    } catch (err) {
      $("tbl").innerHTML = "";
      showToast(friendlyError(err), "danger");
    } finally {
      btn.disabled = false;
    }
  }

  $("filters").addEventListener("submit", (e) => { e.preventDefault(); load(); });
  ["sts", "sub"].forEach((id) => $(id).addEventListener("change", () => { shown = PAGE; if (rows.length) draw(); }));
  $("stu").addEventListener("input", () => { shown = PAGE; if (rows.length) draw(); });
  $("more").addEventListener("click", (e) => {
    if (e.target.closest("#more-btn")) { shown += PAGE; draw(); }
  });
  await load();
}
