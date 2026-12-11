// Departments, Classes and Subjects: one generic CRUD view driven by a config object.
// Rows are never deleted (rules forbid it) — they are deactivated, which keeps history intact.
import { collection, doc, addDoc, updateDoc, orderBy } from "../firebase/fs.js";
import { db } from "../firebase/firebase-init.js";
import { esc, showToast, confirmDialog, statusBadge, friendlyError, debounce } from "../utils/ui.js";
import { tableHtml, actionBtn } from "../utils/table.js";
import { formModal } from "../utils/modal.js";
import { fetchList, loadDepartments, selectOptions, stamp, cascade } from "./data.js";

const codeUnique = (rows, current) => (v) =>
  rows.some((r) => r.id !== current?.id && (r.code || "").toLowerCase() === v.toLowerCase())
    ? "That code is already in use." : "";

function masterDataView(cfg) {
  return async function render(outlet) {
    const deps = await cfg.deps();
    let rows = await fetchList(cfg.collection, orderBy("name"));
    const state = { q: "" };
    const prereq = cfg.prereq ? cfg.prereq(deps) : "";

    outlet.innerHTML = `
      ${prereq ? `<div class="alert alert-info"><i class="bi bi-info-circle me-2"></i>${esc(prereq)}</div>` : ""}
      <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
        <input type="search" class="form-control" style="max-width:300px" id="q" placeholder="Search…" aria-label="Search ${esc(cfg.plural)}">
        <button class="btn btn-primary ms-auto" data-action="add" ${prereq ? "disabled" : ""}>
          <i class="bi bi-plus-lg me-1"></i>Add ${esc(cfg.singular)}</button>
      </div>
      <div class="card" id="tbl"></div>`;
    const tbl = outlet.querySelector("#tbl");

    const columns = [
      ...cfg.columns,
      { label: "Status", render: (r) => statusBadge(r.active ? "active" : "inactive") },
      { label: "Actions", class: "text-end text-nowrap", render: (r) => [
        actionBtn("edit", r.id, "bi-pencil", "Edit"),
        r.active
          ? actionBtn("toggle", r.id, "bi-toggle-on", "Deactivate", "outline-danger")
          : actionBtn("toggle", r.id, "bi-toggle-off", "Activate", "outline-success"),
      ].join(" ") },
    ];

    function draw() {
      const needle = state.q.trim().toLowerCase();
      const list = rows.filter((r) => !needle || cfg.searchText(r).toLowerCase().includes(needle));
      tbl.innerHTML = tableHtml(columns, list, {
        emptyIcon: cfg.icon,
        emptyTitle: rows.length ? "No matches" : `No ${cfg.plural} yet`,
        emptyText: rows.length ? "Try a different search." : `Use “Add ${cfg.singular}” to create one.`,
      });
    }

    async function openForm(row) {
      const saved = await formModal({
        title: row ? `Edit ${cfg.singular}` : `Add ${cfg.singular}`,
        fields: cfg.fields(deps, row, rows),
        values: row || {},
        submitText: row ? "Save changes" : `Create ${cfg.singular}`,
        onSubmit: async (v) => {
          const data = cfg.buildDoc(v, deps);
          if (row) {
            await updateDoc(doc(db, cfg.collection, row.id), { ...data, ...stamp() });
            if (cfg.afterSave) await cfg.afterSave(row, { ...row, ...data });
          } else {
            await addDoc(collection(db, cfg.collection), { ...data, active: true, ...stamp() });
          }
        },
      });
      if (saved) {
        showToast(`${cfg.singular} saved.`, "success");
        rows = await fetchList(cfg.collection, orderBy("name"));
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
          title: `${next ? "Activate" : "Deactivate"} “${row.name}”?`,
          message: next ? "It will be available for selection again."
            : "It will no longer be available for new sessions or selections. Existing records are kept.",
          confirmText: next ? "Activate" : "Deactivate",
          variant: next ? "success" : "danger",
        });
        if (!ok) return;
        try {
          await updateDoc(doc(db, cfg.collection, row.id), { active: next, ...stamp() });
          rows = await fetchList(cfg.collection, orderBy("name"));
          draw();
          showToast(`${cfg.singular} ${next ? "activated" : "deactivated"}.`, "success");
        } catch (err) {
          showToast(friendlyError(err), "danger");
        }
      }
    };
    outlet.addEventListener("click", onClick);
    outlet.querySelector("#q").addEventListener("input", debounce((e) => { state.q = e.target.value; draw(); }, 150));
    draw();
    return () => outlet.removeEventListener("click", onClick);
  };
}

