# Five-minute SIET department demo

This local walkthrough uses fictional records. Keep the terminal off the projector and share just the browser window.

## Start

1. Install Node.js 24 with npm. Extract the ZIP into a new folder. Open the directory containing `package.json`.
2. On Windows double-click `START-DEMO.cmd`. It runs the dependency installer on a fresh copy. Alternatively run the commands below in a terminal. Internet access is needed for the initial install.
3. Wait for **Ready**. Open [the demo login](http://127.0.0.1:3001/login). Click a role to fill the identifier and enter its password from the terminal. For the second student, type the identifier manually.

```sh
npm ci
npm run demo
```

Do not run a second Next development server in this directory. If you already installed these dependencies, only the second command is needed. The first visit to a page can take a moment while it compiles.

## Walkthrough

| Account | What to show |
| --- | --- |
| DEMO-FACULTY | Open Attendance. The pending Data Structures class has 12 students. Mark all present, change one student to absent and submit. |
| DEMO-STUDENT | Use a separate private browser window. Check attendance, then open Coursework & resources and submit the Data Structures extension before its deadline. Try a practice quiz and the open department survey in Grievances & surveys. |
| DEMO-FACULTY | Reload Coursework & resources. Check the new receipt under the extension. The earlier practice assignment has 11 submissions, 8 graded and 3 awaiting evaluation. |
| DEMO-FACULTY → Mentor | Switch Role context to Mentor. Inspect the two assigned students and their follow-up plans. |
| DEMO-STUDENT-13 | Sign out in the private window and sign in with this semester 5 account. Open Exams and inspect Academic progress, six course results and the illustrative GPA. |
| DEMO-HOD | Open Reports to review 14 saved report templates and their snapshots. Compare the current attendance preview with the initial snapshot. |
| DEMO-COORDINATOR | Switch responsibilities to review courses, exam schedules or accreditation checklists. Select Feedback surveys to see the three per-question means for each of 12 completed course surveys. |
| DEMO-OFFICE | Select document responsibilities and inspect certificate requests. |
| DEMO-LAB | Review the two labs, stock and equipment records. |
| DEMO-ADMIN | Show account management and permission boundaries. |

For HOD and Admin, manually add the corresponding setup key from the private terminal to a time-based authenticator and enter the current code when prompted. Each restart generates new keys. To see the entire class directory with credentials, use `npm run demo -- --all` instead of the default launch command.

## Data and reset

The two cohorts contain 24 students with 144 enrolments across 12 subjects taught by 12 faculty. The generated history includes 24 assignments, 142 receipts, 12 quizzes, 120 published exam results, 12 projects, 24 internships, 12 grievance cases, 72 anonymous responses across 12 closed surveys, one open survey and 12 sample criteria each for NBA and NAAC. Some work is deliberately pending. A student's screen is limited to that account's records.

The practice calendar rolls with the local date in India. It includes weekends so there is an open class to demonstrate on any day. The four timetable weeks span two previous weeks, this week and next week. The DEMO-CBCS scheme, marking rules, approvals and historical evidence are illustrative. No messages are sent to parents or external services.

Press Ctrl+C to stop. Each launch creates a new directory under `data/private/demos/`. Changes persist in the current run and older runs remain separate. The launcher never overwrites the ordinary synthetic preview. Keep generated files, passwords, authenticator keys and offline rosters private. Do not put real records into this demo or use it as a public deployment.

## Verification

Run `npm run check` to check the application and synthetic fixtures. In a clean disposable checkout with Chromium installed for Playwright, run `npm run test:identity` for the browser walkthroughs. That command rejects existing private data and environment files. Its demo group uses the same generator with a separate test port.
