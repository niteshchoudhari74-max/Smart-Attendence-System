// Input validation + sanitisation. These improve UX only — the Cloud Functions and
// Firestore rules re-validate everything, because the browser is never trusted.

/** Trim, collapse whitespace, strip control characters, cap length. */
export function cleanText(value, max = 100) {
  return String(value ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim()) && String(v).length <= 254;
export const isPhone = (v) => v === "" || /^\+?[0-9 ()-]{7,15}$/.test(String(v).trim());
export const isEnrollment = (v) => /^[A-Za-z0-9/_-]{3,30}$/.test(String(v).trim());

/** Returns an error string or "" when OK. */
export function passwordProblem(pw) {
  if (pw.length < 8) return "Password must be at least 8 characters.";
  if (pw.length > 128) return "Password is too long.";
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "Use at least one letter and one number.";
  return "";
}

/**
 * Show/clear a field error using Bootstrap's `.is-invalid` + `.invalid-feedback`.
 * Returns true when the field is valid.
 */
export function setFieldValidity(input, message) {
  const ok = !message;
  input.classList.toggle("is-invalid", !ok);
  input.classList.toggle("is-valid", ok && input.value !== "");
  let fb = input.parentElement.querySelector(".invalid-feedback");
  if (!fb) {
    fb = document.createElement("div");
    fb.className = "invalid-feedback";
    input.insertAdjacentElement("afterend", fb);
  }
  fb.textContent = message || "";
  input.setAttribute("aria-invalid", ok ? "false" : "true");
  return ok;
}

/**
 * Validate a form against rules: { fieldName: (value, form) => "error message" | "" }.
 * Focuses the first invalid field. Returns the cleaned values object or null.
 */
export function validateForm(form, rules) {
  const values = {};
  let firstBad = null;
  for (const [name, rule] of Object.entries(rules)) {
    const input = form.elements[name];
    if (!input) continue;
    const raw = input.value;
    const message = rule(raw, form);
    const ok = setFieldValidity(input, message);
    if (!ok && !firstBad) firstBad = input;
    values[name] = raw;
  }
  if (firstBad) {
    firstBad.focus();
    return null;
  }
  return values;
}

export const required = (label) => (v) => (String(v).trim() ? "" : `${label} is required.`);
