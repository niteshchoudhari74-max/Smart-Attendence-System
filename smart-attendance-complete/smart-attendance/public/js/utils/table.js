import { esc, emptyState } from "./ui.js";

/**
 * columns: [{ label, class?, render: (row) => htmlString }]   (render must escape user data)
 */
export function tableHtml(columns, rows, { emptyIcon = "bi-inbox", emptyTitle = "Nothing here yet", emptyText = "" } = {}) {
  if (!rows.length) return emptyState(emptyIcon, emptyTitle, emptyText);
  const head = columns.map((c) => `<th scope="col" class="${esc(c.class || "")}">${esc(c.label)}</th>`).join("");
  const body = rows.map((r) =>
    `<tr>${columns.map((c) => `<td class="${esc(c.class || "")}">${c.render(r)}</td>`).join("")}</tr>`).join("");
  return `<div class="table-responsive"><table class="table table-hover align-middle mb-0">
    <thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

/** Small icon button used in table action columns. */
export function actionBtn(action, id, icon, title, variant = "outline-secondary") {
  return `<button type="button" class="btn btn-sm btn-${variant}" data-action="${esc(action)}" data-id="${esc(id)}"
    title="${esc(title)}" aria-label="${esc(title)}"><i class="bi ${esc(icon)}" aria-hidden="true"></i></button>`;
}
