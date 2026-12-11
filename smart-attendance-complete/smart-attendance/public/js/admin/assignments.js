// Assign teachers to (class, subject) pairs. Document id = `${classId}_${subjectId}`,
// which the Firestore rules enforce, so a pair can only ever have one teacher.
import { doc, setDoc } from "../firebase/fs.js";
import { db } from "../firebase/firebase-init.js";
import { esc, showToast, confirmDialog, statusBadge, friendlyError, debounce } from "../utils/ui.js";
import { tableHtml, actionBtn } from "../utils/table.js";
import { formModal } from "../utils/modal.js";
import { loadAssignments, loadClasses, loadSubjects, loadUsers, selectOptions, stamp } from "./data.js";

export async function renderAssignments(outlet) {
  const [classes, subjects, teachers] = await Promise.all([
    loadClasses(), loadSubjects(), loadUsers("teacher"),
  ]);
  let rows = await loadAssignments();
  const activeClasses = classes.filter((c) => c.active);
  const activeSubjects = subjects.filter((s) => s.active);
  const activeTeachers = teachers.filter((t) => t.status === "active");
  const state = { q: "" };

  const missing = [
    !activeClasses.length && "an active class",
    !activeSubjects.length && "an active subject",
    !activeTeachers.length && "an active teacher",
  ].filter(Boolean);

  outlet.innerHTML = `
    ${missing.length ? `<div class="alert alert-info"><i class="bi bi-info-circle me-2"></i>
      Before assigning, create ${esc(missing.join(", "))}.</div>` : ""}
    <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
      <input type="search" class="form-control" style="max-width:300px" id="q" placeholder="Search class, subject, teacher…" aria-label="Search assignments">
      <button class="btn btn-primary ms-auto" data-action="add" ${missing.length ? "disabled" : ""}>
        <i class="bi bi-plus-lg me-1"></i>New assignment</button>
    </div>
    <div class="card" id="tbl"></div>`;
  const tbl = outlet.querySelector("#tbl");

  const columns = [
    { label: "Class", render: (r) => `<span class="fw-semibold">${esc(r.className)}</span>` },
    { label: "Subject", render: (r) => esc(r.subjectName) },
    { label: "Teacher", render: (r) => esc(r.teacherName) },
    { label: "Status", render: (r) => statusBadge(r.active ? "active" : "inactive") },
    { label: "Actions", class: "text-end text-nowrap", render: (r) => [
      actionBtn("edit", r.id, "bi-arrow-left-right", "Reassign teacher"),
      r.active
        ? actionBtn("toggle", r.id, "bi-x-circle", "Unassign", "outline-danger")
        : actionBtn("toggle", r.id, "bi-arrow-counterclockwise", "Reactivate", "outline-success"),
    ].join(" ") },
  ];

  function draw() {
    const needle = state.q.trim().toLowerCase();
    const list = rows.filter((r) => !needle || `${r.className} ${r.subjectName} ${r.teacherName}`.toLowerCase().includes(needle));
    tbl.innerHTML = tableHtml(columns, list, {
      emptyIcon: "bi-diagram-3",
      emptyTitle: rows.length ? "No matches" : "No assignments yet",
      emptyText: rows.length ? "Try a different search." : "Assign a teacher to a class and subject so they can start sessions.",
    });
  }

  async function save({ classId, subjectId, teacherId }) {
    const cls = classes.find((c) => c.id === classId);
    const sub = subjects.find((s) => s.id === subjectId);
    const tea = teachers.find((t) => t.id === teacherId);
    await setDoc(doc(db, "assignments", `${classId}_${subjectId}`), {
      classId, className: cls.name, subjectId, subjectName: sub.name,
      teacherId, teacherName: tea.fullName, active: true, ...stamp(),
    });
  }

  async function openForm(row) {
    const saved = await formModal({
      title: row ? "Reassign teacher" : "New assignment",
      fields: [
        { name: "classId", label: "Class", type: "select", required: true, readonly: !!row,
          options: selectOptions(row ? classes : activeClasses) },
        { name: "subjectId", label: "Subject", type: "select", required: true, readonly: !!row,
          options: selectOptions(row ? subjects : activeSubjects, (s) => `${s.name} (${s.code})`) },
        { name: "teacherId", label: "Teacher", type: "select", required: true,
          options: selectOptions(activeTeachers, (t) => t.fullName) },
      ],
      values: row || {},
      submitText: row ? "Reassign" : "Assign",
      onSubmit: async (v) => {
        const existing = rows.find((r) => r.id === `${v.classId}_${v.subjectId}`);
        if (!row && existing?.active) {
          throw Object.assign(new Error("That class and subject already has a teacher. Use “Reassign” on the existing row."),
            { name: "ValidationError" });
        }
        await save(v);
      },
    });
    if (saved) {
      showToast("Assignment saved.", "success");
      rows = await loadAssignments();
      draw();
    }
  }

  const onClick = async (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    if (btn.dataset.action === "add") return openForm(null);
    const row = rows.find((r) => r.id === btn.dataset.id);
    if (!row) return;
    if (btn.dataset.action === "edit") return openForm(row);
    if (btn.dataset.action === "toggle") {
      const next = !row.active;
      const ok = await confirmDialog({
        title: `${next ? "Reactivate" : "Unassign"} ${row.teacherName}?`,
        message: next ? `${row.teacherName} will be able to start sessions for ${row.className} · ${row.subjectName} again.`
          : `${row.teacherName} will no longer be able to start sessions for ${row.className} · ${row.subjectName}. Past records are kept.`,
        confirmText: next ? "Reactivate" : "Unassign",
        variant: next ? "success" : "danger",
      });
      if (!ok) return;
      try {
        await setDoc(doc(db, "assignments", row.id), {
          classId: row.classId, className: row.className, subjectId: row.subjectId, subjectName: row.subjectName,
          teacherId: row.teacherId, teacherName: row.teacherName, active: next, ...stamp(),
        });
        rows = await loadAssignments();
        draw();
        showToast(next ? "Assignment reactivated." : "Teacher unassigned.", "success");
      } catch (err) {
        showToast(friendlyError(err), "danger");
      }
    }
  };
  outlet.addEventListener("click", onClick);
  outlet.querySelector("#q").addEventListener("input", debounce((e) => { state.q = e.target.value; draw(); }, 150));
  draw();
  return () => outlet.removeEventListener("click", onClick);
}
