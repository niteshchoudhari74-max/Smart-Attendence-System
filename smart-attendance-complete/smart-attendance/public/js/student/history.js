import { esc, showToast, friendlyError, statusBadge } from "../utils/ui.js";
import { tableHtml } from "../utils/table.js";
import { DEFAULT_TZ, dateStr, endOfMonth, formatTime, percent } from "../utils/dates.js";
import { loadRange, loadSettings } from "./data.js";

export async function renderHistory(outlet) {
  const settings = await loadSettings();
  const tz = settings?.timezone || DEFAULT_TZ;
  const thisMonth = dateStr(new Date(), tz).slice(0, 7);
  let rows = [];

  outlet.innerHTML = `
    <div id="root">
      <div class="d-flex flex-wrap gap-2 align-items-end mb-3">
        <div><label class="form-label small mb-1" for="month">Month</label>
          <input type="month" class="form-control" id="month" value="${thisMonth}" max="${thisMonth}"></div>
        <div><label class="form-label small mb-1" for="subject">Subject</label>
          <select class="form-select" id="subject"><option value="">All</option></select></div>
        <div><label class="form-label small mb-1" for="status">Status</label>
          <select class="form-select" id="status"><option value="">All</option><option value="present">Present</option><option value="absent">Absent</option></select></div>
        <div class="ms-auto small text-muted" id="summary"></div>
      </div>
      <div class="card" id="tbl"></div>
    </div>`;
  const root = outlet.querySelector("#root");
  const $ = (id) => root.querySelector(`#${id}`);

  function draw() {
    const sub = $("subject").value, sts = $("status").value;
    const list = rows.filter((r) => (!sub || r.subjectId === sub) && (!sts || r.status === sts));
    const p = list.filter((r) => r.status === "present").length;
    $("summary").textContent = list.length ? `${p} of ${list.length} present (${percent(p, list.length)}%)` : "";
    $("tbl").innerHTML = tableHtml([
      { label: "Date", class: "text-nowrap", render: (r) => esc(r.date) },
      { label: "Subject", render: (r) => esc(r.subjectName) },
      { label: "Status", render: (r) => statusBadge(r.status) },
      { label: "Marked at", class: "text-nowrap", render: (r) => esc(r.markedAt ? formatTime(r.markedAt, tz) : "—") },
      { label: "Distance", class: "text-nowrap", render: (r) => r.location ? `${esc(r.location.distanceMeters)} m` : "—" },
    ], list, { emptyIcon: "bi-calendar-x", emptyTitle: "No records", emptyText: "Nothing recorded for this selection." });
  }

  async function load() {
    const month = $("month").value || thisMonth;
    $("tbl").innerHTML = `<div class="p-4 text-center text-muted"><span class="spinner-border spinner-border-sm me-2"></span>Loading…</div>`;
    try {
      rows = await loadRange(`${month}-01`, endOfMonth(`${month}-01`));
      const names = [...new Map(rows.map((r) => [r.subjectId, r.subjectName])).entries()];
      const keep = $("subject").value;
      $("subject").innerHTML = `<option value="">All</option>` + names.map(([id, n]) =>
        `<option value="${esc(id)}"${id === keep ? " selected" : ""}>${esc(n)}</option>`).join("");
      draw();
    } catch (err) {
      $("tbl").innerHTML = "";
      showToast(friendlyError(err), "danger");
    }
  }

  $("month").addEventListener("change", load);
  $("subject").addEventListener("change", draw);
  $("status").addEventListener("change", draw);
  await load();
}
