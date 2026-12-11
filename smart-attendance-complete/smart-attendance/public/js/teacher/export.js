import { toCsv, downloadFile, slug } from "../utils/csv.js";
import { formatDateTime } from "../utils/dates.js";

const byName = (a, b) => (a.studentName || "").localeCompare(b.studentName || "");

/** Records for one session as a CSV download (present first, then absent). */
export function downloadSessionCsv(session, records, tz) {
  const rows = [...records].sort((a, b) =>
    (a.status === b.status ? byName(a, b) : a.status === "present" ? -1 : 1));
  const csv = toCsv([
    { label: "Date", value: () => session.date },
    { label: "Class", value: () => session.className },
    { label: "Subject", value: () => session.subjectName },
    { label: "Teacher", value: () => session.teacherName },
    { label: "Student", value: (r) => r.studentName },
    { label: "Enrollment no", value: (r) => r.enrollmentNo },
    { label: "Status", value: (r) => r.status },
    { label: "Marked at", value: (r) => (r.markedAt ? formatDateTime(r.markedAt, tz) : "") },
    { label: "Distance from college (m)", value: (r) => r.location?.distanceMeters ?? "" },
    { label: "GPS accuracy (m)", value: (r) => r.location?.accuracy ?? "" },
  ], rows);
  downloadFile(`attendance_${slug(session.subjectName)}_${slug(session.className)}_${session.date}.csv`, csv);
}
