import { waitForUser, loadSession, logout, ROLE_HOME } from "./auth.js";
import { isConfigured } from "../firebase/firebase-init.js";
import { esc } from "../utils/ui.js";

function renderBlocked(icon, title, text) {
  document.getElementById("app").innerHTML = `
    <div class="auth-wrap">
      <div class="auth-card text-center">
        <i class="bi ${icon} display-4 text-primary" aria-hidden="true"></i>
        <h1 class="h4 mt-3">${esc(title)}</h1>
        <p class="text-muted">${esc(text)}</p>
        <button class="btn btn-outline-secondary" id="blocked-logout">Sign out</button>
      </div>
    </div>`;
  document.getElementById("blocked-logout").addEventListener("click", logout);
}

/**
 * Protect a page. Resolves with the session when the signed-in user has one of the
 * allowed roles and an active account; otherwise redirects / shows a blocking message
 * and never resolves.
 *
 *   const session = await requireRole(["admin"]);
 *
 * NOTE: this is a UX guard only. Real protection is in Firestore rules and the
 * Cloud Functions, which re-check the role on every call.
 */
export async function requireRole(allowed) {
  if (!isConfigured) {
    renderBlocked("bi-gear", "Firebase is not configured",
      "Edit public/js/firebase/firebase-config.js with your project's web app settings.");
    return new Promise(() => {});
  }

  const user = await waitForUser();
  if (!user) {
    window.location.replace("/pages/login.html");
    return new Promise(() => {});
  }

  let session;
  try {
    session = await loadSession(user);
  } catch (err) {
    console.error(err);
    // An admin changed this account (approval, role, deactivation, password reset), which revokes
    // existing sign-ins. Reloading cannot help: send the user back to sign in again.
    if (["auth/user-token-expired", "auth/id-token-revoked", "auth/user-disabled", "auth/user-not-found"].includes(err.code)) {
      await logout();
      return new Promise(() => {});
    }
    renderBlocked("bi-wifi-off", "Could not load your account",
      "Check your connection and reload the page.");
    return new Promise(() => {});
  }

  if (!session.role || !session.profile) {
    renderBlocked("bi-person-x", "Account not set up",
      "Your account has no role yet. Please contact the administrator.");
    return new Promise(() => {});
  }

  if (!session.active) {
    const pending = session.profile.status === "pending";
    renderBlocked(
      pending ? "bi-hourglass-split" : "bi-slash-circle",
      pending ? "Waiting for approval" : "Account deactivated",
      pending
        ? "Your registration was received. An administrator must approve it and assign your class before you can use the system."
        : "Your account has been deactivated. Please contact the administrator."
    );
    return new Promise(() => {});
  }

  if (!allowed.includes(session.role)) {
    window.location.replace(ROLE_HOME[session.role] || "/pages/login.html");
    return new Promise(() => {});
  }

  return session;
}
