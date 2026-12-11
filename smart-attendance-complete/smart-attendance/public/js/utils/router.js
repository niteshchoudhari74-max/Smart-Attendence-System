// Tiny hash router: "#/students", "#/reports/daily". Each route renders into the outlet
// and may return a cleanup function (e.g. to unsubscribe Firestore listeners).

import { esc, showToast, friendlyError, spinnerHtml } from "./ui.js";

/**
 * routes: { [id]: { title: string, render: async (outlet, ctx, params) => cleanup? } }
 * Returns { start(), navigate(id) }.
 */
export function createRouter({ routes, outlet, defaultRoute, ctx = {}, onChange = () => {} }) {
  let cleanup = null;
  let token = 0; // guards against out-of-order async renders

  function parse() {
    const raw = window.location.hash.replace(/^#\/?/, "");
    const [id, ...params] = raw.split("/").filter(Boolean).map(decodeURIComponent);
    return { id: Object.hasOwn(routes, id) ? id : defaultRoute, params };
  }

  async function render() {
    const { id, params } = parse();
    const my = ++token;
    if (typeof cleanup === "function") {
      try { cleanup(); } catch (e) { console.error(e); }
    }
    cleanup = null;

    onChange(id, routes[id]);
    outlet.innerHTML = spinnerHtml();
    outlet.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });

    try {
      const result = await routes[id].render(outlet, ctx, params);
      if (my !== token) {
        if (typeof result === "function") result(); // route changed while loading
        return;
      }
      cleanup = typeof result === "function" ? result : null;
    } catch (err) {
      if (my !== token) return;
      console.error(err);
      outlet.innerHTML = `<div class="alert alert-danger" role="alert">
        <i class="bi bi-exclamation-octagon me-2"></i>${esc(friendlyError(err))}</div>`;
      showToast(friendlyError(err), "danger");
    }
  }

  return {
    start() {
      window.addEventListener("hashchange", render);
      if (!window.location.hash) window.location.hash = `#/${defaultRoute}`;
      else render();
    },
    navigate(id) {
      window.location.hash = `#/${id}`;
    },
  };
}
