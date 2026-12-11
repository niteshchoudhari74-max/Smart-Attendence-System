import { orderBy, limit } from "../firebase/fs.js";
import { esc, debounce } from "../utils/ui.js";
import { tableHtml } from "../utils/table.js";
import { formatDateTime } from "../utils/dates.js";
import { fetchList } from "./data.js";

const LABELS = {
  "user.create": "Created user",
  "user.update": "Updated user",
  "departments.create": "Created department",
  "departments.update": "Updated department",
  "classes.create": "Created class",
  "classes.update": "Updated class",
  "subjects.create": "Created subject",
  "subjects.update": "Updated subject",
  "assignments.create": "Created assignment",
  "assignments.update": "Updated assignment",
  "settings.create": "Saved settings",
  "settings.update": "Updated settings",
};

export const actionLabel = (a) => LABELS[a] || a;

/** One-line, plain-text description of an audit entry (escape before inserting into HTML). */
export function describeAudit(log) {
  const d = log.details || {};
  if (log.action?.startsWith("user.")) {
    const changed = Array.isArray(d.changed) && d.changed.length ? ` — changed ${d.changed.join(", ")}` : "";
    return `${d.email || log.targetId}${d.role ? ` (${d.role})` : ""}${changed}`;
  }
  const keys = d.changes ? Object.keys(d.changes) : [];
  const name = d.label || (log.targetType === "settings" ? "College settings" : log.targetId);
  return keys.length ? `${name} — changed ${keys.join(", ")}` : String(name);
}

export async function renderAudit(outlet) {
  const logs = await fetchList("auditLogs", orderBy("createdAt", "desc"), limit(200));
  outlet.innerHTML = `
    <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
      <input type="search" class="form-control" style="max-width:320px" id="q" placeholder="Search the latest 200 entries…" aria-label="Search audit log">
      <span class="text-muted small ms-auto">Entries are written by the server and cannot be edited.</span>
    </div>
    <div class="card" id="tbl"></div>`;
  const tbl = outlet.querySelector("#tbl");
  const draw = (q = "") => {
    const needle = q.trim().toLowerCase();
    const rows = logs.filter((l) => !needle ||
      `${l.actorName} ${actionLabel(l.action)} ${describeAudit(l)}`.toLowerCase().includes(needle));
    tbl.innerHTML = tableHtml([
      { label: "When", class: "text-nowrap", render: (l) => esc(formatDateTime(l.createdAt)) },
      { label: "Admin", render: (l) => esc(l.actorName || l.actorId) },
      { label: "Action", render: (l) => `<span class="badge text-bg-light border">${esc(actionLabel(l.action))}</span>` },
      { label: "Details", render: (l) => esc(describeAudit(l)) },
    ], rows, { emptyIcon: "bi-shield-check", emptyTitle: "No audit entries", emptyText: "Administrative changes will appear here." });
  };
  draw();
  outlet.querySelector("#q").addEventListener("input", debounce((e) => draw(e.target.value), 150));
}
