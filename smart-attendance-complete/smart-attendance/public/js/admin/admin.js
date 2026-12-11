// Admin entry point: guard → shell → router.
import { requireRole } from "../auth/guard.js";
import { mountShell } from "../utils/layout.js";
import { createRouter } from "../utils/router.js";
import { renderDashboard } from "./dashboard.js";
import { usersView } from "./users.js";
import { departmentsView, classesView, subjectsView } from "./masterdata.js";
import { renderAssignments } from "./assignments.js";
import { renderAttendance } from "./attendance.js";
import { renderAudit } from "./audit.js";
import { renderSettings } from "./settings.js";
import { renderReports } from "../reports/view.js";

const session = await requireRole(["admin"]);

const nav = [
  { id: "dashboard", label: "Dashboard", icon: "bi-speedometer2" },
  { id: "students", label: "Students", icon: "bi-mortarboard" },
  { id: "teachers", label: "Teachers", icon: "bi-person-workspace" },
  { id: "departments", label: "Departments", icon: "bi-building" },
  { id: "classes", label: "Classes", icon: "bi-collection" },
  { id: "subjects", label: "Subjects", icon: "bi-journal-bookmark" },
  { id: "assignments", label: "Assignments", icon: "bi-diagram-3" },
  { id: "attendance", label: "Attendance", icon: "bi-calendar-check" },
  { id: "reports", label: "Reports", icon: "bi-file-earmark-bar-graph" },
  { id: "audit", label: "Audit log", icon: "bi-shield-check" },
  { id: "settings", label: "Settings", icon: "bi-gear" },
];

const routes = {
  dashboard: { title: "Dashboard", render: renderDashboard },
  students: { title: "Students", render: usersView("student") },
  teachers: { title: "Teachers", render: usersView("teacher") },
  departments: { title: "Departments", render: departmentsView },
  classes: { title: "Classes", render: classesView },
  subjects: { title: "Subjects", render: subjectsView },
  assignments: { title: "Teacher Assignments", render: renderAssignments },
  attendance: { title: "Attendance Records", render: renderAttendance },
  reports: { title: "Reports", render: renderReports },
  audit: { title: "Audit Log", render: renderAudit },
  settings: { title: "System Settings", render: renderSettings },
};

const shell = mountShell({ session, nav });
createRouter({
  routes,
  outlet: shell.outlet,
  defaultRoute: "dashboard",
  ctx: { session },
  onChange: (id, route) => shell.setActive(id, route),
}).start();
