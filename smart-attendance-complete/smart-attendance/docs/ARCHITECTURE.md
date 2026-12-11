# Smart Attendance Management System — Architecture

## 1. System overview

```
┌──────────────────────────── Browser (Firebase Hosting) ────────────────────────────┐
│  Bootstrap 5 UI · ES Modules · Chart.js · jsPDF · SheetJS · QR generator · scanner  │
│                                                                                     │
│  pages/login · register · admin · teacher · student   (one shell + hash router each)│
└───────┬───────────────────────────┬──────────────────────────────┬──────────────────┘
        │ Auth SDK                  │ Firestore SDK (reads,        │ Callable Functions
        │ (email + password)        │ admin master-data writes)    │ (all trusted writes)
┌───────▼───────────┐     ┌─────────▼──────────┐        ┌──────────▼─────────────────┐
│ Firebase Auth     │     │ Cloud Firestore    │◄───────│ Cloud Functions (Node 20)  │
│ custom claims:    │     │ + Security Rules   │ Admin  │ registerStudent            │
│  role, active,    │     │ (default deny)     │ SDK    │ adminCreateUser/UpdateUser │
│  classId          │     └────────────────────┘        │ createSession / closeSession│
└───────────────────┘                                   │ getQrToken (rotating)      │
                                                        │ markAttendance (GPS+QR)    │
                                                        │ autoCloseSessions (cron)   │
                                                        │ audit triggers             │
                                                        └────────────────────────────┘
```

### Trust model

| Concern | Where it is enforced |
|---|---|
| Who is admin / teacher / student | Auth custom claims, set **only** by Cloud Functions (Admin SDK) |
| Role escalation | `users` is read-only to clients; no function accepts a role from a non-admin |
| Attendance records | Client write is `false` in rules; only `markAttendance` / session-close functions write |
| QR validity | HMAC token, per-session secret in `sessionSecrets` (no client access), rotates every N seconds |
| Duplicate attendance | Deterministic doc ID `{sessionId}_{studentId}` + transaction `create` |
| Session timing | Server clock (`Timestamp.now()`), never client time |
| GPS check | Haversine distance computed in the function against `settings/college` |
| Admin audit trail | Firestore triggers write `auditLogs` (clients cannot) |

### GPS limitation (important)

Browser geolocation is **self-reported by the device**. It can be spoofed with dev tools,
mock-location apps or a VPN-style emulator. The system therefore never treats GPS as proof
of presence. It is **one signal** combined with: authenticated student, eligible class,
live rotating QR (must be seen in the room), server-side time window, one record per
student per session, and stored accuracy/distance for later review. Colleges needing
stronger guarantees should add Wi-Fi/BLE beacons, device attestation (App Check with
Play Integrity / DeviceCheck in a native app) or invigilator verification.

## 2. Firestore schema

All timestamps are Firestore `Timestamp` (server-set). `date` strings are `YYYY-MM-DD` in
the college timezone (`settings/college.timezone`, default `Asia/Kolkata`).

### `users/{uid}`  (uid = Firebase Auth uid)
| field | type | notes |
|---|---|---|
| role | `'admin'｜'teacher'｜'student'` | mirrored in custom claim |
| status | `'active'｜'inactive'｜'pending'` | self-registered students start `pending` |
| fullName, email, phone | string | |
| departmentId | string? | |
| classId | string? | students only; required to mark attendance |
| enrollmentNo, rollNo | string? | students; `enrollmentNo` unique-checked in function |
| employeeId | string? | teachers |
| createdAt, updatedAt | Timestamp | |
| createdBy | string | uid or `'self'` |

### `departments/{autoId}`
`name, code, active, updatedAt, updatedBy`

### `classes/{autoId}`
`name, departmentId, departmentName, year, section, active, updatedAt, updatedBy`

### `subjects/{autoId}`
`name, code, departmentId, departmentName, active, updatedAt, updatedBy`

