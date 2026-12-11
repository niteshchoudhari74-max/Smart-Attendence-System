"use strict";

const { setGlobalOptions } = require("firebase-functions/v2");

// Must match FUNCTIONS_REGION in public/js/firebase/firebase-config.js.
// Pick the region closest to your Firestore database location (Mumbai = asia-south1).
setGlobalOptions({ region: "asia-south1", maxInstances: 20 });

Object.assign(
  exports,
  require("./src/users"),      // registerStudent, adminCreateUser, adminUpdateUser
  require("./src/sessions"),   // createSession, getQrToken, closeSession, autoCloseSessions
  require("./src/attendance"), // markAttendance
  require("./src/audit")       // auditDepartments, auditClasses, auditSubjects, auditAssignments, auditSettings
);
