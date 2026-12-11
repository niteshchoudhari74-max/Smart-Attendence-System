// Single place that pulls Firestore SDK functions from the CDN, so every feature module
// imports from "../firebase/fs.js" and the SDK version is changed in one spot
// (keep it identical to the version in firebase-init.js).
export * from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
