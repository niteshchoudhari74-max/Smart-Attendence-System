# Deployment guide

All commands run from the project root after [SETUP.md](SETUP.md) steps 1–6, with `USE_EMULATORS = false`.

## 1. One-time

```bash
firebase login
firebase use <your-project-id>      # or: cp .firebaserc.example .firebaserc and edit
```

Upgrade the project to the **Blaze** plan (Console → Usage and billing). Cloud Functions, Cloud Scheduler and Artifact Registry
are required for deployment. Create a **budget alert** (e.g. ₹500 / $5) at the same time.

## 2. Deploy in this order

```bash
# a) Security rules + indexes (indexes can take a few minutes to build)
firebase deploy --only firestore:rules,firestore:indexes

# b) Cloud Functions (creates the 5-minute auto-close schedule too)
firebase deploy --only functions

# c) Web app
firebase deploy --only hosting
```

Or everything at once: `firebase deploy`. The first functions deploy may ask to enable APIs — answer yes.

Check the result:

* Console → **Firestore → Indexes**: all show *Enabled*.
* Console → **Functions**: `registerStudent, adminCreateUser, adminUpdateUser, createSession, getQrToken, closeSession,
  markAttendance, autoCloseSessions` and five `audit…` triggers, all in the region you configured.
* Console → **Cloud Scheduler** (Google Cloud): a job for `autoCloseSessions`.
* Hosting URL: `https://<project-id>.web.app` → login page loads.

## 3. Create the first admin on the live project

Avoid downloading a service-account key. Use your own Google login:

```bash
gcloud auth application-default login
cd functions
export FIREBASE_PROJECT_ID=<your-project-id> ADMIN_PASSWORD='<choose-a-strong-password>'
node scripts/make-admin.js you@college.edu "Your Name"
```

Sign in at the Hosting URL, change nothing else until you have set the college location in **Settings**.

## 4. Post-deployment checklist

- [ ] Firebase config in `firebase-config.js` matches the production project; `USE_EMULATORS` is `false`.
- [ ] Region in `functions/index.js` equals `FUNCTIONS_REGION`, and is near the Firestore location.
- [ ] **Restrict the Web API key** (Google Cloud Console → APIs & Services → Credentials) to your Hosting domains.
- [ ] Enable **App Check** (reCAPTCHA Enterprise / v3) for Auth, Firestore and Functions, then enforce it — this blunts scripted abuse of the public `registerStudent` endpoint.
- [ ] Auth → Settings → **Authorized domains** lists only your domains.
- [ ] Admin accounts use strong, unique passwords; keep the number of admins small.
- [ ] Demo accounts (if any) removed.
- [ ] Budget alert configured; **Firestore backups** scheduled (Console → Firestore → Disaster recovery).
- [ ] Inform students that location is checked and stored with each attendance record (see [SECURITY.md](SECURITY.md#privacy)).
- [ ] Do a full dry run with the [manual test checklist](TESTING.md#manual-test-checklist) on real phones.

## 5. Updating

* Front-end only: `firebase deploy --only hosting`.
* Rules/indexes change: `firebase deploy --only firestore`.
* A single function: `firebase deploy --only functions:markAttendance`.
* Logs: `firebase functions:log` or Console → Functions → Logs.

## 6. Rollback

* **Hosting:** Console → Hosting → *Release history* → roll back to a previous release.
* **Functions / rules:** check out the previous commit and redeploy the same target.
* **Data:** restore from a Firestore backup/export.

## 7. Hosting a preview first

`firebase hosting:channel:deploy preview --expires 7d` publishes the front-end to a temporary HTTPS URL for testing on phones
without touching the live site (it uses the same backend project).
