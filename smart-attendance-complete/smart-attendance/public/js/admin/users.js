// Students and Teachers management (one factory, two instances).
// All writes go through the adminCreateUser / adminUpdateUser Cloud Functions — the browser
// can never write the `users` collection or set roles/claims directly.
import { callFn } from "../firebase/firebase-init.js";
import { esc, showToast, confirmDialog, statusBadge, friendlyError, debounce } from "../utils/ui.js";
import { tableHtml, actionBtn } from "../utils/table.js";
import { formModal } from "../utils/modal.js";
import { isEmail, isPhone, isEnrollment, passwordProblem } from "../utils/validators.js";
import { loadUsers, loadClasses, loadDepartments, selectOptions, cascade } from "./data.js";

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "pending", label: "Pending approval" },
  { value: "inactive", label: "Inactive" },
];

export function usersView(role) {
  const isStudent = role === "student";
  const label = isStudent ? "Student" : "Teacher";

  return async function render(outlet) {
    let [users, classes, departments] = await Promise.all([loadUsers(role), loadClasses(), loadDepartments()]);
    const state = { q: "", status: "all" };

    outlet.innerHTML = `
      <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
        <input type="search" class="form-control" style="max-width:300px" id="q" placeholder="Search name, email, ID…" aria-label="Search ${label.toLowerCase()}s">
        <select class="form-select" style="max-width:190px" id="st" aria-label="Filter by status">
          <option value="all">All statuses</option><option value="active">Active</option>
          <option value="pending">Pending approval</option><option value="inactive">Inactive</option>
        </select>
        <span class="text-muted small" id="count"></span>
        <button class="btn btn-primary ms-auto" data-action="add"><i class="bi bi-plus-lg me-1"></i>Add ${label.toLowerCase()}</button>
      </div>
      <div class="card" id="tbl"></div>`;
    const tbl = outlet.querySelector("#tbl");
    const countEl = outlet.querySelector("#count");

    const className = (id) => classes.find((c) => c.id === id)?.name || "—";
    const deptName = (id) => departments.find((d) => d.id === id)?.name || "—";

    const columns = [
      { label: "Name", render: (u) => `<div class="fw-semibold">${esc(u.fullName)}</div><div class="small text-muted">${esc(u.email)}</div>` },
      isStudent
        ? { label: "Enrollment", render: (u) => esc(u.enrollmentNo || "—") }
        : { label: "Employee ID", render: (u) => esc(u.employeeId || "—") },
      isStudent
        ? { label: "Class", render: (u) => esc(className(u.classId)) }
        : { label: "Department", render: (u) => esc(deptName(u.departmentId)) },
      { label: "Status", render: (u) => statusBadge(u.status) },
      { label: "Actions", class: "text-end text-nowrap", render: (u) => [
        u.status === "pending" ? actionBtn("approve", u.id, "bi-check2-circle", "Review and approve", "success") : "",
        actionBtn("edit", u.id, "bi-pencil", "Edit"),
        u.status === "inactive"
          ? actionBtn("toggle", u.id, "bi-person-check", "Activate", "outline-success")
          : actionBtn("toggle", u.id, "bi-person-slash", "Deactivate", "outline-danger"),
      ].join(" ") },
    ];

    function draw() {
      const needle = state.q.trim().toLowerCase();
      const rows = users.filter((u) =>
        (state.status === "all" || u.status === state.status) &&
        (!needle || `${u.fullName} ${u.email} ${u.enrollmentNo || ""} ${u.employeeId || ""}`.toLowerCase().includes(needle)));
      countEl.textContent = `${rows.length} of ${users.length}`;
      tbl.innerHTML = tableHtml(columns, rows, {
        emptyIcon: isStudent ? "bi-mortarboard" : "bi-person-workspace",
        emptyTitle: users.length ? "No matches" : `No ${label.toLowerCase()}s yet`,
        emptyText: users.length ? "Try a different search or filter." : `Use “Add ${label.toLowerCase()}” to create the first one.`,
      });
    }

    const fieldsFor = (editing) => {
      const f = [
        { name: "fullName", label: "Full name", required: true, maxLength: 100, col: 6,
          validate: (v) => (v.length >= 2 ? "" : "Enter the full name.") },
        { name: "email", label: "Email", type: "email", required: true, maxLength: 254, col: 6, readonly: editing,
          validate: (v) => (isEmail(v) ? "" : "Enter a valid email address.") },
      ];
      if (isStudent) {
        f.push(
          { name: "enrollmentNo", label: "Enrollment number", required: true, maxLength: 30, col: 6,
            validate: (v) => (isEnrollment(v) ? "" : "Use 3–30 letters, numbers, / _ -") },
          { name: "rollNo", label: "Roll number", maxLength: 20, col: 6 },
          { name: "classId", label: "Class", type: "select", required: !editing, col: 6,
            options: selectOptions(classes.filter((c) => c.active), (c) => c.name),
            help: "Required before a student can be activated." },
        );
      } else {
        f.push(
          { name: "employeeId", label: "Employee ID", maxLength: 30, col: 6 },
          { name: "departmentId", label: "Department", type: "select", col: 6,
            options: selectOptions(departments.filter((d) => d.active)) },
        );
      }
      f.push({ name: "phone", label: "Phone", type: "tel", maxLength: 20, col: 6,
        validate: (v) => (isPhone(v) ? "" : "Enter a valid phone number.") });
      if (editing) {
        f.push(
          { name: "status", label: "Status", type: "select", required: true, options: STATUS_OPTIONS, col: 6 },
          { name: "newPassword", label: "New password", type: "password", col: 12,
            help: "Leave blank to keep the current password.", validate: passwordProblem },
        );
      } else {
        f.push({ name: "password", label: "Temporary password", type: "password", required: true, col: 6,
          help: "At least 8 characters with a letter and a number.", validate: passwordProblem });
      }
      return f;
    };

    const departmentFor = (v) => (isStudent ? classes.find((c) => c.id === v.classId)?.departmentId || "" : v.departmentId || "");

    async function openForm(user, { approve = false } = {}) {
      const editing = !!user;
      const saved = await formModal({
        title: editing ? `${approve ? "Approve" : "Edit"} ${label.toLowerCase()}` : `Add ${label.toLowerCase()}`,
        fields: fieldsFor(editing),
        values: editing ? { ...user, status: approve ? "active" : user.status } : {},
        submitText: editing ? "Save changes" : `Create ${label.toLowerCase()}`,
        onSubmit: async (v) => {
          if (!editing) {
            await callFn("adminCreateUser", { ...v, role, departmentId: departmentFor(v) });
          } else {
            const payload = {
              uid: user.id, fullName: v.fullName, phone: v.phone, status: v.status,
              departmentId: departmentFor(v), newPassword: v.newPassword || "",
            };
            if (isStudent) Object.assign(payload, { enrollmentNo: v.enrollmentNo, rollNo: v.rollNo, classId: v.classId });
            else payload.employeeId = v.employeeId;
            await callFn("adminUpdateUser", payload);
            if (!isStudent && v.fullName !== user.fullName) {
              await cascade("assignments", "teacherId", user.id, { teacherName: v.fullName });
            }
          }
        },
      });
      if (saved) {
        showToast(editing ? `${label} updated.` : `${label} created.`, "success");
        users = await loadUsers(role);
        draw();
      }
    }

    const onClick = async (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const user = users.find((u) => u.id === btn.dataset.id);
      if (btn.dataset.action === "add") return openForm(null);
      if (!user) return;
      if (btn.dataset.action === "edit") return openForm(user);
      if (btn.dataset.action === "approve") return openForm(user, { approve: true });
      if (btn.dataset.action === "toggle") {
        const next = user.status === "inactive" ? "active" : "inactive";
        const ok = await confirmDialog({
          title: `${next === "active" ? "Activate" : "Deactivate"} ${user.fullName}?`,
          message: next === "inactive"
            ? "They will be signed out and will not be able to sign in or mark attendance. Their records are kept."
            : "They will be able to sign in again.",
          confirmText: next === "active" ? "Activate" : "Deactivate",
          variant: next === "active" ? "success" : "danger",
        });
        if (!ok) return;
        try {
          await callFn("adminUpdateUser", { uid: user.id, status: next });
          showToast(`${user.fullName} is now ${next}.`, "success");
          users = await loadUsers(role);
          draw();
        } catch (err) {
          showToast(friendlyError(err), "danger");
        }
      }
    };
    outlet.addEventListener("click", onClick);
    outlet.querySelector("#q").addEventListener("input", debounce((e) => { state.q = e.target.value; draw(); }, 150));
    outlet.querySelector("#st").addEventListener("change", (e) => { state.status = e.target.value; draw(); });
    draw();
    return () => outlet.removeEventListener("click", onClick);
  };
}
