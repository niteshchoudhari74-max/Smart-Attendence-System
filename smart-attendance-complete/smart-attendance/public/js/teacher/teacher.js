// Teacher entry point: guard → shell → router.
import { requireRole } from "../auth/guard.js";
import { mountShell } from "../utils/layout.js";
import { createRouter } from "../utils/router.js";
import { renderDashboard } from "./dashboard.js";
import { renderNewSession } from "./new-session.js";
import { renderSession } from "./live.js";
import { renderHistory } from "./history.js";
import { renderReports } from "../reports/view.js";

const session = await requireRole(["teacher"]);

const nav = [
  { id: "dashboard", label: "Dashboard", icon: "bi-speedometer2" },
  { id: "new", label: "New session", icon: "bi-qr-code" },
  { id: "history", label: "History", icon: "bi-clock-history" },
  { id: "reports", label: "Reports", icon: "bi-file-earmark-bar-graph" },
];

const routes = {
  dashboard: { title: "Dashboard", render: renderDashboard },
  new: { title: "New Session", render: renderNewSession },
  session: { title: "Attendance Session", render: renderSession },
  history: { title: "Session History", render: renderHistory },
  reports: { title: "Reports", render: renderReports },
};

const shell = mountShell({ session, nav });
const ctx = { session };
const router = createRouter({
  routes,
  outlet: shell.outlet,
  defaultRoute: "dashboard",
  ctx,
  onChange: (id, route) => shell.setActive(id === "session" ? "new" : id, route),
});
ctx.navigate = router.navigate; // e.g. ctx.navigate("session/<id>")
router.start();
