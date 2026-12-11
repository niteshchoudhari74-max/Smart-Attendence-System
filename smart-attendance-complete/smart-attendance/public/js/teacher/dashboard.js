import { esc, statusBadge, emptyState } from "../utils/ui.js";
import { statCard, cardHtml } from "../utils/cards.js";
import { tableHtml } from "../utils/table.js";
import { DEFAULT_TZ, dateStr, formatDate, formatTime, percent } from "../utils/dates.js";
import { loadMyAssignments, loadMySessions, loadSettings } from "./data.js";

export async function renderDashboard(outlet, ctx) {
  const [assignments, sessions, settings] = await Promise.all([loadMyAssignments(), loadMySessions(60), loadSettings()]);
  const tz = settings?.timezone || DEFAULT_TZ;
  const today = dateStr(new Date(), tz);
  const name = (ctx.session.profile?.fullName || "").split(" ")[0];

  const active = sessions.filter((s) => s.status === "active" && s.expiresAt.toMillis() > Date.now());
  const closed = sessions.filter((s) => s.status === "closed").slice(0, 30);
  const totalPresent = closed.reduce((n, s) => n + (s.presentCount || 0), 0);
  const totalEligible = closed.reduce((n, s) => n + (s.totalEligible || 0), 0);

  const activeHtml = active.length
    ? `<div class="list-group list-group-flush">${active.map((s) => `
        <a class="list-group-item list-group-item-action d-flex justify-content-between align-items-center" href="#/session/${esc(s.id)}">
          <span><span class="fw-semibold">${esc(s.subjectName)}</span><br><span class="small text-muted">${esc(s.className)} · started ${esc(formatTime(s.startsAt, tz))}</span></span>
          <span class="text-end"><span class="badge text-bg-success">${esc(s.presentCount || 0)} / ${esc(s.totalEligible)}</span><br>
          <span class="small text-primary">Open <i class="bi bi-arrow-right"></i></span></span></a>`).join("")}</div>`
    : emptyState("bi-broadcast", "No live sessions", "Start a session to show a QR code to your class.");

  const assignHtml = tableHtml([
    { label: "Class", render: (a) => `<span class="fw-semibold">${esc(a.className)}</span>` },
    { label: "Subject", render: (a) => esc(a.subjectName) },
    { label: "", class: "text-end", render: (a) => `<a class="btn btn-sm btn-primary" href="#/new/${esc(a.id)}"><i class="bi bi-qr-code me-1"></i>Start session</a>` },
  ], assignments, { emptyIcon: "bi-diagram-3", emptyTitle: "No classes assigned yet", emptyText: "Ask the administrator to assign you to a class and subject." });

  const recentHtml = tableHtml([
    { label: "Date", class: "text-nowrap", render: (s) => esc(formatDate(s.startsAt, tz)) },
    { label: "Class · Subject", render: (s) => `${esc(s.className)} · ${esc(s.subjectName)}` },
    { label: "Status", render: (s) => statusBadge(s.status) },
    { label: "Present", class: "text-nowrap", render: (s) => `${esc(s.presentCount || 0)} / ${esc(s.totalEligible)}` },
    { label: "", class: "text-end", render: (s) => `<a class="btn btn-sm btn-outline-secondary" href="#/session/${esc(s.id)}">View</a>` },
  ], sessions.slice(0, 6), { emptyIcon: "bi-clock-history", emptyTitle: "No sessions yet", emptyText: "Your recent sessions will appear here." });

  outlet.innerHTML = `
    <div id="root">
      <div class="d-flex flex-wrap align-items-center justify-content-between mb-3">
        <h2 class="h5 mb-0">Welcome${name ? `, ${esc(name)}` : ""}</h2>
        <a class="btn btn-primary" href="#/new"><i class="bi bi-plus-lg me-1"></i>New attendance session</a>
      </div>
      ${settings ? "" : `<div class="alert alert-warning"><i class="bi bi-geo-alt me-2"></i>The administrator has not configured the college location yet, so students cannot mark attendance.</div>`}
      <div class="row row-cols-1 row-cols-sm-2 row-cols-xl-4 g-3 mb-4">
        ${statCard({ icon: "bi-collection", tone: "primary", label: "Assigned classes", value: new Set(assignments.map((a) => a.classId)).size })}
        ${statCard({ icon: "bi-journal-bookmark", tone: "info", label: "Assigned subjects", value: new Set(assignments.map((a) => a.subjectId)).size })}
        ${statCard({ icon: "bi-broadcast", tone: "success", label: "Live sessions", value: active.length })}
        ${statCard({ icon: "bi-percent", tone: "warning", label: "Avg. attendance", value: closed.length ? `${percent(totalPresent, totalEligible)}%` : "—", sub: closed.length ? `last ${closed.length} closed sessions` : "no closed sessions yet" })}
      </div>
      <div class="row g-3">
        <div class="col-lg-5">${cardHtml("Live sessions", activeHtml, { bodyClass: "p-0" })}</div>
        <div class="col-lg-7">${cardHtml("My classes & subjects", assignHtml, { bodyClass: "p-0" })}</div>
        <div class="col-12">${cardHtml("Recent sessions", recentHtml, { bodyClass: "p-0", actions: `<a class="small" href="#/history">View all</a>` })}</div>
      </div>
    </div>`;
}
