import { auth, isConfigured } from "../firebase/firebase-init.js";
import { login, loadSession, resetPassword, waitForUser, ROLE_HOME } from "./auth.js";
import { showToast, friendlyError, withButtonLoading } from "../utils/ui.js";
import { validateForm, isEmail, required } from "../utils/validators.js";

const form = document.getElementById("login-form");
const banner = document.getElementById("config-banner");
const errorBox = document.getElementById("login-error");

if (!isConfigured) banner.hidden = false;

async function routeUser(user) {
  const session = await loadSession(user);
  // Pending/inactive users are routed to their dashboard page, where the guard
  // shows the right blocking message. Unknown roles stay on this page.
  const target = ROLE_HOME[session.role];
  if (!target) {
    errorBox.textContent = "Your account has no role yet. Please contact the administrator.";
    errorBox.hidden = false;
    return;
  }
  window.location.replace(target);
}

// Already signed in? Skip the form.
if (isConfigured) {
  waitForUser().then((user) => user && routeUser(user).catch(console.error));
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorBox.hidden = true;
  const values = validateForm(form, {
    email: (v) => (isEmail(v) ? "" : "Enter a valid email address."),
    password: required("Password"),
  });
  if (!values) return;

  const btn = form.querySelector("button[type=submit]");
  try {
    await withButtonLoading(btn, async () => {
      const user = await login(values.email, values.password);
      await routeUser(user);
    });
  } catch (err) {
    errorBox.textContent = friendlyError(err);
    errorBox.hidden = false;
  }
});

document.getElementById("forgot-link").addEventListener("click", async (e) => {
  e.preventDefault();
  const email = form.elements.email.value.trim();
  if (!isEmail(email)) {
    form.elements.email.focus();
    showToast("Enter your email above first, then click “Forgot password”.", "warning");
    return;
  }
  try {
    await resetPassword(email);
  } catch (err) {
    console.error(err); // do not reveal whether the account exists
  }
  showToast("If an account exists for that email, a reset link has been sent.", "success");
});

// Keep eslint/bundlers happy about the unused import when emulators are off.
void auth;