### `assignments/{classId}_{subjectId}`
`classId, className, subjectId, subjectName, teacherId, teacherName, active, updatedAt, updatedBy`
(one teacher per class+subject; reassigning overwrites the same document)

### `sessions/{autoId}`
`teacherId, teacherName, classId, className, subjectId, subjectName, date, startsAt, expiresAt, status('active'｜'closed'), closedAt, closedBy('teacher'｜'auto'｜'admin'), qrWindowSeconds, totalEligible, presentCount, absentCount, absentsFinalized, createdAt`

### `sessionSecrets/{sessionId}`  — **no client access**
`secret` (32 random bytes, base64), `eligible` (map `uid → {name, enrollmentNo, rollNo}`, the
snapshot of active students in the class when the session started), `createdAt`

### `uniqueKeys/{enrollment_<no>}`  — **no client access**
`uid, createdAt`. Created with `create()` so two students can never claim the same enrollment number.

### `attendance/{sessionId}_{studentId}`
| field | type | notes |
|---|---|---|
| sessionId, studentId, studentName, enrollmentNo | string | |
| classId, subjectId, subjectName, teacherId | string | denormalised for queries |
| date | string | session date |
| status | `'present'｜'absent'` | `absent` written when the session closes |
| markedAt | Timestamp? | server time, only for `present` |
| location | map? | `latitude, longitude, accuracy, distanceMeters, radiusMeters, withinRadius` |
| method | string | `'qr+gps'` |
| userAgent | string? | truncated, for review |

### `settings/college`
`name, latitude, longitude, radiusMeters, maxAccuracyMeters, defaultSessionMinutes, qrWindowSeconds, timezone, updatedAt, updatedBy`

### `auditLogs/{autoId}`  — written by functions only, admin-readable
`actorId, actorName, action, targetType, targetId, details, createdAt`

## 3. Attendance flow

1. **Teacher** → `createSession(assignmentId, minutes)`. Function verifies the teacher owns the
   assignment, snapshots eligible students, stores the session + a random secret.
2. **Teacher UI** polls `getQrToken(sessionId)` every `qrWindowSeconds / 2` seconds and draws
   `SA1.<sessionId>.<token>` as a QR code. Token = `HMAC-SHA256(secret, sessionId + ':' + window)`.
3. **Student** scans the QR, the browser reads GPS (`enableHighAccuracy`), and calls
   `markAttendance({qr, latitude, longitude, accuracy})`.
4. **Function** checks in order: authenticated + active student → QR format → session exists and
   `status == active` and `now < expiresAt` → HMAC valid for current/previous window
   (constant-time compare) → student belongs to the session class → coordinates sane and
   accuracy ≤ `maxAccuracyMeters` → Haversine distance ≤ `radiusMeters` → transaction creates
   `attendance/{sessionId}_{uid}` (fails with `already-exists` on duplicate) and increments
   `presentCount`.
5. **Close**: teacher presses *Close* (or the `autoCloseSessions` cron fires after expiry). The
   function writes `absent` documents for every eligible student without a record.

## 4. Folder structure

See the project layout in the root [README](../README.md#project-layout).

## 5. Build checklist

| # | Module | Status |
|---|---|---|
| 1 | Architecture, rules, indexes, Firebase config, auth, shared UI shell | **done** |
| 2 | Cloud Functions (users, sessions, QR, attendance, audit, cron) | **done** |
| 3 | Admin modules (dashboard, users, master data, assignments, settings, audit view) | **done** |
| 4 | Teacher modules (sessions, live QR, monitoring, history) | **done** |
| 5 | Student modules (dashboard, scanner, GPS, history, calendar) | **done** |
| 6 | Reports (daily/weekly/monthly/student/subject/class/teacher, PDF, Excel) | **done** |
| 7 | Docs, tests (emulator + rules tests), deployment guide, consistency check | **done** |
