import { isConfigured } from "../firebase/firebase-init.js";
import { registerStudent, login } from "./auth.js";
import { friendlyError, withButtonLoading } from "../utils/ui.js";
import {
  validateForm, isEmail, isPhone, isEnrollment, passwordProblem, required, cleanText,
} from "../utils/validators.js";

const form = document.getElementById("register-form");
const errorBox = document.getElementById("register-error");
if (!isConfigured) document.getElementById("config-banner").hidden = false;

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorBox.hidden = true;

  const values = validateForm(form, {
    fullName: (v) => (cleanText(v).length >= 2 ? "" : "Enter your full name."),
    email: (v) => (isEmail(v) ? "" : "Enter a valid email address."),
    enrollmentNo: (v) => (isEnrollment(v) ? "" : "Use 3–30 letters, numbers, / _ -"),
    phone: (v) => (isPhone(v) ? "" : "Enter a valid phone number or leave it blank."),
    password: (v) => passwordProblem(v),
    confirm: (v, f) => (v === f.elements.password.value ? "" : "Passwords do not match."),
  });
  if (!values) return;

  const btn = form.querySelector("button[type=submit]");
  try {
    await withButtonLoading(btn, async () => {
      await registerStudent({
        fullName: cleanText(values.fullName),
        email: values.email.trim().toLowerCase(),
        enrollmentNo: values.enrollmentNo.trim(),
        phone: values.phone.trim(),
        password: values.password,
      });
      await login(values.email, values.password);
      window.location.replace("/pages/student.html"); // guard shows "waiting for approval"
    });
  } catch (err) {
    errorBox.textContent = friendlyError(err);
    errorBox.hidden = false;
  }
});
