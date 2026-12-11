// Monthly attendance calendar with prev/next navigation and a per-day detail list.
// Used on the dashboard and on its own page.
import { esc, statusBadge, showToast, friendlyError } from "../utils/ui.js";
import { DEFAULT_TZ, dateStr, endOfMonth, formatTime } from "../utils/dates.js";
import { loadRange, loadSettings } from "./data.js";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthLabel = (ym) => new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })
  .format(new Date(`${ym}-01T00:00:00Z`));
const shiftMonth = (ym, n) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

/** Renders into `container`. Returns nothing to clean up (all listeners live inside container). */
export async function mountCalendar(container, { tz = DEFAULT_TZ } = {}) {
  const today = dateStr(new Date(), tz);
  const thisMonth = today.slice(0, 7);
  let month = thisMonth;
  let byDate = {};
  let selected = "";

  container.innerHTML = `
    <div class="d-flex align-items-center justify-content-between mb-2">
      <button class="btn btn-sm btn-outline-secondary" data-nav="-1" aria-label="Previous month"><i class="bi bi-chevron-left"></i></button>
      <strong id="cal-title" aria-live="polite"></strong>
      <button class="btn btn-sm btn-outline-secondary" data-nav="1" aria-label="Next month"><i class="bi bi-chevron-right"></i></button>
    </div>
    <div id="cal-grid"></div>
    <div class="small text-muted mt-2">
      <span class="me-3"><span class="legend-dot cal-present"></span>All present</span>
      <span class="me-3"><span class="legend-dot cal-mixed"></span>Partly present</span>
      <span class="me-3"><span class="legend-dot cal-absent"></span>Absent</span>
      <span><span class="legend-dot"></span>No class</span></div>
    <div id="cal-detail" class="mt-3" aria-live="polite"></div>`;
  const $ = (id) => container.querySelector(`#${id}`);

  function dayClass(date) {
    const recs = byDate[date] || [];
    if (!recs.length) return "";
    const p = recs.filter((r) => r.status === "present").length;
    return p === recs.length ? "cal-present" : p === 0 ? "cal-absent" : "cal-mixed";
  }

  function drawGrid() {
    $("cal-title").textContent = monthLabel(month);
    container.querySelector('[data-nav="1"]').disabled = month >= thisMonth;
    const first = `${month}-01`;
    const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday-first
    const last = Number(endOfMonth(first).slice(8));
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push("<td></td>");
    for (let d = 1; d <= last; d++) {
      const date = `${month}-${String(d).padStart(2, "0")}`;
      const recs = byDate[date] || [];
      const p = recs.filter((r) => r.status === "present").length;
      const future = date > today;
      const label = recs.length ? `${date}: ${p} of ${recs.length} present` : `${date}: no classes`;
      cells.push(`<td><button type="button" class="cal-day ${dayClass(date)} ${date === today ? "cal-today" : ""} ${date === selected ? "cal-selected" : ""}"
        data-date="${date}" aria-label="${esc(label)}" ${future ? "disabled" : ""}>
        ${d}${recs.length ? `<small>${p}/${recs.length}</small>` : ""}</button></td>`);
    }
    const rows = [];
    for (let i = 0; i < cells.length; i += 7) {
      const chunk = cells.slice(i, i + 7);
      while (chunk.length < 7) chunk.push("<td></td>");
      rows.push(`<tr>${chunk.join("")}</tr>`);
    }
    $("cal-grid").innerHTML = `<table class="cal"><thead><tr>${WEEKDAYS.map((w) => `<th scope="col">${w}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
  }

  function drawDetail() {
    const recs = byDate[selected] || [];
    if (!selected) { $("cal-detail").innerHTML = ""; return; }
    $("cal-detail").innerHTML = recs.length
      ? `<div class="fw-semibold mb-1">${esc(selected)}</div><ul class="list-group">${recs.map((r) => `
          <li class="list-group-item d-flex justify-content-between align-items-center">
            <span>${esc(r.subjectName)}<span class="small text-muted ms-2">${esc(r.markedAt ? formatTime(r.markedAt, tz) : "")}</span></span>${statusBadge(r.status)}</li>`).join("")}</ul>`
      : `<div class="text-muted small">No classes recorded on ${esc(selected)}.</div>`;
  }

  async function load() {
    $("cal-grid").innerHTML = `<div class="text-center text-muted py-4"><span class="spinner-border spinner-border-sm me-2"></span>Loading…</div>`;
    try {
      const rows = await loadRange(`${month}-01`, endOfMonth(`${month}-01`));
      byDate = {};
      rows.forEach((r) => (byDate[r.date] ||= []).push(r));
      selected = "";
      drawGrid();
      drawDetail();
    } catch (err) {
      $("cal-grid").innerHTML = "";
      showToast(friendlyError(err), "danger");
    }
  }

  container.addEventListener("click", (e) => {
    const nav = e.target.closest("[data-nav]");
    if (nav && !nav.disabled) { month = shiftMonth(month, Number(nav.dataset.nav)); load(); return; }
    const day = e.target.closest("[data-date]");
    if (day && !day.disabled) { selected = day.dataset.date; drawGrid(); drawDetail(); }
  });

  await load();
}

export async function renderCalendarPage(outlet) {
  const settings = await loadSettings();
  outlet.innerHTML = `<div class="row justify-content-center"><div class="col-lg-7 col-xl-6">
    <div class="card"><div class="card-header">Monthly attendance</div><div class="card-body" id="cal"></div></div></div></div>`;
  await mountCalendar(outlet.querySelector("#cal"), { tz: settings?.timezone || DEFAULT_TZ });
}
