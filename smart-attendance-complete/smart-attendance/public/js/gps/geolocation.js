// Browser geolocation wrapper + distance helper, shared by Admin (set college location)
// and Student (attendance check).
//
// IMPORTANT: browser GPS is reported by the device and can be faked (developer tools, mock-location
// apps, emulators). It is only ONE signal. Attendance is also protected by the rotating QR code,
// server-side time windows, class eligibility and one-record-per-session. The authoritative GPS
// check runs in the `markAttendance` Cloud Function, never in the browser.

export const GPS_DISCLAIMER =
  "Browser GPS can be faked, so it is not proof of physical presence on its own. It is combined " +
  "with a live rotating QR code, server-side validation and a stored audit record for each check-in.";

export class GpsError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "GpsError";
    this.gpsCode = code; // unsupported | insecure | denied | unavailable | timeout
  }
}

function toGpsError(err) {
  if (err.code === 1) {
    return new GpsError("denied",
      "Location permission was denied. Allow location access for this site in your browser settings, then try again.");
  }
  if (err.code === 3) {
    return new GpsError("timeout", "Getting your location took too long. Move near a window or outdoors and try again.");
  }
  return new GpsError("unavailable", "Your location is unavailable. Turn on location services / GPS and try again.");
}

const toFix = (p) => ({
  latitude: p.coords.latitude,
  longitude: p.coords.longitude,
  accuracy: p.coords.accuracy,
  timestamp: p.timestamp,
});

function support() {
  if (!("geolocation" in navigator)) return new GpsError("unsupported", "This browser does not support location services.");
  if (!window.isSecureContext) return new GpsError("insecure", "Location needs a secure (HTTPS) connection.");
  return null;
}

/** Resolve with { latitude, longitude, accuracy (m), timestamp } or reject with GpsError. */
export function getCurrentPosition({ timeout = 20000, highAccuracy = true } = {}) {
  return new Promise((resolve, reject) => {
    const problem = support();
    if (problem) return reject(problem);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(toFix(p)),
      (err) => reject(toGpsError(err)),
      { enableHighAccuracy: highAccuracy, timeout, maximumAge: 0 }
    );
  });
}

/**
 * Continuous updates (the fix keeps improving while GPS warms up).
 * Returns a function that stops watching.
 */
export function watchPosition(onFix, onError) {
  const problem = support();
  if (problem) { onError(problem); return () => {}; }
  const id = navigator.geolocation.watchPosition(
    (p) => onFix(toFix(p)),
    (err) => onError(toGpsError(err)),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 }
  );
  return () => navigator.geolocation.clearWatch(id);
}

const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in metres (same formula as the server). */
export function haversineMeters(lat1, lon1, lat2, lon2) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
