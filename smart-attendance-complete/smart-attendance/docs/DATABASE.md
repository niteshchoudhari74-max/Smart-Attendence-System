# Database schema (Cloud Firestore)

Dates called `date` are strings `YYYY-MM-DD` in the college timezone (`settings/college.timezone`, default `Asia/Kolkata`),
so a 11:30 PM lecture is never split across two UTC days. All other times are Firestore `Timestamp`s set by the server.

## Authentication claims

Set **only** by Cloud Functions (Admin SDK): `{ role: "admin" | "teacher" | "student", active: boolean }`.
`active` is `true` only when `users/{uid}.status == "active"`. Pending and inactive accounts have `active:false`, which the
security rules treat as "signed out" for every collection.

## Collections

### `users/{uid}`
| field | type | notes |
|---|---|---|
| role | string | `admin` `teacher` `student` — mirrors the claim |
| status | string | `active` `inactive` `pending` (self-registered students start `pending`) |
| fullName, email, phone | string | |
| departmentId | string? | |
| classId | string? | students; required to activate a student |
| enrollmentNo, rollNo | string | students (`enrollmentNo` unique, see `uniqueKeys`) |
| employeeId | string | teachers |
| createdAt, updatedAt | Timestamp | |
| createdBy | string | admin uid, `self`, `seed` or `bootstrap` |

### `departments/{autoId}` — `name, code, active, updatedAt, updatedBy`
### `classes/{autoId}` — `name, departmentId, departmentName, year, section, active, updatedAt, updatedBy`
### `subjects/{autoId}` — `name, code, departmentId, departmentName, active, updatedAt, updatedBy`

### `assignments/{classId}_{subjectId}`
`classId, className, subjectId, subjectName, teacherId, teacherName, active, updatedAt, updatedBy`.
The id format is enforced by the rules, so a class+subject pair has exactly one teacher; reassigning overwrites the document.

### `sessions/{autoId}` (created and closed by functions)
`teacherId, teacherName, classId, className, subjectId, subjectName, date, startsAt, expiresAt, status ("active"|"closed"),
closedAt, closedBy ("teacher"|"admin"|"auto"), qrWindowSeconds, totalEligible, presentCount, absentCount, absentsFinalized, createdAt`

### `sessionSecrets/{sessionId}` — **no client access**
`secret` (32 random bytes, base64), `eligible` (map `uid → {name, enrollmentNo, rollNo}` — active students of the class when
the session started), `createdAt`.

### `attendance/{sessionId}_{studentId}` (created by functions)
| field | notes |
|---|---|
| sessionId, studentId, studentName, enrollmentNo | |
| classId, subjectId, subjectName, teacherId, date | denormalised for queries and reports |
| status | `present` (written by `markAttendance`) or `absent` (written when the session closes) |
| markedAt | server timestamp (present only) |
| location | `{latitude, longitude, accuracy, distanceMeters, radiusMeters, withinRadius}` (present only) |
| method | `qr+gps` or `none` |
| userAgent | first 200 chars, for review |

The deterministic id + `create()` in a transaction is what makes duplicate attendance impossible.

### `settings/college`
`name, latitude, longitude, radiusMeters (20–5000), maxAccuracyMeters (10–1000), defaultSessionMinutes (1–240),
qrWindowSeconds (10–120), timezone, updatedAt, updatedBy`

### `auditLogs/{autoId}` (functions only)
`actorId, actorName, action, targetType, targetId, details, createdAt` — written by the user-management functions and by
Firestore triggers on departments, classes, subjects, assignments and settings (the rules force `updatedBy` to be the real caller).

### `uniqueKeys/{enrollment_<no>}` — **no client access**
`uid, createdAt` — guarantees one student per enrollment number.

## Security rules in one table

| Collection | Admin | Teacher | Student |
|---|---|---|---|
| users | read all | list students only; read self | read self |
| departments, classes, subjects | read + stamped writes (no delete) | read | read |
| assignments | read + writes | read own | — |
| settings | read + validated write | read | read |
| sessions | read | read own | read own class |
| sessionSecrets, uniqueKeys | — | — | — |
| attendance | read | read own sessions' | read own |
| auditLogs | read | — | — |

Nobody can write `users`, `sessions`, `attendance`, `auditLogs` from the browser. Everything unlisted is denied.
The rules are tested in `tests/rules/firestore.rules.test.mjs`.

## Indexes (`firestore.indexes.json`)

| Collection | Fields | Used by |
|---|---|---|
| users | role, fullName | admin user lists |
| sessions | teacherId, startsAt ↓ | teacher history, reports |
| sessions | classId, status, startsAt ↓ | student "live now" banner |
| sessions | status, expiresAt | auto-close job |
| attendance | studentId, date ↓ | student history, calendar, stats |
| attendance | teacherId, date ↓ | teacher reports |
| attendance | classId, date ↓ / subjectId, date ↓ | admin records and reports |
| attendance | sessionId, studentName; date, status; … | reports and counts |
| assignments | teacherId, active | teacher dashboard |

Equality-only queries (for example dashboard counts) use Firestore's automatic single-field indexes.
