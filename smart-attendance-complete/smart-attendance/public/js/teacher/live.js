// Live session view (also the read-only result view once a session is closed).
//   * rotating QR   — fetched from the getQrToken function, refreshed every window
//   * live counts   — Firestore onSnapshot on the session and its attendance records
//   * close / auto-close handling
import { db, callFn } from "../firebase/firebase-init.js";
import { doc, getDoc, onSnapshot } from "../firebase/fs.js";
import { esc, showToast, confirmDialog, friendlyError, statusBadge, emptyState } from "../utils/ui.js";
import { tableHtml } from "../utils/table.js";
import { DEFAULT_TZ, formatDateTime, formatTime, percent } from "../utils/dates.js";
import { renderQr } from "../qr/qr-generator.js";
import { loadSettings, sessionAttendanceQuery, loadClassStudents } from "./data.js";
import { downloadSessionCsv } from "./export.js";

const byName = (a, b) => (a.studentName || "").localeCompare(b.studentName || "");
const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

export async function renderSession(outlet, ctx, params) {
  const sessionId = params[0];
  if (!sessionId) { ctx.navigate("history"); return; }

  const settings = await loadSettings();
  const tz = settings?.timezone || DEFAULT_TZ;
  const first = await getDoc(doc(db, "sessions", sessionId));
  if (!first.exists() || first.data().teacherId !== ctx.session.uid) {
    outlet.innerHTML = `<div class="card card-body">${emptyState("bi-question-circle", "Session not found",
      "It may have been removed, or it belongs to another teacher.")}<div class="text-center"><a href="#/history">Back to history</a></div></div>`;
    return;
  }

  // ---------- state ----------
  let session = { id: first.id, ...first.data() };
  let records = [];
  let classStudents = [];
  let tab = "present";
  let serverOffset = 0; // server time − device time
  let nextRefreshAt = 0;
  let stopped = false;
  let closing = false;
  let qrTimer = null;
  let ticker = null;
  const unsubs = [];

  outlet.innerHTML = `
    <div id="root">
      <div id="banner"></div>
      <div class="card mb-3"><div class="card-body d-flex flex-wrap gap-3 justify-content-between align-items-center">
        <div><div class="h5 mb-1" id="title"></div><div class="text-muted small" id="subtitle"></div></div>
        <div class="d-flex gap-4 text-center">
          <div class="live-count"><div class="stat-value text-success" id="n-present">0</div><div class="stat-label">Present</div></div>
          <div class="live-count"><div class="stat-value text-danger" id="n-absent">0</div><div class="stat-label">Absent</div></div>
          <div class="live-count"><div class="stat-value" id="countdown">--:--</div><div class="stat-label">Time left</div></div>
        </div>
        <div class="d-flex gap-2" id="actions"></div>
      </div></div>
      <div class="row g-3">
        <div class="col-lg-5" id="qr-col"></div>
        <div class="col-lg-7"><div class="card h-100">
          <div class="card-header"><ul class="nav nav-tabs card-header-tabs" role="tablist">
            <li class="nav-item"><button class="nav-link" data-tab="present" role="tab" id="tab-present"></button></li>
            <li class="nav-item"><button class="nav-link" data-tab="absent" role="tab" id="tab-absent"></button></li>
          </ul></div>
          <div id="lists" role="tabpanel"></div>
        </div></div>
      </div>
    </div>`;
  const root = outlet.querySelector("#root");
  const $ = (id) => root.querySelector(`#${id}`);

  // ---------- derived data ----------
  function derived() {
    const present = records.filter((r) => r.status === "present");
    const presentIds = new Set(present.map((r) => r.studentId));
    const recordedAbsent = records.filter((r) => r.status === "absent");
    const absent = session.status === "closed" && session.absentsFinalized
      ? recordedAbsent
      : classStudents.filter((s) => !presentIds.has(s.id)).map((s) => ({ studentId: s.id, studentName: s.fullName, enrollmentNo: s.enrollmentNo }));
    return { present: present.sort((a, b) => (b.markedAt?.toMillis?.() || 0) - (a.markedAt?.toMillis?.() || 0)), absent: absent.sort(byName) };
  }

  // ---------- rendering ----------
  function renderHeader() {
    const isActive = session.status === "active";
    $("title").textContent = `${session.subjectName} · ${session.className}`;
    $("subtitle").innerHTML = `${esc(formatDateTime(session.startsAt, tz))} ${statusBadge(session.status)}`;
    $("actions").innerHTML = isActive
      ? `<button class="btn btn-danger" data-action="close"><i class="bi bi-stop-circle me-1"></i>Close session</button>`
      : `<button class="btn btn-primary" data-action="csv"><i class="bi bi-download me-1"></i>Download CSV</button>
         <a class="btn btn-outline-secondary" href="#/history">History</a>`;
    $("banner").innerHTML = isActive ? "" : `<div class="alert alert-secondary"><i class="bi bi-lock me-2"></i>
      This session is closed${session.closedBy ? ` (${esc(session.closedBy === "auto" ? "automatically when time ran out" : `by ${session.closedBy}`)})` : ""}.
      ${session.absentsFinalized ? "" : "Finalising absent records…"}</div>`;
    $("countdown").parentElement.hidden = !isActive;
  }

  function renderQrCol() {
    const col = $("qr-col");
    if (session.status !== "active") {
      col.innerHTML = `<div class="card h-100"><div class="card-body d-flex flex-column justify-content-center text-center text-muted py-5">
        <i class="bi bi-lock display-4"></i><div class="mt-2">QR code disabled — session closed</div></div></div>`;
      return;
    }
    col.innerHTML = `<div class="card h-100 qr-card" id="qr-card">
      <div class="card-header">Scan to mark attendance</div>
      <div class="card-body text-center">
        <div class="alert alert-danger py-2 small" id="qr-err" role="alert" hidden></div>
        <div class="qr-box mx-auto" id="qr-wrap" style="width:min(100%,360px)"><div class="spinner-border text-primary my-5"></div></div>
        <div class="progress mt-3" role="progressbar" aria-label="Time until the QR code changes"><div class="progress-bar" id="qr-progress" style="width:100%"></div></div>
        <div class="small text-muted mt-2 qr-note">The code changes every ${esc(session.qrWindowSeconds)} s. Keep this screen visible to the class; do not share photos of it.</div>
        <button class="btn btn-outline-primary btn-sm mt-3" data-action="fullscreen"><i class="bi bi-arrows-fullscreen me-1"></i>Full screen</button>
      </div></div>`;
  }

  function renderLists() {
    const { present, absent } = derived();
    $("n-present").textContent = present.length;
    $("n-absent").textContent = absent.length;
    $("tab-present").textContent = `Present (${present.length})`;
    $("tab-absent").textContent = `Absent (${absent.length})`;
    for (const t of ["present", "absent"]) {
      const el = $(`tab-${t}`);
      el.classList.toggle("active", tab === t);
      el.setAttribute("aria-selected", String(tab === t));
    }
    $("lists").innerHTML = tab === "present"
      ? tableHtml([
        { label: "Student", render: (r) => `<div class="fw-semibold">${esc(r.studentName)}</div><div class="small text-muted">${esc(r.enrollmentNo)}</div>` },
        { label: "Time", class: "text-nowrap", render: (r) => esc(r.markedAt ? formatTime(r.markedAt, tz) : "…") },
        { label: "Distance", class: "text-nowrap", render: (r) => r.location ? `${esc(r.location.distanceMeters)} m <span class="small text-muted">±${esc(r.location.accuracy)}</span>` : "—" },
      ], present, { emptyIcon: "bi-person-check", emptyTitle: "Nobody yet", emptyText: "Students appear here the moment they check in." })
      : tableHtml([
        { label: "Student", render: (r) => `<div class="fw-semibold">${esc(r.studentName)}</div><div class="small text-muted">${esc(r.enrollmentNo)}</div>` },
        { label: "Status", render: () => session.status === "closed" ? statusBadge("absent") : `<span class="badge text-bg-warning">Not yet marked</span>` },
      ], absent, { emptyIcon: "bi-emoji-smile", emptyTitle: "Everyone is present", emptyText: "" });
  }

  // ---------- QR rotation ----------
  async function refreshQr() {
    clearTimeout(qrTimer);
    if (stopped || session.status !== "active") return;
    const wrap = $("qr-wrap"), errBox = $("qr-err");
    if (!wrap) return;
    try {
      const r = await callFn("getQrToken", { sessionId });
      if (stopped || !$("qr-wrap")) return;
      serverOffset = r.serverNow - Date.now();
      renderQr($("qr-wrap"), r.qr);
      nextRefreshAt = Date.now() + r.refreshInMs;
      errBox.hidden = true;
      qrTimer = setTimeout(refreshQr, Math.max(1000, r.refreshInMs + 150));
    } catch (err) {
      if (stopped) return;
      if (err.code === "functions/failed-precondition") return; // session ended; snapshot will update UI
      errBox.textContent = `${friendlyError(err)} Retrying…`;
      errBox.hidden = false;
      qrTimer = setTimeout(refreshQr, 5000);
    }
  }

  async function closeNow(silent = false) {
    if (closing) return;
    if (!silent) {
      const ok = await confirmDialog({
        title: "Close this session?",
        message: "Students will no longer be able to mark attendance, and everyone without a record will be marked absent.",
        confirmText: "Close session", variant: "danger",
      });
      if (!ok) return;
    }
    closing = true;
    try {
      await callFn("closeSession", { sessionId });
      if (!silent) showToast("Session closed.", "success");
    } catch (err) {
      closing = false;
      if (!silent) showToast(friendlyError(err), "danger");
    }
  }

  function tick() {
    if (session.status !== "active") return;
    const remaining = session.expiresAt.toMillis() - (Date.now() + serverOffset);
    $("countdown").textContent = mmss(remaining);
    const bar = $("qr-progress");
    if (bar && nextRefreshAt) {
      const pct = Math.max(0, Math.min(100, ((nextRefreshAt - Date.now()) / (session.qrWindowSeconds * 1000)) * 100));
      bar.style.width = `${pct}%`;
    }
    if (remaining <= 0) closeNow(true); // time is up: close now so absent records appear immediately
  }

  function stopLive() {
    clearTimeout(qrTimer);
    clearInterval(ticker);
    ticker = null;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }

  // ---------- events ----------
  root.addEventListener("click", async (e) => {
    const tabBtn = e.target.closest("[data-tab]");
    if (tabBtn) { tab = tabBtn.dataset.tab; renderLists(); return; }
    const act = e.target.closest("[data-action]")?.dataset.action;
    if (act === "close") closeNow(false);
    if (act === "fullscreen") $("qr-card")?.requestFullscreen?.().catch(() => showToast("Full screen is not available.", "warning"));
    if (act === "csv") downloadSessionCsv(session, records, tz);
  });

  // ---------- go live ----------
  renderHeader();
  renderQrCol();
  renderLists();

  const onErr = (err) => {
    console.error(err);
    $("banner").innerHTML = `<div class="alert alert-danger">${esc(friendlyError(err))}</div>`;
  };
  unsubs.push(onSnapshot(doc(db, "sessions", sessionId), (snap) => {
    if (!snap.exists()) return;
    const wasActive = session.status === "active";
    session = { id: snap.id, ...snap.data() };
    renderHeader();
    if (wasActive && session.status !== "active") { stopLive(); renderQrCol(); }
    renderLists();
  }, onErr));
  unsubs.push(onSnapshot(sessionAttendanceQuery(sessionId), (snap) => {
    records = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderLists();
  }, onErr));
  loadClassStudents(session.classId).then((s) => { classStudents = s; renderLists(); }).catch(onErr);

  if (session.status === "active") {
    refreshQr();
    ticker = setInterval(tick, 1000);
    tick();
  }

  return () => {
    stopped = true;
    stopLive();
    unsubs.forEach((u) => u());
  };
}
