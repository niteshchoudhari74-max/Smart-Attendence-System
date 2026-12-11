// College GPS location, allowed radius, and attendance-session defaults.
import { doc, setDoc } from "../firebase/fs.js";
import { db } from "../firebase/firebase-init.js";
import { esc, showToast, friendlyError, withButtonLoading } from "../utils/ui.js";
import { validateForm, required, cleanText } from "../utils/validators.js";
import { getCurrentPosition, GPS_DISCLAIMER } from "../gps/geolocation.js";
import { DEFAULT_TZ } from "../utils/dates.js";
import { loadSettings, stamp } from "./data.js";

const DEFAULTS = {
  name: "", latitude: "", longitude: "", radiusMeters: 200, maxAccuracyMeters: 100,
  defaultSessionMinutes: 10, qrWindowSeconds: 30, timezone: DEFAULT_TZ,
};

// Same bounds the Firestore rules enforce.
const range = (label, min, max) => (v) => {
  const n = Number(v);
  if (v === "" || !Number.isFinite(n)) return `${label} is required.`;
  return n < min || n > max ? `${label} must be between ${min} and ${max}.` : "";
};
const validTz = (v) => {
  try { new Intl.DateTimeFormat("en-US", { timeZone: v }); return ""; } catch { return "Enter a valid IANA timezone, e.g. Asia/Kolkata."; }
};

export async function renderSettings(outlet) {
  const saved = await loadSettings();
  const s = { ...DEFAULTS, ...(saved || {}) };

  const num = (id, label, value, attrs, help = "") => `
    <div class="col-md-6"><label class="form-label" for="${id}">${label}</label>
      <input class="form-control" type="number" inputmode="decimal" id="${id}" name="${id}" value="${esc(value)}" ${attrs} required>
      ${help ? `<div class="form-text">${help}</div>` : ""}</div>`;

  outlet.innerHTML = `
    ${saved ? "" : `<div class="alert alert-warning"><i class="bi bi-geo-alt me-2"></i>
      Location is not configured yet. Students cannot mark attendance until you save these settings.</div>`}
    <div class="row g-3">
      <div class="col-lg-8">
        <form class="card" id="form" novalidate>
          <div class="card-header">College location &amp; attendance rules</div>
          <div class="card-body"><div class="row g-3">
            <div class="col-12"><label class="form-label" for="name">College name</label>
              <input class="form-control" id="name" name="name" maxlength="100" value="${esc(s.name)}" required></div>
            ${num("latitude", "Latitude", s.latitude, 'step="any" min="-90" max="90"', "Decimal degrees, e.g. 18.5204")}
            ${num("longitude", "Longitude", s.longitude, 'step="any" min="-180" max="180"', "Decimal degrees, e.g. 73.8567")}
            <div class="col-12 d-flex flex-wrap gap-2">
              <button type="button" class="btn btn-outline-primary btn-sm" id="locate"><i class="bi bi-crosshair me-1"></i>Use my current location</button>
              <a class="btn btn-outline-secondary btn-sm" id="maplink" target="_blank" rel="noopener noreferrer" hidden><i class="bi bi-map me-1"></i>Check on map</a>
              <span class="small text-muted align-self-center" id="locate-note"></span>
            </div>
            ${num("radiusMeters", "Allowed radius (metres)", s.radiusMeters, 'min="20" max="5000" step="1"', "Students farther than this from the point are rejected (20–5000).")}
            ${num("maxAccuracyMeters", "Max GPS accuracy (metres)", s.maxAccuracyMeters, 'min="10" max="1000" step="1"', "Readings less precise than this are rejected (10–1000).")}
            ${num("defaultSessionMinutes", "Default session length (minutes)", s.defaultSessionMinutes, 'min="1" max="240" step="1"', "Teachers can override per session (1–240).")}
            ${num("qrWindowSeconds", "QR refresh interval (seconds)", s.qrWindowSeconds, 'min="10" max="120" step="1"', "How often the QR code changes (10–120). Applies to new sessions.")}
            <div class="col-12"><label class="form-label" for="timezone">Timezone</label>
              <input class="form-control" id="timezone" name="timezone" value="${esc(s.timezone)}" required>
              <div class="form-text">IANA name used to decide which calendar day a lecture belongs to.</div></div>
          </div></div>
          <div class="card-footer text-end"><button class="btn btn-primary" type="submit"><i class="bi bi-save me-1"></i>Save settings</button></div>
        </form>
      </div>
      <div class="col-lg-4">
        <div class="card"><div class="card-header">How GPS verification works</div><div class="card-body small">
          <p>When a student scans the QR code, their browser sends its GPS position to the server, which measures the distance to the point above and rejects the check-in if it is outside the radius or too imprecise.</p>
          <p class="mb-2"><strong>Limitation:</strong> ${esc(GPS_DISCLAIMER)}</p>
          <p class="mb-0 text-muted">Tip: stand in the middle of the campus, press “Use my current location”, then choose a radius that covers every lecture building (indoor GPS is often 20–50 m off).</p>
        </div></div>
      </div>
    </div>`;

  const form = outlet.querySelector("#form");
  const mapLink = outlet.querySelector("#maplink");
  const note = outlet.querySelector("#locate-note");

  function updateMapLink() {
    const lat = Number(form.elements.latitude.value), lon = Number(form.elements.longitude.value);
    const ok = form.elements.latitude.value !== "" && form.elements.longitude.value !== "" &&
      Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
    mapLink.hidden = !ok;
    if (ok) mapLink.href = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;
  }
  form.elements.latitude.addEventListener("input", updateMapLink);
  form.elements.longitude.addEventListener("input", updateMapLink);
  updateMapLink();

  outlet.querySelector("#locate").addEventListener("click", async (e) => {
    note.textContent = "";
    try {
      const pos = await withButtonLoading(e.currentTarget, () => getCurrentPosition());
      form.elements.latitude.value = pos.latitude.toFixed(6);
      form.elements.longitude.value = pos.longitude.toFixed(6);
      updateMapLink();
      note.textContent = `Filled from this device (±${Math.round(pos.accuracy)} m).`;
    } catch (err) {
      showToast(friendlyError(err), "warning");
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = validateForm(form, {
      name: required("College name"),
      latitude: range("Latitude", -90, 90),
      longitude: range("Longitude", -180, 180),
      radiusMeters: range("Radius", 20, 5000),
      maxAccuracyMeters: range("Max accuracy", 10, 1000),
      defaultSessionMinutes: range("Session length", 1, 240),
      qrWindowSeconds: range("QR interval", 10, 120),
      timezone: (x) => (x.trim() ? validTz(x.trim()) : "Timezone is required."),
    });
    if (!v) return;
    try {
      await withButtonLoading(form.querySelector("[type=submit]"), () => setDoc(doc(db, "settings", "college"), {
        name: cleanText(v.name, 100),
        latitude: Number(v.latitude),
        longitude: Number(v.longitude),
        radiusMeters: Math.round(Number(v.radiusMeters)),
        maxAccuracyMeters: Math.round(Number(v.maxAccuracyMeters)),
        defaultSessionMinutes: Math.round(Number(v.defaultSessionMinutes)),
        qrWindowSeconds: Math.round(Number(v.qrWindowSeconds)),
        timezone: v.timezone.trim(),
        ...stamp(),
      }));
      showToast("Settings saved.", "success");
    } catch (err) {
      showToast(friendlyError(err), "danger");
    }
  });
}
