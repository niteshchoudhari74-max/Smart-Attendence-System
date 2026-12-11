# Testing

## Automated

| Command | Needs | Covers |
|---|---|---|
| `npm test` | Node 20+ | **15 unit tests.** Report engine (totals, filters, ordering, empty periods, student ranking). Backend helpers: distance (Haversine), QR token validity in current/previous window and rejection of old/forged/foreign tokens, QR parsing, input validators, timezone-correct dates |
| `npm run test:rules` | `npm install`, Java (emulator) | **15 security-rules tests** on the Firestore emulator: signed-out and inactive users locked out; no role escalation; users cannot write `users`; stamped admin writes only; settings range checks; teachers/students scoped to their own data; `sessionSecrets` unreadable by everyone; **attendance, sessions and audit logs unwritable from any browser**; default-deny |

`npm run test:rules` starts the emulator, runs the tests and stops it. If it reports `Could not find Java`, install a JDK (11+).

What is *not* automated: the screens, camera and GPS. Use the checklist below.

## Manual test checklist

Prepare: emulators or a deployed project with [demo data](DEMO_ACCOUNTS.md). Use one desktop browser (teacher screen) and one phone
on HTTPS (student). Tick each box and note the date and tester.

### 1. Login and registration
- [ ] Register a new student → "Waiting for approval" screen; cannot open any data.
- [ ] Weak password / bad email / mismatched confirmation show inline errors.
- [ ] Duplicate email → clear message; duplicate enrollment number → clear message.
- [ ] Wrong password → generic "Incorrect email or password".
- [ ] "Forgot password" sends the same neutral message for known and unknown emails.
- [ ] Admin approves the student with a class → student signs in again → dashboard opens.
- [ ] Deactivate a signed-in user → their next action sends them to sign in; sign-in is refused afterwards.

### 2. Role-based access
- [ ] Student opens `/pages/admin.html` and `/pages/teacher.html` → redirected to the student page.
- [ ] Teacher opens the admin and student pages → redirected to the teacher page.
- [ ] Signed-out user opening any dashboard → login page.
- [ ] In the browser console, try `setDoc` on `users/<your uid>` or `attendance/...` → permission denied.
- [ ] Calling `adminCreateUser` as a teacher or student → permission denied.

### 3. Admin
- [ ] Create/edit/deactivate department, class, subject; rename a department and confirm classes show the new name.
- [ ] Add a teacher and a student; edit; reset a password; deactivate and reactivate.
- [ ] Assign, reassign, unassign a teacher; duplicate assignment is refused with a helpful message.
- [ ] Settings: *Use my current location* fills the fields; out-of-range values are rejected; save succeeds.
- [ ] Dashboard numbers match the Attendance page for the same day; audit log lists each change above.

### 4. Teacher
- [ ] Only assigned class/subject pairs are offered; start a session.
- [ ] A second session for the same class+subject is refused until the first closes.
- [ ] QR refreshes about every 30 s (progress bar); full-screen works.
- [ ] Present list updates within a second of a student scanning; counts match.
- [ ] Close session → QR disabled, absent list final, CSV downloads with the right rows.

### 5. Student
- [ ] Scanner opens the camera; denying the camera shows a clear message and the manual entry option still works.
- [ ] Successful scan → success screen; dashboard % and calendar update.
- [ ] History filters (month, subject, status) work; profile is read-only.

### 6. QR generation, scanning and expiry
- [ ] Two different sessions show different QR codes.
- [ ] Scan a **screenshot** of the QR taken > 90 s earlier → "invalid or expired".
- [ ] Scan after the teacher closes the session → "session has ended".
- [ ] Set a 1-minute session, wait for the countdown to reach 0 → session closes by itself and absent records appear.
- [ ] A student from another class scans → "not enrolled".

### 7. GPS verification
- [ ] Location denied in the browser → clear instructions, scanning stops.
- [ ] Inside the radius → green location card; scan succeeds; record shows distance and accuracy.
- [ ] Outside the radius (walk away, or lower the radius in Settings to ~20 m and stand far enough) → rejection with the distance.
- [ ] Poor accuracy (indoors, or set *max accuracy* to 10 m) → "GPS accuracy is too low"; moving to a window improves it live.
- [ ] *Expected limitation:* spoofing the location (Chrome DevTools → Sensors, or a mock-location app) **can** pass the GPS check. This is why the rotating QR and server validation exist — see [SECURITY.md](SECURITY.md).

### 8. Duplicate prevention
- [ ] Scan the same live QR twice → second attempt says "already recorded"; only one record exists.
- [ ] Scan from two devices at the same moment → exactly one record (check Admin → Attendance).

### 9. Reports
- [ ] For a day with known sessions, Daily report totals equal the live session counts.
- [ ] Weekly and Monthly show correct day/subject/class breakdowns; Student-wise lists lowest attendance first with <75% in red.
- [ ] Teacher-wise appears for admins only; teachers see only their own classes.
- [ ] PDF and Excel open correctly; a student named `=1+1` appears as text in Excel.

### 10. Mobile responsiveness
- [ ] At 360 px, 768 px and 1280 px wide: no horizontal page scroll; sidebar becomes a slide-in menu; tables scroll inside their card; QR and scanner fit the screen.
- [ ] Test on a real Android and iPhone browser (camera and location prompts, rotation).

### 11. Firestore security rules
- [ ] `npm run test:rules` passes (all green).
- [ ] After a rules change, re-run it before deploying.

## Recording results

| Date | Tester | Build/commit | Section | Pass/Fail | Notes |
|---|---|---|---|---|---|
| | | | | | |
