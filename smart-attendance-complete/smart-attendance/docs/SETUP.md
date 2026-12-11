# Setup and installation

## 1. Prerequisites

| Need | Notes |
|---|---|
| Node.js 20 or newer | `node --version` |
| A Google account | to create a Firebase project |
| Firebase CLI | `npm install -g firebase-tools`, then `firebase login` |
| A phone with a camera | for real QR/GPS testing; needs HTTPS (see §8) |
| Firebase **Blaze** plan | only for *deploying* Cloud Functions and the scheduled job; emulators work without it |

## 2. Create the Firebase project

1. Open <https://console.firebase.google.com> → **Add project** → name it (e.g. `college-attendance`). Google Analytics is optional.
2. Note the **Project ID** (Project settings → General).

## 3. Enable Authentication

Build → **Authentication** → *Get started* → **Sign-in method** → enable **Email/Password** (leave "Email link" off).
Optional but recommended: Settings → *Password policy* → require a minimum length of 8.

## 4. Create the Firestore database

Build → **Firestore Database** → *Create database* → **Production mode**.
Choose the location carefully — it **cannot be changed later**. The functions default to `asia-south1` (Mumbai); if you pick
another location, change the region in `functions/index.js` **and** `FUNCTIONS_REGION` in `public/js/firebase/firebase-config.js`
so they match.

## 5. Register the web app and paste its configuration

Project settings → General → *Your apps* → **Web (`</>`)** → register (no Hosting setup needed here) → copy the `firebaseConfig`
values into `public/js/firebase/firebase-config.js`.
These values identify your project and are **not secret**; security comes from Auth, rules and functions.
**Never** put a service-account key or any Admin SDK credential anywhere in `public/`.

## 6. Install dependencies and link the project

```bash
npm install                      # root: dev tools for tests
npm --prefix functions install   # Cloud Functions dependencies
cp .firebaserc.example .firebaserc   # edit: put your Project ID inside
firebase login
```

## 7. Run locally with the emulators (no cloud, no cost)

1. In `public/js/firebase/firebase-config.js` set `USE_EMULATORS = true`.
2. Start everything: `firebase emulators:start` (UI at <http://127.0.0.1:4000>, app at <http://127.0.0.1:5000>).
3. In a second terminal create the first admin against the emulators:

   ```bash
   cd functions
   export FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
   export FIREBASE_PROJECT_ID=<your-project-id> ADMIN_PASSWORD='<choose-a-password>'
   node scripts/make-admin.js admin@example.com "Demo Admin"
   ```
4. (Optional) add demo data: see [DEMO_ACCOUNTS.md](DEMO_ACCOUNTS.md).
5. Open <http://127.0.0.1:5000>, sign in, and follow §9.

> The camera and GPS work on `localhost`. Remember to set `USE_EMULATORS = false` before deploying.

## 8. Testing on a phone

Phones need **HTTPS** for camera and location. Easiest options:

* Deploy to a Hosting **preview channel**: `firebase hosting:channel:deploy test` (gives a temporary HTTPS URL; requires `USE_EMULATORS = false` and deployed functions/rules).
* Or deploy normally ([DEPLOYMENT.md](DEPLOYMENT.md)).

## 9. First-time configuration (in the app)

1. Sign in as the admin → **Settings**: stand on campus, press *Use my current location*, choose a radius (start with 150–300 m), save.
2. **Departments** → **Classes** → **Subjects**.
3. **Teachers** → add teachers. **Students** → add students (or let them register and approve them).
4. **Assignments** → assign each teacher to class + subject pairs.
5. Teachers can now start sessions; students scan.

## 10. Troubleshooting

| Symptom | Fix |
|---|---|
| "Firebase is not configured" | Edit `firebase-config.js` (placeholders still say `YOUR_…`). |
| "The query requires an index" / `failed-precondition` | Run `firebase deploy --only firestore:indexes` and wait until they show *Enabled* in the console. |
| Camera/GPS never prompts | Not on HTTPS/localhost, or permission blocked in the browser's site settings. |
| Functions return `internal` | `firebase functions:log` (or the emulator UI) shows the real error. |
| Student sees "Waiting for approval" | Admin → Students → *Approve* (assign a class). Then the student signs in again. |
| QR area shows an error about a library | A CDN script was blocked; check the network/ad-blocker, or self-host the libraries. |
