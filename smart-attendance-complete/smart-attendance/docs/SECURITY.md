# Security notes

## Controls

| Requirement | Implementation |
|---|---|
| Authentication | Firebase Auth email/password; deactivation disables the account and revokes tokens |
| Role-based authorisation | Roles in Auth custom claims, mirrored in `users`; both the claim **and** the live profile are checked by every privileged function; rules check the claim |
| No role escalation | `users` is unwritable from browsers; `registerStudent` always creates a pending student; only `adminCreateUser/UpdateUser` (admin-only) set roles; admins cannot change their own role/status |
| Admin SDK secrets | Only used in Cloud Functions and local scripts that read credentials from your environment; nothing in `public/` |
| Server-side attendance | `markAttendance` is the only code that creates a `present` record; the client sends QR text + GPS only |
| QR security | 32-byte per-session secret; HMAC-SHA256 token (132 bits) rotating every 30 s; constant-time compare; current + previous window only |
| Expiry | Server-clock expiry; the teacher UI and a 5-minute scheduler both close expired sessions |
| Duplicate prevention | Deterministic document id + transactional `create()` |
| Eligibility | Student must be in the session's class snapshot and still in that class |
| Input validation | Every function validates type, length and format; ids supplied by clients are pattern-checked; rules validate master data and settings ranges |
| Output safety | All user data is escaped before rendering; CSV export neutralises spreadsheet formulas; Excel writes text cells |
| Audit | Server-written logs for user changes and master-data/settings changes; actor cannot be forged because rules force `updatedBy == auth.uid` |
| Safe errors | Functions return friendly messages and log details server-side only; vague message for QR failures |
| Headers | `nosniff`, `X-Frame-Options: DENY`, strict referrer policy, permissions policy limiting camera/geolocation to the site |

## Known limitations (be honest with your institution)

1. **GPS can be spoofed.** Browser geolocation is reported by the device. Treat it as a deterrent, never as proof.
2. **Relay attacks.** A student inside the class can photograph/stream the QR to a friend outside; the 30-second rotation shortens the window and the friend must also fake GPS. Stronger options: shorter windows, teacher spot checks, Wi-Fi/BLE beacons, or a native app with device attestation.
3. **Token lag.** After an admin changes a role/status, privileged functions react immediately, but a browser's already-issued token can still *read* Firestore data its claims allowed until it expires (≤ 1 hour).
4. **No built-in rate limiting.** Enable App Check and keep `maxInstances` low; add budget alerts. `registerStudent` is public (accounts stay inactive until approved).
5. **Shared devices.** Anyone with a student's unlocked phone can mark attendance as that student.
6. **Third-party scripts** are loaded from public CDNs (Bootstrap, Chart.js, QR, PDF, Excel libraries, Firebase SDK). Pin versions (done) and consider adding Subresource Integrity hashes or self-hosting them.
7. **SheetJS `xlsx@0.18.5`** has known issues when *parsing* untrusted files; this app only *writes* Excel files. Do not use it to open uploaded spreadsheets.

## Recommended hardening

* Enable **App Check** and enforce it; restrict the Web API key to your domains.
* Add a **Content-Security-Policy** header in `firebase.json` once you have decided whether to self-host libraries.
* Require strong passwords; consider multi-factor authentication for admin accounts.
* Schedule Firestore backups; review the audit log periodically; remove accounts of leavers.
* Keep dependencies updated (`npm audit`, `npm --prefix functions audit`).

## Privacy

Each present record stores the student's **latitude, longitude, accuracy and distance** at check-in, plus a truncated user agent.
This is personal data. Tell students what is collected and why, restrict admin access, define a retention period (for example
delete location fields after the semester), and follow the data-protection rules that apply to your institution.
