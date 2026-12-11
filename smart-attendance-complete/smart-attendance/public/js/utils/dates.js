// Date helpers. The college timezone is used for "date" strings so that a lecture
// at 11:30 PM IST is not split across two UTC days.

export const DEFAULT_TZ = "Asia/Kolkata";

/** Firestore Timestamp | Date | ms | ISO string → Date (or null). */
export function toDate(v) {
  if (!v) return null;
  if (typeof v.toDate === "function") return v.toDate();
  if (v instanceof Date) return v;
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

/** YYYY-MM-DD in the given timezone. */
export function dateStr(date = new Date(), tz = DEFAULT_TZ) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}

export function formatDate(v, tz = DEFAULT_TZ) {
  const d = toDate(v);
  return d ? new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "2-digit", month: "short", year: "numeric" }).format(d) : "—";
}

export function formatTime(v, tz = DEFAULT_TZ) {
  const d = toDate(v);
  return d ? new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: true }).format(d) : "—";
}

export function formatDateTime(v, tz = DEFAULT_TZ) {
  const d = toDate(v);
  return d ? `${formatDate(d, tz)}, ${formatTime(d, tz)}` : "—";
}

/** Add days to a YYYY-MM-DD string (pure calendar math, no timezone drift). */
export function addDays(ymd, n) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** Monday of the week containing the given YYYY-MM-DD. */
export function startOfWeek(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addDays(ymd, -((dow + 6) % 7));
}

export const startOfMonth = (ymd) => `${ymd.slice(0, 7)}-01`;

export function endOfMonth(ymd) {
  const [y, m] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function percent(part, total, digits = 1) {
  return total > 0 ? Math.round((part / total) * 10 ** (digits + 2)) / 10 ** digits : 0;
}
