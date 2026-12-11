import { esc } from "../utils/ui.js";
import { cardHtml } from "../utils/cards.js";
import { loadClass } from "./data.js";

export async function renderProfile(outlet, ctx) {
  const p = ctx.session.profile;
  const cls = await loadClass(p.classId);
  const row = (label, value) => `<div class="row py-2 border-bottom"><div class="col-sm-4 text-muted small">${esc(label)}</div>
    <div class="col-sm-8">${value ? esc(value) : "—"}</div></div>`;
  outlet.innerHTML = `<div class="row justify-content-center"><div class="col-lg-7">${cardHtml("My profile", `
    ${row("Full name", p.fullName)}${row("Email", p.email)}${row("Enrollment number", p.enrollmentNo)}
    ${row("Roll number", p.rollNo)}${row("Class", cls?.name)}${row("Department", cls?.departmentName)}
    ${row("Phone", p.phone)}
    <p class="small text-muted mt-3 mb-0"><i class="bi bi-info-circle me-1"></i>To change these details, ask the administrator.</p>`)}</div></div>`;
}
