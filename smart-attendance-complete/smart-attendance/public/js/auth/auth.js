import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db, callFn } from "../firebase/firebase-init.js";

export const ROLE_HOME = {
  admin: "/pages/admin.html",
  teacher: "/pages/teacher.html",
  student: "/pages/student.html",
};

/** Resolve with the current user once Firebase has restored the session (or null). */
export function waitForUser() {
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      unsub();
      resolve(user);
    });
  });
}

export async function login(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function logout() {
  await signOut(auth);
  window.location.replace("/pages/login.html");
}

export function resetPassword(email) {
  return sendPasswordResetEmail(auth, email.trim());
}

/**
 * Self-registration. The Cloud Function creates the Auth user, sets claims
 * (role is ALWAYS 'student', status 'pending') and the profile document.
 * The browser never chooses its own role.
 */
export function registerStudent({ fullName, email, password, phone, enrollmentNo }) {
  return callFn("registerStudent", { fullName, email, password, phone, enrollmentNo });
}

/**
 * Build the session object used by every protected page.
 * role/active come from the signed ID token (set by Cloud Functions);
 * the profile document is read for display data.
 */
export async function loadSession(user, { forceRefresh = false } = {}) {
  let tokenResult = await user.getIdTokenResult(forceRefresh);
  const snap = await getDoc(doc(db, "users", user.uid));
  const profile = snap.exists() ? { id: snap.id, ...snap.data() } : null;

  // If the profile says something different from the token (e.g. an admin just
  // changed this user's role), refresh the token once to pick up the new claims.
  if (!forceRefresh && profile && (profile.role !== tokenResult.claims.role ||
      (profile.status === "active") !== (tokenResult.claims.active === true))) {
    tokenResult = await user.getIdTokenResult(true);
  }

  return {
    user,
    uid: user.uid,
    role: tokenResult.claims.role || null,
    active: tokenResult.claims.active === true,
    profile,
  };
}
