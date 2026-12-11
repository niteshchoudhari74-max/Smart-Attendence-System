import { where, orderBy, limit } from "../firebase/fs.js";
import { esc, emptyState } from "../utils/ui.js";
import { statCard, cardHtml } from "../utils/cards.js";
import { DEFAULT_TZ, dateStr, addDays, formatDateTime, percent } from "../utils/dates.js";
import { count, fetchList, loadSettings } from "./data.js";
import { actionLabel, describeAudit } from "./audit.js";

const COLORS = { present: "#2e9e6b", absent: "#d9534f" };

export async function renderDashboard(outlet) {
  const settings = await loadSettings();
  const tz = settings?.timezone || DEFAULT_TZ;
  const today = dateStr(new Date(), tz);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const att = (date, status) => count("attendance", where("date", "==", date), where("status", "==", status));

  const [students, teachers, classes, subjects, activeSessions, activity, ...daily] = await Promise.all([
    count("users", where("role", "==", "student"), where("status", "==", "active")),
    count("users", where("role", "==", "teacher"), where("status", "==", "active")),
    count("classes", where("active", "==", true)),
    count("subjects", where("active", "==", true)),
    count("sessions", where("status", "==", "active")),
    fetchList("auditLogs", orderBy("createdAt", "desc"), limit(8)),
    ...days.flatMap((d) => [att(d, "present"), att(d, "absent")]),
  ]);
  const trendPresent = days.map((_, i) => daily[i * 2]);
  const trendAbsent = days.map((_, i) => daily[i * 2 + 1]);
  const presentToday = trendPresent[6];
  const absentToday = trendAbsent[6];
  const recordsToday = presentToday + absentToday;
  const pct = percent(presentToday, recordsToday);

  const activityHtml = activity.length
    ? `<ul class="list-unstyled mb-0">${activity.map((l) => `
        <li class="d-flex gap-3 py-2 border-bottom">
          <span class="stat-icon tone-primary" style="width:36px;height:36px;font-size:1rem"><i class="bi bi-activity" aria-hidden="true"></i></span>
          <div class="min-w-0"><div class="fw-semibold small">${esc(actionLabel(l.action))}</div>
            <div class="small text-muted text-truncate">${esc(describeAudit(l))}</div>
            <div class="small text-muted">${esc(l.actorName || "")} · ${esc(formatDateTime(l.createdAt, tz))}</div></div>
        </li>`).join("")}</ul>`
    : emptyState("bi-activity", "No activity yet", "Admin changes will be listed here.");

  outlet.innerHTML = `
    ${settings ? "" : `<div class="alert alert-warning"><i class="bi bi-geo-alt me-2"></i>
      College GPS location is not configured, so students cannot mark attendance yet.
      <a href="#/settings" class="alert-link">Configure it now</a>.</div>`}
    <div class="row row-cols-1 row-cols-sm-2 row-cols-xl-4 g-3 mb-4">
      ${statCard({ icon: "bi-mortarboard", tone: "primary", label: "Total students", value: students })}
      ${statCard({ icon: "bi-person-workspace", tone: "info", label: "Total teachers", value: teachers })}
      ${statCard({ icon: "bi-collection", tone: "warning", label: "Total classes", value: classes })}
      ${statCard({ icon: "bi-journal-bookmark", tone: "primary", label: "Total subjects", value: subjects })}
      ${statCard({ icon: "bi-calendar-check", tone: "info", label: "Today's attendance", value: recordsToday, sub: `records · ${activeSessions} live session${activeSessions === 1 ? "" : "s"}` })}
      ${statCard({ icon: "bi-check-circle", tone: "success", label: "Present students", value: presentToday })}
      ${statCard({ icon: "bi-x-circle", tone: "danger", label: "Absent students", value: absentToday, sub: "from closed sessions" })}
      ${statCard({ icon: "bi-percent", tone: "success", label: "Attendance percentage", value: `${pct}%` })}
    </div>
    <div class="row g-3">
      <div class="col-lg-8">${cardHtml("Last 7 days", `
        <div style="position:relative;height:300px"><canvas id="trend" role="img"
          aria-label="Present and absent counts for each of the last 7 days"></canvas></div>`)}</div>
      <div class="col-lg-4">${cardHtml("Today", recordsToday
        ? `<div style="position:relative;height:300px"><canvas id="today" role="img"
            aria-label="${presentToday} present and ${absentToday} absent today"></canvas></div>`
        : emptyState("bi-pie-chart", "No records today", "Charts appear once a session closes."))}</div>
      <div class="col-12">${cardHtml("Recent activity", activityHtml)}</div>
    </div>`;

  const charts = [];
  if (window.Chart) {
    const labels = days.map((d) => d.slice(5));
    charts.push(new window.Chart(outlet.querySelector("#trend"), {
      type: "bar",
      data: { labels, datasets: [
        { label: "Present", data: trendPresent, backgroundColor: COLORS.present, borderRadius: 4 },
        { label: "Absent", data: trendAbsent, backgroundColor: COLORS.absent, borderRadius: 4 },
      ] },
      options: { responsive: true, maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
        plugins: { legend: { position: "bottom" } } },
    }));
    const todayCanvas = outlet.querySelector("#today");
    if (todayCanvas) {
      charts.push(new window.Chart(todayCanvas, {
        type: "doughnut",
        data: { labels: ["Present", "Absent"], datasets: [{ data: [presentToday, absentToday],
          backgroundColor: [COLORS.present, COLORS.absent], borderWidth: 0 }] },
        options: { responsive: true, maintainAspectRatio: false, cutout: "65%",
          plugins: { legend: { position: "bottom" } } },
      }));
    }
  }
  return () => charts.forEach((c) => c.destroy());
}
