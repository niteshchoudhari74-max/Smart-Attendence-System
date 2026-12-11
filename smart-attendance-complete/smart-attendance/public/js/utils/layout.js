// Application shell shared by the Admin, Teacher and Student pages:
// responsive sidebar + top bar + <main id="view"> outlet.

import { esc } from "./ui.js";
import { logout } from "../auth/auth.js";

const ROLE_LABEL = { admin: "Administrator", teacher: "Teacher", student: "Student" };

/**
 * nav: [{ id, label, icon }]   (id matches a router route; icon is a Bootstrap Icons name)
 * Returns { outlet, setActive(id, title) }.
 */
export function mountShell({ session, nav }) {
  const name = session.profile?.fullName || session.user.email;
  const initials = name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

  document.getElementById("app").innerHTML = `
    <a class="skip-link" href="#view">Skip to content</a>
    <aside class="sidebar" id="sidebar" aria-label="Main navigation">
      <div class="sidebar-brand">
        <i class="bi bi-qr-code-scan" aria-hidden="true"></i>
        <span>SmartAttend</span>
      </div>
      <nav>
        <ul class="sidebar-nav list-unstyled mb-0">
          ${nav.map((n) => `
            <li><a href="#/${esc(n.id)}" class="sidebar-link" data-route="${esc(n.id)}">
              <i class="bi ${esc(n.icon)}" aria-hidden="true"></i><span>${esc(n.label)}</span></a></li>`).join("")}
        </ul>
      </nav>
      <div class="sidebar-footer">
        <button class="sidebar-link w-100 border-0 bg-transparent text-start" id="sidebar-logout">
          <i class="bi bi-box-arrow-left" aria-hidden="true"></i><span>Sign out</span>
        </button>
      </div>
    </aside>
    <div class="sidebar-backdrop" id="sidebar-backdrop"></div>

    <div class="main">
      <header class="topbar">
        <button class="btn btn-light d-lg-none" id="sidebar-toggle" aria-controls="sidebar" aria-expanded="false" aria-label="Open navigation">
          <i class="bi bi-list fs-5"></i>
        </button>
        <h1 class="topbar-title" id="page-title">Dashboard</h1>
        <div class="dropdown ms-auto">
          <button class="user-chip dropdown-toggle" data-bs-toggle="dropdown" aria-expanded="false">
            <span class="avatar" aria-hidden="true">${esc(initials)}</span>
            <span class="d-none d-sm-block text-start">
              <span class="d-block user-name">${esc(name)}</span>
              <span class="d-block user-role">${esc(ROLE_LABEL[session.role] || session.role)}</span>
            </span>
          </button>
          <ul class="dropdown-menu dropdown-menu-end shadow-sm">
            <li class="dropdown-header">${esc(session.user.email)}</li>
            <li><button class="dropdown-item" id="topbar-logout"><i class="bi bi-box-arrow-left me-2"></i>Sign out</button></li>
          </ul>
        </div>
      </header>
      <main id="view" class="content" tabindex="-1"></main>
    </div>`;

  // ----- sidebar open/close (mobile) -----
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");
  const toggle = document.getElementById("sidebar-toggle");
  const setOpen = (open) => {
    sidebar.classList.toggle("open", open);
    backdrop.classList.toggle("show", open);
    toggle.setAttribute("aria-expanded", String(open));
  };
  toggle.addEventListener("click", () => setOpen(!sidebar.classList.contains("open")));
  backdrop.addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
  sidebar.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });

  document.getElementById("sidebar-logout").addEventListener("click", logout);
  document.getElementById("topbar-logout").addEventListener("click", logout);

  return {
    outlet: document.getElementById("view"),
    setActive(id, route) {
      document.querySelectorAll(".sidebar-link[data-route]").forEach((a) => {
        const active = a.dataset.route === id;
        a.classList.toggle("active", active);
        if (active) a.setAttribute("aria-current", "page");
        else a.removeAttribute("aria-current");
      });
      const title = route?.title || "Dashboard";
      document.getElementById("page-title").textContent = title;
      document.title = `${title} · SmartAttend`;
    },
  };
}
