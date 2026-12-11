// Scan → verify location → submit. The browser only sends the QR text and its GPS reading;
// the markAttendance Cloud Function decides everything (token, session, eligibility, distance).
import { callFn } from "../firebase/firebase-init.js";
import { esc, showToast, friendlyError } from "../utils/ui.js";
import { getCurrentPosition, watchPosition, haversineMeters, GPS_DISCLAIMER } from "../gps/geolocation.js";
import { QrScanner, cameraErrorMessage } from "../qr/qr-scanner.js";
import { DEFAULT_TZ, formatTime } from "../utils/dates.js";
import { loadSettings } from "./data.js";

export async function renderScanner(outlet, ctx) {
  const settings = await loadSettings();
  const tz = settings?.timezone || DEFAULT_TZ;
  const hasLocation = !!settings && Number.isFinite(settings.latitude) && Number.isFinite(settings.longitude);

  let phase = "idle";
  let scanner = null;
  let stopWatch = null;
  let lastFix = null;
  let locError = null;
  let busy = false;
  let stopped = false;
  let lastBadToast = 0;

  outlet.innerHTML = `
    <div id="root" class="row justify-content-center"><div class="col-lg-6 col-xl-5">
      <div class="card mb-3"><div class="card-header"><i class="bi bi-geo-alt me-1"></i>Your location</div>
        <div class="card-body" id="loc"></div></div>
      <div class="card"><div class="card-body" id="main"></div></div>
      <p class="small text-muted mt-3 mb-0"><i class="bi bi-info-circle me-1"></i>${esc(GPS_DISCLAIMER)}</p>
    </div></div>`;
  const root = outlet.querySelector("#root");
  const $ = (id) => root.querySelector(`#${id}`);

  // ---------- location card ----------
  function renderLoc() {
    const el = $("loc");
    if (!hasLocation) {
      el.innerHTML = `<div class="text-warning"><i class="bi bi-exclamation-triangle me-1"></i>The administrator has not set the college location yet, so attendance cannot be marked.</div>`;
      return;
    }
    if (locError) {
      el.innerHTML = `<div class="text-danger"><i class="bi bi-x-octagon me-1"></i>${esc(locError.message)}</div>`;
      return;
    }
    if (!lastFix) {
      el.innerHTML = `<div class="text-muted">Your location is checked when you start scanning.<br>
        <span class="small">Allowed: within ${esc(settings.radiusMeters)} m of ${esc(settings.name || "the college")}, GPS accuracy ±${esc(settings.maxAccuracyMeters)} m or better.</span></div>`;
      return;
    }
    const d = Math.round(haversineMeters(lastFix.latitude, lastFix.longitude, settings.latitude, settings.longitude));
    const acc = Math.round(lastFix.accuracy);
    const inside = d <= settings.radiusMeters;
    const accurate = acc <= settings.maxAccuracyMeters;
    const ok = inside && accurate;
    el.innerHTML = `
      <div class="d-flex align-items-start gap-2 ${ok ? "text-success" : "text-warning"}">
        <i class="bi ${ok ? "bi-check-circle-fill" : "bi-exclamation-triangle-fill"} fs-4"></i>
        <div><div class="fw-semibold">${ok ? "You are within the college area" : !accurate ? "GPS signal is too weak" : "You are outside the college area"}</div>
          <div class="small text-body-secondary">${esc(d)} m from college (allowed ${esc(settings.radiusMeters)} m) · accuracy ±${esc(acc)} m (need ±${esc(settings.maxAccuracyMeters)} m)</div>
          ${!accurate ? `<div class="small mt-1">Move near a window or outdoors — this updates automatically.</div>` : ""}</div></div>`;
  }

  // ---------- phases ----------
  function renderIdle(notice = "") {
    phase = "idle";
    $("main").innerHTML = `
      ${notice ? `<div class="alert alert-danger" role="alert">${esc(notice)}</div>` : ""}
      <div class="text-center py-3">
        <i class="bi bi-qr-code-scan display-3 text-primary"></i>
        <h2 class="h5 mt-3">Scan the QR code on your teacher's screen</h2>
        <p class="text-muted small">Allow camera and location access when your browser asks.</p>
        <button class="btn btn-primary btn-lg" data-action="start" ${hasLocation ? "" : "disabled"}><i class="bi bi-camera me-2"></i>Start scanning</button>
      </div>
      <details class="mt-3"><summary class="small text-muted">Camera not working? Enter the code manually</summary>
        <form class="mt-2" id="manual" novalidate>
          <label class="form-label small" for="code">Code text</label>
          <div class="input-group"><input class="form-control" id="code" autocomplete="off" spellcheck="false" placeholder="SA1.…">
            <button class="btn btn-outline-primary" type="submit">Submit</button></div>
        </form></details>`;
  }

  function renderScanning() {
    phase = "scanning";
    $("main").innerHTML = `
      <div id="reader" class="reader"></div>
      <p class="text-center text-muted small mt-3 mb-2">Point the camera at the QR code. Hold steady until it is recognised.</p>
      <div class="text-center"><button class="btn btn-outline-secondary" data-action="cancel">Cancel</button></div>`;
  }

  function renderVerifying() {
    phase = "verifying";
    $("main").innerHTML = `<div class="text-center py-5" role="status"><div class="spinner-border text-primary"></div>
      <div class="mt-3">Verifying your attendance…</div></div>`;
  }

  function renderSuccess(res) {
    phase = "done";
    $("main").innerHTML = `
      <div class="text-center py-4">
        <i class="bi bi-check-circle-fill display-2 text-success"></i>
        <h2 class="h4 mt-3">Attendance marked</h2>
        <p class="mb-1 fw-semibold">${esc(res.subjectName)} · ${esc(res.className)}</p>
        <p class="text-muted small">${esc(formatTime(res.markedAt, tz))} · ${esc(res.distanceMeters)} m from college</p>
        <a class="btn btn-primary" href="#/dashboard">Done</a>
        <a class="btn btn-outline-secondary ms-1" href="#/history">View history</a>
      </div>`;
  }

  function renderFailure(err) {
    phase = "done";
    const already = err.code === "functions/already-exists";
    $("main").innerHTML = `
      <div class="text-center py-4">
        <i class="bi ${already ? "bi-info-circle-fill text-primary" : "bi-x-circle-fill text-danger"} display-2"></i>
        <h2 class="h5 mt-3">${already ? "Already marked" : "Could not mark attendance"}</h2>
        <p class="text-muted" role="alert">${esc(friendlyError(err))}</p>
        ${already ? `<a class="btn btn-primary" href="#/dashboard">Back to dashboard</a>`
          : `<button class="btn btn-primary" data-action="start"><i class="bi bi-arrow-repeat me-1"></i>Try again</button>
             <button class="btn btn-outline-secondary ms-1" data-action="cancel">Cancel</button>`}
      </div>`;
  }

  // ---------- plumbing ----------
  async function teardown() {
    if (stopWatch) { stopWatch(); stopWatch = null; }
    if (scanner) { const s = scanner; scanner = null; await s.stop(); }
  }

  function startWatch() {
    if (stopWatch) stopWatch();
    locError = null;
    stopWatch = watchPosition(
      (fix) => { lastFix = fix; locError = null; renderLoc(); },
      async (err) => {
        locError = err;
        renderLoc();
        if (err.gpsCode === "denied" || err.gpsCode === "unsupported" || err.gpsCode === "insecure") {
          if (phase === "scanning") { await teardown(); renderIdle(err.message); }
        }
      }
    );
  }

  async function startScan() {
    if (busy || stopped) return;
    lastFix = null;
    renderScanning();
    startWatch();
    scanner = new QrScanner("reader");
    try {
      await scanner.start(onDecode);
    } catch (err) {
      await teardown();
      renderIdle(cameraErrorMessage(err));
    }
  }

  async function onDecode(text) {
    if (busy || stopped) return;
    if (!/^SA1\./.test(text)) {
      if (Date.now() - lastBadToast > 3000) {
        lastBadToast = Date.now();
        showToast("That is not an attendance QR code.", "warning");
      }
      return;
    }
    await submit(text);
  }

  async function submit(text) {
    if (busy) return;
    busy = true;
    try {
      if (scanner) { const s = scanner; scanner = null; await s.stop(); }
      renderVerifying();
      // Use the freshest reading from the live watch, or ask once more.
      let fix = lastFix && Date.now() - lastFix.timestamp < 30000 ? lastFix : null;
      if (!fix) fix = await getCurrentPosition();
      const res = await callFn("markAttendance", {
        qr: text, latitude: fix.latitude, longitude: fix.longitude, accuracy: fix.accuracy,
      });
      if (stopped) return;
      if (stopWatch) { stopWatch(); stopWatch = null; }
      renderSuccess(res);
    } catch (err) {
      if (!stopped) renderFailure(err);
    } finally {
      busy = false;
    }
  }

  // ---------- events ----------
  root.addEventListener("click", async (e) => {
    const act = e.target.closest("[data-action]")?.dataset.action;
    if (act === "start") startScan();
    if (act === "cancel") { await teardown(); renderIdle(); renderLoc(); }
  });
  root.addEventListener("submit", (e) => {
    if (e.target.id !== "manual") return;
    e.preventDefault();
    const text = e.target.elements.code.value.trim();
    if (!/^SA1\./.test(text)) return showToast("Enter the full code, starting with SA1.", "warning");
    submit(text);
  });

  renderLoc();
  renderIdle();

  return () => {
    stopped = true;
    teardown();
  };
}