// ---------- Departments ----------
export const departmentsView = masterDataView({
  collection: "departments", singular: "department", plural: "departments", icon: "bi-building",
  deps: async () => ({}),
  searchText: (r) => `${r.name} ${r.code}`,
  columns: [
    { label: "Name", render: (r) => `<span class="fw-semibold">${esc(r.name)}</span>` },
    { label: "Code", render: (r) => esc(r.code) },
  ],
  fields: (deps, row, rows) => [
    { name: "name", label: "Department name", required: true, maxLength: 100, col: 8 },
    { name: "code", label: "Code", required: true, maxLength: 20, col: 4, validate: codeUnique(rows, row) },
  ],
  buildDoc: (v) => ({ name: v.name, code: v.code.toUpperCase() }),
  afterSave: async (before, after) => {
    if (before.name !== after.name) {
      await cascade("classes", "departmentId", before.id, { departmentName: after.name });
      await cascade("subjects", "departmentId", before.id, { departmentName: after.name });
    }
  },
});

// ---------- Classes ----------
export const classesView = masterDataView({
  collection: "classes", singular: "class", plural: "classes", icon: "bi-collection",
  deps: async () => ({ departments: (await loadDepartments()).filter((d) => d.active) }),
  prereq: (deps) => (deps.departments.length ? "" : "Create an active department first — every class belongs to one."),
  searchText: (r) => `${r.name} ${r.departmentName} ${r.section || ""}`,
  columns: [
    { label: "Class", render: (r) => `<span class="fw-semibold">${esc(r.name)}</span>` },
    { label: "Department", render: (r) => esc(r.departmentName || "—") },
    { label: "Year", render: (r) => esc(r.year ?? "—") },
    { label: "Section", render: (r) => esc(r.section || "—") },
  ],
  fields: (deps) => [
    { name: "name", label: "Class name", required: true, maxLength: 100, col: 6, help: "e.g. FY B.Tech Mechanical – A" },
    { name: "departmentId", label: "Department", type: "select", required: true, col: 6, options: selectOptions(deps.departments) },
    { name: "year", label: "Year", type: "number", required: true, min: 1, max: 8, step: 1, col: 3 },
    { name: "section", label: "Section", maxLength: 10, col: 3 },
  ],
  buildDoc: (v, deps) => ({
    name: v.name, departmentId: v.departmentId,
    departmentName: deps.departments.find((d) => d.id === v.departmentId)?.name || "",
    year: v.year, section: v.section,
  }),
  afterSave: async (before, after) => {
    if (before.name !== after.name) await cascade("assignments", "classId", before.id, { className: after.name });
  },
});

// ---------- Subjects ----------
export const subjectsView = masterDataView({
  collection: "subjects", singular: "subject", plural: "subjects", icon: "bi-journal-bookmark",
  deps: async () => ({ departments: (await loadDepartments()).filter((d) => d.active) }),
  prereq: (deps) => (deps.departments.length ? "" : "Create an active department first — every subject belongs to one."),
  searchText: (r) => `${r.name} ${r.code} ${r.departmentName}`,
  columns: [
    { label: "Subject", render: (r) => `<span class="fw-semibold">${esc(r.name)}</span>` },
    { label: "Code", render: (r) => esc(r.code) },
    { label: "Department", render: (r) => esc(r.departmentName || "—") },
  ],
  fields: (deps, row, rows) => [
    { name: "name", label: "Subject name", required: true, maxLength: 100, col: 6 },
    { name: "code", label: "Code", required: true, maxLength: 20, col: 6, validate: codeUnique(rows, row) },
    { name: "departmentId", label: "Department", type: "select", required: true, options: selectOptions(deps.departments) },
  ],
  buildDoc: (v, deps) => ({
    name: v.name, code: v.code.toUpperCase(), departmentId: v.departmentId,
    departmentName: deps.departments.find((d) => d.id === v.departmentId)?.name || "",
  }),
  afterSave: async (before, after) => {
    if (before.name !== after.name) await cascade("assignments", "subjectId", before.id, { subjectName: after.name });
  },
});
