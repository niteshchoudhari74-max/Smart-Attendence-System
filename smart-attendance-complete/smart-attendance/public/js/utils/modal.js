// Declarative form dialog built on Bootstrap's Modal.
//
// formModal({ title, fields, values, submitText, onSubmit }) → Promise<boolean> (true if saved)
// field: { name, label, type?: text|email|tel|password|number|select, required?, readonly?, col?,
//          maxLength?, min?, max?, step?, options?: [{value,label}], help?, validate?: (raw)=>msg }
// onSubmit(values) may throw; the error is shown inside the dialog and the dialog stays open.

import { esc, friendlyError, withButtonLoading } from "./ui.js";
import { setFieldValidity, cleanText } from "./validators.js";

function fieldHtml(f, value, idp) {
  const id = `${idp}-${f.name}`;
  const v = value ?? f.default ?? "";
  const req = f.required ? " required" : "";
  const label = `<label class="form-label" for="${id}">${esc(f.label)}${f.required ? "" : ' <span class="text-muted fw-normal">(optional)</span>'}</label>`;
  const help = f.help ? `<div class="form-text">${esc(f.help)}</div>` : "";
  let control;
  if (f.type === "select") {
    const opts = (f.options || []).map((o) =>
      `<option value="${esc(o.value)}"${String(o.value) === String(v) ? " selected" : ""}>${esc(o.label)}</option>`).join("");
    const placeholder = f.required && v ? "" : `<option value="">Select…</option>`;
    control = `<select class="form-select" id="${id}" name="${esc(f.name)}"${req}${f.readonly ? " disabled" : ""}>${placeholder}${opts}</select>`;
  } else {
    const type = f.type || "text";
    const attrs = [
      f.maxLength ? ` maxlength="${f.maxLength}"` : "",
      f.min !== undefined ? ` min="${f.min}"` : "",
      f.max !== undefined ? ` max="${f.max}"` : "",
      f.step !== undefined ? ` step="${f.step}"` : "",
      f.readonly ? " readonly" : "",
      type === "password" ? ' autocomplete="new-password"' : ' autocomplete="off"',
    ].join("");
    control = `<input class="form-control" type="${esc(type)}" id="${id}" name="${esc(f.name)}" value="${esc(v)}"${req}${attrs}>`;
  }
  return `<div class="col-md-${f.col || 12}">${label}${control}${help}</div>`;
}

export function formModal({ title, fields, values = {}, submitText = "Save", onSubmit }) {
  return new Promise((resolve) => {
    const idp = `f${Math.random().toString(36).slice(2, 8)}`;
    const wrap = document.createElement("div");
    wrap.className = "modal fade";
    wrap.tabIndex = -1;
    wrap.innerHTML = `
      <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable">
        <form class="modal-content" novalidate>
          <div class="modal-header">
            <h2 class="modal-title fs-5">${esc(title)}</h2>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <div class="modal-body">
            <div class="alert alert-danger" role="alert" data-error hidden></div>
            <div class="row g-3">${fields.map((f) => fieldHtml(f, values[f.name], idp)).join("")}</div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button>
            <button type="submit" class="btn btn-primary">${esc(submitText)}</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(wrap);

    const form = wrap.querySelector("form");
    const errBox = wrap.querySelector("[data-error]");
    const modal = new window.bootstrap.Modal(wrap);
    let saved = false;

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errBox.hidden = true;
      const out = {};
      let firstBad = null;

      for (const f of fields) {
        const el = form.elements[f.name];
        const type = f.type || "text";
        let raw = el.value;
        if (type !== "password" && type !== "select" && type !== "number") raw = cleanText(raw, f.maxLength || 200);
        let msg = "";
        if (raw === "") {
          if (f.required) msg = `${f.label} is required.`;
        } else if (type === "number") {
          const n = Number(raw);
          if (!Number.isFinite(n)) msg = "Enter a number.";
          else if (f.min !== undefined && n < f.min) msg = `Minimum is ${f.min}.`;
          else if (f.max !== undefined && n > f.max) msg = `Maximum is ${f.max}.`;
        }
        if (!msg && raw !== "" && f.validate) msg = f.validate(raw) || "";
        if (!setFieldValidity(el, msg) && !firstBad) firstBad = el;
        out[f.name] = type === "number" && raw !== "" ? Number(raw) : raw;
      }
      if (firstBad) { firstBad.focus(); return; }

      try {
        await withButtonLoading(form.querySelector("[type=submit]"), () => onSubmit(out));
        saved = true;
        modal.hide();
      } catch (err) {
        errBox.textContent = friendlyError(err);
        errBox.hidden = false;
      }
    });

    wrap.addEventListener("shown.bs.modal", () => {
      const first = form.querySelector("input:not([readonly]), select:not([disabled])");
      if (first) first.focus();
    });
    wrap.addEventListener("hidden.bs.modal", () => {
      modal.dispose();
      wrap.remove();
      resolve(saved);
    });
    modal.show();
  });
}
