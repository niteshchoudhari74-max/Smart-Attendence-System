// Firebase WEB configuration.
// These values identify your project; they are NOT secrets (security comes from
// Auth + Firestore rules + Cloud Functions). Copy them from:
//   Firebase Console → Project settings → General → Your apps → Web app → SDK setup and configuration
//
// NEVER put a service-account key or any Admin SDK credential in this folder.

export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID",
};

// Region the Cloud Functions are deployed to (must match functions/index.js).
export const FUNCTIONS_REGION = "asia-south1";

// Set true to talk to the local Firebase Emulator Suite (firebase emulators:start).
export const USE_EMULATORS = false;
