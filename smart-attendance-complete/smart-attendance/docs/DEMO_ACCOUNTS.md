# Demo accounts

**Never ship real or shared passwords in the repository.** Demo accounts are created by a script that reads the password from
an environment variable you choose; nothing is stored in the code.

> Use this only on the emulators or a throw-away Firebase project — not on a college's live system.

## 1. Admin (always first)

```bash
cd functions
export FIREBASE_PROJECT_ID=<project-id>      # emulator: any id, e.g. demo-smart-attendance
export ADMIN_PASSWORD='<choose-a-password>'
node scripts/make-admin.js admin@example.com "Demo Admin"
```

## 2. Demo data

```bash
export DEMO_PASSWORD='<choose-a-password>'      # given to every demo user
export CAMPUS_LAT=<your latitude> CAMPUS_LNG=<your longitude>   # a point where you will test, e.g. your desk
node scripts/seed-demo.js
```

Emulator users must also export `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` and `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` first.
Real throw-away project: run `gcloud auth application-default login` once instead.

Created (re-running is safe):

| Account | Role | Notes |
|---|---|---|
| `demo.teacher@example.com` | teacher | assigned to *Engineering Mechanics* and *Engineering Graphics and CAD* for class *FY B.Tech Mechanical - A* |
| `demo.student1@example.com` … `demo.student3@example.com` | student | active, in that class |
| `demo.pending@example.com` | student | **pending** — approve it from Admin → Students to see the approval flow |
| admin (from step 1) | admin | |

`example.com` is a reserved domain, so no real mailbox is affected.

## 3. A 5-minute demo script

1. Teacher: **New session** → 10 min → Start. Keep the QR on screen.
2. Student 1 on a phone (HTTPS) → **Scan QR** → success. Scan again → "already marked".
3. Teacher: watch the live list; **Close session**; open **History → CSV**.
4. Admin: **Attendance**, then **Reports → Daily → PDF/Excel**.
5. Student: dashboard percentage, subject bars, calendar.

## 4. Removing demo data

Admin → Students/Teachers → *Deactivate*, or delete the users in Firebase Console → Authentication and the matching
`users/*` documents. The simplest cleanup for the emulator is to restart it (data is not persisted unless you export it).
