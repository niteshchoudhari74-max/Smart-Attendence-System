// Shared UI helpers: toasts, confirm dialogs, loaders, escaping, error messages.
// Requires Bootstrap's JS bundle to be loaded as a classic <script> (window.bootstrap).

/** Escape text for safe insertion into innerHTML. ALWAYS use for user data. */
export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

// ---------- Toasts ----------
function toastHost() {
  let host = document.getElementById("toast-host");
  if (!host) {
    host = document.createElement("div");
    host.id = "toast-host";
    host.className = "toast-container position-fixed top-0 end-0 p-3";
    host.style.zIndex = 2000;
    host.setAttribute("aria-live", "polite");
    host.setAttribute("aria-atomic", "true");
    document.body.appendChild(host);
  }
  return host;
}

const TOAST_ICONS = {
  success: "bi-check-circle-fill",
  danger: "bi-exclamation-octagon-fill",
  warning: "bi-exclamation-triangle-fill",
  info: "bi-info-circle-fill",
};

/** type: success | danger | warning | info */
export function showToast(message, type = "info", delay = 4500) {
  const el = document.createElement("div");
  el.className = `toast align-items-center text-bg-${type} border-0`;
  el.setAttribute("role", type === "danger" ? "alert" : "status");
  el.innerHTML = `
    <div class="d-flex">
      <div class="toast-body"><i class="bi ${TOAST_ICONS[type] || TOAST_ICONS.info} me-2"></i>${esc(message)}</div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
    </div>`;
  toastHost().appendChild(el);
  const t = new window.bootstrap.Toast(el, { delay });
  el.addEventListener("hidden.bs.toast", () => el.remove());
  t.show();
}

// ---------- Confirmation dialog ----------
/** Resolves true when confirmed, false otherwise. */
export function confirmDialog({
  title = "Are you sure?",
  message = "",
  confirmText = "Confirm",
  cancelText = "Cancel",
  variant = "primary",
} = {}) {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "modal fade";
    wrap.tabIndex = -1;
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h2 class="modal-title fs-5">${esc(title)}</h2>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <div class="modal-body">${esc(message)}</div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">${esc(cancelText)}</button>
            <button type="button" class="btn btn-${esc(variant)}" data-confirm>${esc(confirmText)}</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const modal = new window.bootstrap.Modal(wrap);
    let result = false;
    wrap.querySelector("[data-confirm]").addEventListener("click", () => {
      result = true;
      modal.hide();
    });
    wrap.addEventListener("hidden.bs.modal", () => {
      modal.dispose();
      wrap.remove();
      resolve(result);
    });
    modal.show();
  });
}

// ---------- Loaders ----------
/** Full-screen overlay loader. */
export const pageLoader = {
  show(text = "Loading…") {
    let el = document.getElementById("page-loader");
    if (!el) {
      el = document.createElement("div");
      el.id = "page-loader";
      el.className = "page-loader";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.innerHTML = `<div class="text-center"><div class="spinner-border text-primary" aria-hidden="true"></div><div class="mt-2 text-muted">${esc(text)}</div></div>`;
    el.hidden = false;
  },
  hide() {
    const el = document.getElementById("page-loader");
    if (el) el.hidden = true;
  },
};

/** Inline spinner block for a view container. */
export function spinnerHtml(text = "Loading…") {
  return `<div class="d-flex justify-content-center align-items-center py-5 text-muted" role="status">
    <div class="spinner-border spinner-border-sm me-2" aria-hidden="true"></div>${esc(text)}</div>`;
}

/** Disable a button + show spinner while an async action runs. */
export async function withButtonLoading(btn, fn) {
  if (!btn) return fn();
  const original = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Please wait…`;
  try {
    return await fn();
  } finally {
    btn.disabled = false;
    btn.innerHTML = original;
  }
}

// ---------- Errors ----------
const ERROR_MESSAGES = {
  "auth/invalid-credential": "Incorrect email or password.",
  "auth/invalid-email": "Please enter a valid email address.",
  "auth/user-disabled": "This account has been deactivated. Contact the administrator.",
  "auth/user-not-found": "Incorrect email or password.",
  "auth/wrong-password": "Incorrect email or password.",
  "auth/too-many-requests": "Too many attempts. Please wait a few minutes and try again.",
  "auth/network-request-failed": "Network error. Check your connection and try again.",
  "functions/unauthenticated": "Please sign in again.",
  "functions/permission-denied": "You do not have permission to do that.",
  "functions/resource-exhausted": "Too many requests. Please slow down.",
  "functions/unavailable": "The server is unavailable. Try again shortly.",
  "functions/internal": "Something went wrong on the server. Please try again.",
  "permission-denied": "You do not have permission to do that.",
  "unavailable": "The service is temporarily unavailable. Try again shortly.",
  "failed-precondition": "A required database index is missing or still building. See the browser console.",
};

/** Convert any thrown error into a safe, user-readable message. */
export function friendlyError(err) {
  if (!err) return "Something went wrong.";
  if (err.name === "GpsError" || err.name === "ValidationError") return err.message;
  const code = err.code || "";
  // Functions we wrote throw HttpsError with a safe, human message.
  const isOurs = code.startsWith("functions/") &&
    ["invalid-argument", "failed-precondition", "not-found", "already-exists", "permission-denied", "out-of-range", "deadline-exceeded"]
      .some((c) => code === `functions/${c}`);
  if (isOurs && err.message) return err.message;
  if (ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  console.error("[error]", err);
  return "Something went wrong. Please try again.";
}

// ---------- Misc ----------
export function statusBadge(status) {
  const map = {
    active: "success", present: "success", closed: "secondary",
    inactive: "secondary", pending: "warning", absent: "danger",
  };
  return `<span class="badge text-bg-${map[status] || "secondary"} text-capitalize">${esc(status)}</span>`;
}

export function emptyState(icon, title, text = "") {
  return `<div class="empty-state text-center py-5">
    <i class="bi ${esc(icon)} display-5 text-muted" aria-hidden="true"></i>
    <h3 class="h6 mt-3 mb-1">${esc(title)}</h3>
    <p class="text-muted small mb-0">${esc(text)}</p></div>`;
}

export function debounce(fn, ms = 250) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
