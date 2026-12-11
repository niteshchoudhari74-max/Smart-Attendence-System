import { callFn } from "../firebase/firebase-init.js";
import { esc, showToast, friendlyError, withButtonLoading, emptyState } from "../utils/ui.js";
import { loadMyAssignments, loadSettings } from "./data.js";

export async function renderNewSession(outlet, ctx, params) {
  const [assignments, settings] = await Promise.all([loadMyAssignments(), loadSettings()]);
  if (!assignments.length) {
    outlet.innerHTML = `<div class="card card-body">${emptyState("bi-diagram-3", "No classes assigned yet",
      "Ask the administrator to assign you to a class and subject before starting a session.")}</div>`;
    return;
  }
  const minutesDefault = settings?.defaultSessionMinutes ?? 10;
  const preselect = params[0];

  outlet.innerHTML = `
    <div id="root" class="row justify-content-center"><div class="col-lg-7 col-xl-6">
      ${settings ? "" : `<div class="alert alert-warning"><i class="bi bi-geo-alt me-2"></i>The college location is not configured yet — students will be unable to mark attendance until the administrator saves it.</div>`}
      <form class="card" id="form" novalidate>
        <div class="card-header">New attendance session</div>
        <div class="card-body">
          <div class="alert alert-danger" id="err" role="alert" hidden></div>
          <div class="mb-3"><label class="form-label" for="assignmentId">Class and subject</label>
            <select class="form-select" id="assignmentId" name="assignmentId" required>
              ${assignments.map((a) => `<option value="${esc(a.id)}"${a.id === preselect ? " selected" : ""}>${esc(a.className)} — ${esc(a.subjectName)}</option>`).join("")}
            </select></div>
          <div class="mb-2"><label class="form-label" for="minutes">Session length (minutes)</label>
            <input class="form-control" type="number" id="minutes" name="minutes" min="1" max="240" step="1" value="${esc(minutesDefault)}" required>
            <div class="form-text">The QR code stops working and the session closes automatically after this time. You can also close it yourself.</div></div>
          <div class="d-flex flex-wrap gap-2 mb-3" role="group" aria-label="Quick durations">
            ${[5, 10, 15, 30, 45, 60].map((m) => `<button type="button" class="btn btn-sm btn-outline-secondary" data-min="${m}">${m} min</button>`).join("")}
          </div>
          <ul class="small text-muted ps-3 mb-0">
            <li>The QR code changes every ${esc(settings?.qrWindowSeconds ?? 30)} seconds, so a photo of it stops working quickly.</li>
            <li>Students must be signed in, in this class, and within ${esc(settings?.radiusMeters ?? "—")} m of the college.</li>
          </ul>
        </div>
        <div class="card-footer text-end"><button class="btn btn-primary" type="submit"><i class="bi bi-qr-code me-1"></i>Start session</button></div>
      </form>
    </div></div>`;

  const root = outlet.querySelector("#root");
  const form = root.querySelector("#form");
  const err = root.querySelector("#err");

  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-min]");
    if (b) form.elements.minutes.value = b.dataset.min;
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.hidden = true;
    const minutes = Number(form.elements.minutes.value);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 240) {
      err.textContent = "Session length must be between 1 and 240 minutes.";
      err.hidden = false;
      return;
    }
    try {
      const res = await withButtonLoading(form.querySelector("[type=submit]"),
        () => callFn("createSession", { assignmentId: form.elements.assignmentId.value, minutes }));
      showToast("Session started.", "success");
      ctx.navigate(`session/${res.sessionId}`);
    } catch (ex) {
      err.textContent = friendlyError(ex);
      err.hidden = false;
    }
  });
}
