# Feature guide

## Everyone
* **Sign in / sign out**, password reset by email, role-based redirect to the right dashboard.
* **Student self-registration**: creates a *pending* account; nothing works until an admin approves and assigns a class.
* Responsive layout (sidebar collapses on phones), toasts, confirmation dialogs, form validation, loading indicators, keyboard-accessible navigation.

## Administrator (`/pages/admin.html`)
| Area | What you can do |
|---|---|
| Dashboard | Totals (students, teachers, classes, subjects), today's attendance/present/absent/%, 7-day chart, today's doughnut, recent activity |
| Students / Teachers | Add, edit, search/filter, **approve** pending students, deactivate/reactivate, reset password. Deactivation signs the user out and blocks access immediately; records are kept |
| Departments, Classes, Subjects | Add, edit, deactivate (nothing is deleted). Renames propagate to assignments |
| Assignments | Give a teacher a class + subject; reassign; unassign |
| Attendance | Browse all records by date range, class, subject, status, student; shows distance and GPS accuracy per check-in |
| Reports | Daily, weekly, monthly, student-wise, subject-wise, class-wise, teacher-wise — PDF and Excel |
| Audit log | Who changed what, and when (written by the server) |
| Settings | College latitude/longitude (button fills it from your device), radius, max GPS accuracy, default session length, QR refresh interval, timezone |

## Teacher (`/pages/teacher.html`)
1. **New session** → choose class+subject and length → **Start**.
2. Show the **QR** on a screen/projector (full-screen button). It refreshes automatically.
3. Watch **Present / Absent** update live; "Absent" shows *Not yet marked* until the session closes.
4. **Close session** (or let the timer do it): everyone without a record is marked absent.
5. **History** lists past sessions with CSV download; **Reports** gives PDF/Excel for your own classes.

## Student (`/pages/student.html`)
* **Dashboard:** overall % ring, present/absent days, lectures attended, subject-wise bars (red below 75% with "attend the next N classes"), live-session banner, monthly calendar, recent records.
* **Scan QR:** *Start scanning* → allow camera and location → point at the teacher's screen. A live card shows your distance from the college, the allowed radius and GPS accuracy. Result screen explains success or the exact reason for rejection. Manual code entry is available if the camera fails.
* **History** by month/subject/status, **Calendar** (tap a day), **Profile** (read-only).

## Why a scan might be rejected
| Message | Meaning |
|---|---|
| QR code is invalid or has expired | Old screenshot/photo (older than ~2 refresh intervals) or wrong session |
| This attendance session has ended | Teacher closed it or time ran out |
| You are not enrolled in the class | Wrong class or class changed after the session started |
| Your attendance is already recorded | Duplicate scan |
| GPS accuracy is too low | Move near a window/outdoors; the card updates live |
| You appear to be N m from the college | Outside the admin-set radius |
| Location permission was denied | Allow location for the site in browser settings |
