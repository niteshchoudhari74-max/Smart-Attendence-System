# SmartAttend — Smart Attendance Management System

A responsive web application where teachers open a lecture session, show a **rotating QR code**, and students mark
attendance from their phones after a **QR scan + GPS check** that is validated **on the server**.

**Stack:** HTML5 · CSS3 · JavaScript (ES modules) · Bootstrap 5 · Firebase Authentication · Cloud Firestore ·
Cloud Functions (Node 20) · Firebase Hosting · Chart.js · qrcode-generator · html5-qrcode · jsPDF (+ autotable) · SheetJS

## What it does

| Role | Highlights |
|---|---|
| **Admin** | Dashboard with charts · add/edit/approve/deactivate students & teachers · departments, classes, subjects · assign teachers to class+subject · set college GPS point & radius · all attendance records · reports (PDF/Excel) · audit log |
| **Teacher** | Assigned classes · start a session (1–240 min) · rotating QR (full-screen mode) · live present/absent lists · close session · history & CSV · reports (PDF/Excel) for own classes |
| **Student** | Self-register (approved by admin) · attendance %, present/absent days, subject-wise bars with 75% guidance · QR scanner with live location check · history · monthly calendar · profile |

See [docs/FEATURES.md](docs/FEATURES.md) for a walkthrough.

## How attendance is protected

1. Teacher's session gets a **secret** that only the server knows; the QR carries an **HMAC token that changes every 30 s**
   (current + previous window accepted).
2. The browser sends only *"here is the QR text and my GPS reading"*. It **never** sends a status.
3. The `markAttendance` Cloud Function checks: signed-in active student → session active (server clock) → token valid →
   student belongs to the session's class → not already marked → GPS accuracy → distance from the college.
4. The record is created in a **transaction** with the id `{sessionId}_{studentId}` (duplicates are impossible) and carries
   a server timestamp, distance and accuracy.
5. Firestore rules make attendance, sessions, users and audit logs **read-only for every browser**; roles live in Auth
   custom claims that only Cloud Functions can set.

> **Browser GPS is not tamper-proof.** It can be faked. It is one signal combined with the rotating QR, class eligibility,
> time windows and stored evidence — not proof of presence. See [docs/SECURITY.md](docs/SECURITY.md).

## Quick start

```bash
# 1. Prerequisites: Node 20+, a Google account, Firebase CLI
npm install -g firebase-tools
npm install && npm --prefix functions install

# 2. Create a Firebase project, enable Email/Password auth + Firestore (see docs/SETUP.md),
#    then paste your web-app config into public/js/firebase/firebase-config.js
cp .firebaserc.example .firebaserc        # put your project id inside

# 3. Try it locally with the emulators (no cloud needed)
#    set USE_EMULATORS = true in public/js/firebase/firebase-config.js, then:
firebase emulators:start
#    in another terminal (see docs/DEMO_ACCOUNTS.md for the full commands):
cd functions && node scripts/make-admin.js admin@example.com "Demo Admin"
# open http://127.0.0.1:5000
```

Full instructions: [docs/SETUP.md](docs/SETUP.md) · deployment: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Documentation

| Document | Contents |
|---|---|
| [docs/SETUP.md](docs/SETUP.md) | Installation, Firebase project, Auth, Firestore, CLI, emulators, first admin |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Deploy rules, indexes, functions, hosting; post-deploy checklist; rollback |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System diagram, trust model, attendance flow |
| [docs/DATABASE.md](docs/DATABASE.md) | Collections, fields, ids, indexes, security-rule summary |
| [docs/FEATURES.md](docs/FEATURES.md) | Feature guide per role |
| [docs/TESTING.md](docs/TESTING.md) | Automated tests and the manual test checklist |
| [docs/DEMO_ACCOUNTS.md](docs/DEMO_ACCOUNTS.md) | Seeding demo data and accounts safely |
| [docs/SECURITY.md](docs/SECURITY.md) | Controls, limitations, hardening, privacy |

## Project layout

