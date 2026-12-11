// Student entry point: guard → shell → router.
import { requireRole } from "../auth/guard.js";
import { mountShell } from "../utils/layout.js";
import { createRouter } from "../utils/router.js";
import { renderDashboard } from "./dashboard.js";
import { renderScanner } from "./scanner.js";
import { renderHistory } from "./history.js";
import { renderCalendarPage } from "./calendar.js";
import { renderProfile } from "./profile.js";

const session = await requireRole(["student"]);

const nav = [
  { id: "dashboard", label: "Dashboard", icon: "bi-speedometer2" },
  { id: "scan", label: "Scan QR", icon: "bi-qr-code-scan" },
  { id: "history", label: "History", icon: "bi-clock-history" },
  { id: "calendar", label: "Calendar", icon: "bi-calendar3" },
  { id: "profile", label: "Profile", icon: "bi-person-circle" },
];

const routes = {
  dashboard: { title: "Dashboard", render: renderDashboard },
  scan: { title: "Mark Attendance", render: renderScanner },
  history: { title: "Attendance History", render: renderHistory },
  calendar: { title: "Attendance Calendar", render: renderCalendarPage },
  profile: { title: "My Profile", render: renderProfile },
};

const shell = mountShell({ session, nav });
createRouter({
  routes,
  outlet: shell.outlet,
  defaultRoute: "dashboard",
  ctx: { session },
  onChange: (id, route) => shell.setActive(id, route),
}).start();
