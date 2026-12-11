import { esc, showToast, friendlyError, statusBadge } from "../utils/ui.js";
import { tableHtml, actionBtn } from "../utils/table.js";
import { DEFAULT_TZ, formatDate, formatTime, percent } from "../utils/dates.js";
import { loadMySessions, loadSessionAttendance, loadSettings } from "./data.js";
import { downloadSessionCsv } from "./export.js";

export async function renderHistory(outlet) {
  const [sessions, settings] = await Promise.all([loadMySessions(200), loadSettings()]);
  const tz = settings?.timezone || DEFAULT_TZ;
  const state = { subject: "", status: "" };

  const subjects = [...new Map(sessions.map((s) => [s.subjectId, s.subjectName])).entries()];
  outlet.innerHTML = `
    <div id="root">
      <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
        <select class="form-select" style="max-width:240px" id="subject" aria-label="Filter by subject">
          <option value="">All subjects</option>${subjects.map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join("")}</select>
        <select class="form-select" style="max-width:160px" id="status" aria-label="Filter by status">
          <option value="">All statuses</option><option value="active">Active</option><option value="closed">Closed</option></select>
        <span class="text-muted small" id="count"></span>
      </div>
      <div class="card" id="tbl"></div>
    </div>`;
  const root = outlet.querySelector("#root");

  function draw() {
    const rows = sessions.filter((s) => (!state.subject || s.subjectId === state.subject) && (!state.status || s.status === state.status));
    root.querySelector("#count").textContent = `${rows.length} session${rows.length === 1 ? "" : "s"}`;
    root.querySelector("#tbl").innerHTML = tableHtml([
      { label: "Date", class: "text-nowrap", render: (s) => `${esc(formatDate(s.startsAt, tz))}<div class="small text-muted">${esc(formatTime(s.startsAt, tz))}</div>` },
      { label: "Class", render: (s) => esc(s.className) },
      { label: "Subject", render: (s) => esc(s.subjectName) },
      { label: "Status", render: (s) => statusBadge(s.status) },
      { label: "Present", class: "text-nowrap", render: (s) => `${esc(s.presentCount || 0)} / ${esc(s.totalEligible)} <span class="text-muted small">(${percent(s.presentCount || 0, s.totalEligible)}%)</span>` },
      { label: "Actions", class: "text-end text-nowrap", render: (s) =>
        `<a class="btn btn-sm btn-outline-primary" href="#/session/${esc(s.id)}" title="View" aria-label="View session"><i class="bi bi-eye"></i></a> ` +
        actionBtn("csv", s.id, "bi-download", "Download CSV") },
    ], rows, { emptyIcon: "bi-clock-history", emptyTitle: "No sessions found", emptyText: "Sessions you start will be listed here." });
  }

  root.addEventListener("change", (e) => {
    if (e.target.id === "subject") state.subject = e.target.value;
    if (e.target.id === "status") state.status = e.target.value;
    draw();
  });
  root.addEventListener("click", async (e) => {
    const btn = e.target.closest('[data-action="csv"]');
    if (!btn) return;
    const s = sessions.find((x) => x.id === btn.dataset.id);
    if (!s) return;
    btn.disabled = true;
    try {
      downloadSessionCsv(s, await loadSessionAttendance(s.id), tz);
    } catch (err) {
      showToast(friendlyError(err), "danger");
    } finally {
      btn.disabled = false;
    }
  });
  draw();
}
