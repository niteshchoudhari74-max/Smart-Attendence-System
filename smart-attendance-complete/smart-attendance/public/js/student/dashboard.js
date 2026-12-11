import { esc, statusBadge, emptyState } from "../utils/ui.js";
import { statCard, cardHtml } from "../utils/cards.js";
import { tableHtml } from "../utils/table.js";
import { DEFAULT_TZ, formatDate, formatTime, percent } from "../utils/dates.js";
import { loadMyAttendance, loadLiveSessions, loadClass, loadSettings } from "./data.js";
import { mountCalendar } from "./calendar.js";

export const TARGET = 75; // commonly required minimum attendance (%)

const tone = (p) => (p >= TARGET ? "success" : p >= 60 ? "warning" : "danger");

/** Classes the student must attend in a row to reach TARGET %. */
const classesNeeded = (present, total) =>
  present / (total || 1) * 100 >= TARGET ? 0 : Math.ceil((TARGET / 100 * total - present) / (1 - TARGET / 100));

export async function renderDashboard(outlet, ctx) {
  const profile = ctx.session.profile;
  const [records, settings, cls, live] = await Promise.all([
    loadMyAttendance(), loadSettings(), loadClass(profile.classId), loadLiveSessions(profile.classId),
  ]);
  const tz = settings?.timezone || DEFAULT_TZ;

  // ----- numbers -----
  const total = records.length;
  const present = records.filter((r) => r.status === "present").length;
  const pct = percent(present, total);
  const days = new Map();
  const subjects = new Map();
  for (const r of records) {
    const d = days.get(r.date) || { p: 0, t: 0 }; d.t++; if (r.status === "present") d.p++; days.set(r.date, d);
    const s = subjects.get(r.subjectId) || { name: r.subjectName, p: 0, t: 0 }; s.t++; if (r.status === "present") s.p++; subjects.set(r.subjectId, s);
  }
  const presentDays = [...days.values()].filter((d) => d.p > 0).length;
  const absentDays = days.size - presentDays;
  const subjectRows = [...subjects.values()].sort((a, b) => a.name.localeCompare(b.name));
  const liveNow = live.filter((s) => s.expiresAt.toMillis() > Date.now());

  const subjectHtml = subjectRows.length ? subjectRows.map((s) => {
    const p = percent(s.p, s.t);
    const need = classesNeeded(s.p, s.t);
    return `<div class="mb-3">
      <div class="d-flex justify-content-between small"><span class="fw-semibold">${esc(s.name)}</span><span>${esc(s.p)}/${esc(s.t)} · ${esc(p)}%</span></div>
      <div class="progress" role="progressbar" aria-label="${esc(s.name)} attendance" aria-valuenow="${esc(p)}" aria-valuemin="0" aria-valuemax="100">
        <div class="progress-bar bg-${tone(p)}" style="width:${Math.min(100, p)}%"></div></div>
      ${need ? `<div class="small text-${tone(p)} mt-1"><i class="bi bi-exclamation-triangle me-1"></i>Attend the next ${esc(need)} class${need === 1 ? "" : "es"} to reach ${TARGET}%</div>` : ""}
    </div>`;
  }).join("") : emptyState("bi-bar-chart", "No attendance yet", "Subject-wise percentages appear after your first class.");

  const recentHtml = tableHtml([
    { label: "Date", class: "text-nowrap", render: (r) => esc(formatDate(r.date, "UTC")) },
    { label: "Subject", render: (r) => esc(r.subjectName) },
    { label: "Status", render: (r) => statusBadge(r.status) },
    { label: "Time", class: "text-nowrap", render: (r) => esc(r.markedAt ? formatTime(r.markedAt, tz) : "—") },
  ], records.slice(0, 6), { emptyIcon: "bi-clock-history", emptyTitle: "No records yet", emptyText: "" });

  const liveHtml = liveNow.length
    ? `<div class="alert alert-success d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4">
        <div><i class="bi bi-broadcast me-2"></i><strong>${liveNow.length === 1 ? "A class is taking attendance now" : `${liveNow.length} classes are taking attendance now`}:</strong>
          ${esc(liveNow.map((s) => s.subjectName).join(", "))}</div>
        <a class="btn btn-success btn-sm" href="#/scan"><i class="bi bi-qr-code-scan me-1"></i>Scan now</a></div>`
    : "";

  outlet.innerHTML = `
    <div id="root">
      ${liveHtml}
      <div class="row g-3 mb-3">
        <div class="col-lg-5"><div class="card h-100"><div class="card-body d-flex align-items-center gap-4">
          <div class="pct-ring" style="--p:${Math.min(100, pct)};--c:var(--bs-${tone(pct)})" role="img" aria-label="Overall attendance ${pct} percent"><span>${total ? `${pct}%` : "—"}</span></div>
          <div><div class="fw-semibold fs-5">${esc(profile.fullName)}</div>
            <div class="text-muted small">${esc(profile.enrollmentNo || "")}${cls ? ` · ${esc(cls.name)}` : ""}</div>
            <div class="small mt-2">${total ? (pct >= TARGET ? `<span class="text-success"><i class="bi bi-check-circle me-1"></i>Above the ${TARGET}% requirement</span>`
              : `<span class="text-danger"><i class="bi bi-exclamation-triangle me-1"></i>Below the ${TARGET}% requirement</span>`) : "No classes recorded yet"}</div>
            <a href="#/profile" class="small">View profile</a></div>
        </div></div></div>
        <div class="col-lg-7"><div class="row row-cols-2 g-3 h-100">
          ${statCard({ icon: "bi-calendar-check", tone: "success", label: "Present days", value: presentDays })}
          ${statCard({ icon: "bi-calendar-x", tone: "danger", label: "Absent days", value: absentDays })}
          ${statCard({ icon: "bi-check2-square", tone: "primary", label: "Lectures attended", value: present, sub: `of ${total}` })}
          ${statCard({ icon: "bi-journal-bookmark", tone: "info", label: "Subjects", value: subjects.size })}
        </div></div>
      </div>
      <div class="row g-3">
        <div class="col-lg-6">${cardHtml("Subject-wise attendance", subjectHtml)}</div>
        <div class="col-lg-6">${cardHtml("This month", `<div id="cal"></div>`)}</div>
        <div class="col-12">${cardHtml("Recent attendance", recentHtml, { bodyClass: "p-0", actions: `<a class="small" href="#/history">View all</a>` })}</div>
      </div>
    </div>`;

  await mountCalendar(outlet.querySelector("#cal"), { tz });
}
