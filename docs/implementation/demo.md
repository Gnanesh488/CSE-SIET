# SIET CSE local demo

The demo runs on one computer. It saves fictional records as local files and simulates notifications. No hosted database, provider account or deployment is needed. Share only the browser window during a presentation.

## Start on Windows

1. Install Node.js 24 with npm. Extract the entire ZIP into a short local path such as `%USERPROFILE%\CSE-Demo`, outside OneDrive. Open the folder containing `package.json`.
2. Double-click `START-DEMO.cmd`. With the source ZIP, the first launch needs internet access to install dependencies. The launcher checks the packages before opening the demo. Generating the initial records can take a few minutes.
3. Wait for **Ready**, then open [the demo login](http://127.0.0.1:3001/login). Keep the terminal open and private. Click a role or choose a student or faculty member from the list. Enter the matching password shown in the terminal.
4. After presenting, press Ctrl+C in the terminal. Next time use the **same folder** and launch again. Sign in with the same credentials. A newly extracted copy starts with its own data.

For a terminal launch, run `npm ci` once and then `npm run demo`. Run only one copy in the project directory. The browser connects to a local Next.js process on this computer. Pages may take a moment to compile on first use.

## If installation stops

- `ECONNRESET` means a connection dropped. Retry on a stable connection or a mobile hotspot. The launcher reuses cached downloads and limits simultaneous connections. The npm update notice and deprecation warnings do not require an npm upgrade to start this demo.
- For `EPERM`, close other processes using the project and extract the ZIP into a fresh local directory outside OneDrive. Keep the original directory if it contains work. Move the entire `data/private/demos` folder to the new copy before launching if you need the same records. Leave the old node_modules directory behind.
- A missing `jiti` after a failed installation indicates the package set is incomplete. Rerun the launcher to install the locked dependencies together. It stops if npm returns a failure code or dependency verification fails.
- In Command Prompt, `START-DEMO.cmd --verify-only` checks the install without downloading or launching. `START-DEMO.cmd --install-only` can install and verify dependencies in advance. Both return a nonzero code on failure.

## Accounts

The demo has 50 CSE students, 10 faculty and five supporting accounts. Each faculty member also has the mentor role and five mentees. First-year management stays separate. Each student has four subjects, attendance and internal assessment records.

| Year | Semester | Section A | Section B | Example logins for A and B |
| --- | --- | ---: | ---: | --- |
| 2 | 3 | 9 | 9 | DEMO-STUDENT, DEMO-STUDENT-10 |
| 3 | 5 | 8 | 8 | DEMO-STUDENT-19, DEMO-STUDENT-27 |
| 4 | 7 | 8 | 8 | DEMO-STUDENT-35, DEMO-STUDENT-43 |

The terminal lists the six examples above, DEMO-FACULTY and the five supporting accounts. To show all 65 original credentials, stop the app and start it with `npm run demo -- --all`. Changed passwords take precedence. For HOD and Admin, add the private setup key to a time-based authenticator once and use its current code when prompted. The setup keys persist across launches.

## Dashboard

All eight roles open directly on their dashboard. The top navigation stays visible on module pages. Open **More** for secondary tools, or use **Menu** on narrow screens. The bell shows active circulars and reminders. Select your initials to change your role or responsibility and to sign out. Sync offline work before switching roles.

Faculty can use **Mark attendance** on a current class to open its register. **Internal Marks** opens assessments. **Assignments** opens coursework and resources, and **Study materials** jumps to the resources section.

To keep existing local demo data, sync drafts, stop the old app and copy its entire `data/private/demos` folder into the same location in the newly extracted project before first launch. Keep the original as a backup.

## Walkthrough

| Account | What to show |
| --- | --- |
| DEMO-FACULTY | Open Attendance. In a fresh workspace the pending Data Structures class has nine students. Mark everyone present, change one to absent and submit. |
| DEMO-STUDENT | Sign in using a separate private window. Check personal attendance, submit the Data Structures extension before its deadline and try the quiz. |
| DEMO-FACULTY | Open Assignments. The earlier Data Structures practice assignment starts with eight submissions, five evaluated and three awaiting evaluation. |
| DEMO-FACULTY → Mentor | Select your initials and switch to Mentor to inspect the five assigned students and follow-up plans. |
| DEMO-STUDENT-35 | Check semester 7 results and illustrative GPA in Exams. |
| DEMO-HOD | Compare a current attendance preview with the saved snapshot in Reports. |
| DEMO-COORDINATOR | Switch responsibilities to review courses, marks, exam schedules or accreditation checklists. |
| DEMO-OFFICE | Review document and certificate requests. |
| DEMO-LAB | Review the four labs, stock and equipment records. |
| DEMO-ADMIN | Show account management and permission boundaries. |

The local seed contains 12 subjects, 24 section allocations, 200 enrolments, 48 assignments, 24 quizzes, 24 projects, 50 internships and 14 saved HOD reports. The scheme and academic results are illustrative. The separate service validation fixture uses a smaller fixed dataset.

## Keep your work

- Submitted records, uploaded files and report snapshots are saved under `data/private/demos/<folder-id>/identity-v2.json`. The local outbox stays under the same workspace. Original demo passwords and setup keys are stored in the adjacent private `accounts.credentials.json`. Keep this folder private, even when sharing the project ZIP.
- The launcher reads `data/private/demos/current-cse.json` to reopen the current workspace. If a saved file is damaged, it stops instead of silently replacing your work. To make a private backup, stop the app and copy the entire `data/private/demos` folder, including the pointer. Do not commit it to GitHub.
- Offline attendance drafts stay in that browser until synchronized. Sync them before signing out, moving computers or changing workspaces. Unsaved forms and active sign-ins do not survive a restart.
- The timetable covers four weeks around creation. Real time continues after closing the app. Deadlines and editing windows can expire. To prepare a fresh calendar, stop the app and run `npm run demo -- --fresh`. This makes a new default and keeps older folders. Use `npm run demo -- --session=FOLDER-ID` to open an earlier dev.36 workspace for one run. Replace FOLDER-ID with the directory name printed on launch.
- Use fictional data only. The demo has no production authorization and should stay on the loopback address.

## CSE tools

Sign in to the dashboard and open **More** on desktop or **Menu** on a phone. Start typing the tool name to filter the list.

- **Staff attendance** records one daily check-in and check-out per staff account across roles. The HOD can correct the register with a reason. Approved leave takes precedence. Dates and times use IST.
- **Live classroom** lets faculty open a timed poll for a section or lab group. Students answer once. Faculty see response counts and participation, and students see totals after closing. Keep the page open for updates.
- **Online exams** lets faculty schedule an exam window, reuse their own questions and release scores after closing. Choices, exact-set multiple answers, true or false and case-insensitive short answers are graded automatically. Each student submits once before the shared deadline. Keep the page open until submission is confirmed. These scores are separate from official internal marks.
- **Incidents & trends** shows reporting faculty their own observations for assigned learners. Mentors see current mentees. The HOD can review the department and reopen a resolved case. Counts describe observations and do not assign behaviour scores.
- **Faculty reviews** lets faculty record strengths, development needs, a dated goal and progress. The HOD adds a rating and feedback, and can close a completed goal.
- **Parent sign in** uses the student account ID and a separate private code. Fresh demos print the first original code in the private terminal. Use `npm run demo -- --all` for the other original codes. The HOD can issue, replace or revoke codes in **Parent access** after contact and consent verification in **Parent communication**. Codes expire in 90 days. The read-only portal ends after 15 minutes. It checks the current student, guardian and consent on each refresh. It excludes private case notes, draft grades and other students.

Existing demo folders retain their data. Example polls, papers, family codes and history are only seeded in new workspaces. A new workspace can be created with `npm run demo -- --fresh` after stopping the app. No real messages are sent. These are local synthetic workflows only.
