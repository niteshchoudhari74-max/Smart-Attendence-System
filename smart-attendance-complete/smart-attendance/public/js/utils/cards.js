import { esc } from "./ui.js";

/** tone: primary | success | danger | warning | info */
export function statCard({ icon, tone = "primary", label, value, sub = "" }) {
  return `<div class="col"><div class="card h-100"><div class="stat-card">
    <div class="stat-icon tone-${esc(tone)}"><i class="bi ${esc(icon)}" aria-hidden="true"></i></div>
    <div><div class="stat-value">${esc(value)}</div><div class="stat-label">${esc(label)}</div>
    ${sub ? `<div class="stat-label">${esc(sub)}</div>` : ""}</div></div></div></div>`;
}

export function cardHtml(title, body, { actions = "", bodyClass = "" } = {}) {
  return `<div class="card h-100"><div class="card-header d-flex align-items-center justify-content-between">
    <span>${esc(title)}</span>${actions}</div><div class="card-body ${bodyClass}">${body}</div></div>`;
}