```
smart-attendance/
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── DEMO_ACCOUNTS.md
│   ├── DEPLOYMENT.md
│   ├── FEATURES.md
│   ├── SECURITY.md
│   ├── SETUP.md
│   └── TESTING.md
├── functions/
│   ├── scripts/
│   │   ├── make-admin.js
│   │   └── seed-demo.js
│   ├── src/
│   │   ├── attendance.js
│   │   ├── audit.js
│   │   ├── common.js
│   │   ├── sessions.js
│   │   ├── users.js
│   │   └── util.js
│   ├── test/
│   │   └── util.test.js
│   ├── index.js
│   └── package.json
├── public/
│   ├── css/
│   │   └── styles.css
│   ├── js/
│   │   ├── admin/
│   │   │   ├── admin.js
│   │   │   ├── assignments.js
│   │   │   ├── attendance.js
│   │   │   ├── audit.js
│   │   │   ├── dashboard.js
│   │   │   ├── data.js
│   │   │   ├── masterdata.js
│   │   │   ├── settings.js
│   │   │   └── users.js
│   │   ├── auth/
│   │   │   ├── auth.js
│   │   │   ├── guard.js
│   │   │   ├── login.js
│   │   │   └── register.js
│   │   ├── firebase/
│   │   │   ├── firebase-config.js
│   │   │   ├── firebase-init.js
│   │   │   └── fs.js
│   │   ├── gps/
│   │   │   └── geolocation.js
│   │   ├── qr/
│   │   │   ├── qr-generator.js
│   │   │   └── qr-scanner.js
│   │   ├── reports/
│   │   │   ├── data.js
│   │   │   ├── engine.js
│   │   │   ├── export.js
│   │   │   └── view.js
│   │   ├── student/
│   │   │   ├── calendar.js
│   │   │   ├── dashboard.js
│   │   │   ├── data.js
│   │   │   ├── history.js
│   │   │   ├── profile.js
│   │   │   ├── scanner.js
│   │   │   └── student.js
│   │   ├── teacher/
│   │   │   ├── dashboard.js
│   │   │   ├── data.js
│   │   │   ├── export.js
│   │   │   ├── history.js
│   │   │   ├── live.js
│   │   │   ├── new-session.js
│   │   │   └── teacher.js
│   │   └── utils/
│   │       ├── cards.js
│   │       ├── csv.js
│   │       ├── dates.js
│   │       ├── layout.js
│   │       ├── modal.js
│   │       ├── router.js
│   │       ├── table.js
│   │       ├── ui.js
│   │       └── validators.js
│   ├── pages/
│   │   ├── admin.html
│   │   ├── login.html
│   │   ├── register.html
│   │   ├── student.html
│   │   └── teacher.html
│   └── index.html
├── tests/
│   ├── rules/
│   │   └── firestore.rules.test.mjs
│   └── engine.test.mjs
├── .firebaserc.example
├── .gitignore
├── firebase.json
├── firestore.indexes.json
├── firestore.rules
├── package.json
└── README.md
```

## Scripts

| Command | What it does |
|---|---|
| `npm test` | Unit tests (report engine + Cloud Functions helpers: QR tokens, distance, validation) |
| `npm run test:rules` | Firestore security-rules tests on the emulator |
| `firebase emulators:start` | Local Auth + Firestore + Functions + Hosting |
| `node functions/scripts/make-admin.js` | Create/promote the first administrator |
| `node functions/scripts/seed-demo.js` | Demo department, class, subjects, teacher, students |

## Limitations (read before relying on it)

* The browser GPS check can be bypassed by a determined student; it deters casual proxy attendance, nothing more.
* Camera and location require **HTTPS** (Firebase Hosting, or `localhost` for development).
* Reports only count **closed** sessions; PDF export uses a Latin-only font (use Excel for Devanagari names).
* Cloud Functions and the 5-minute auto-close job need the Firebase **Blaze** (pay-as-you-go) plan; typical college
  usage stays within the free quota, but set a budget alert.
