# P1 integration review · 2.0.0-dev.9

This is a local CSE development build. Use invented data and a separate browser profile for each actor. Use Node 24, run `npm ci`, then follow [identity setup](p1-identity.md). Keep all credentials and generated files private.

## Walk through one class

1. In [Records](p1-records.md), import students and faculty. Check the preview, duplicates and status. Use an active CSE student in semester 3 or higher. Link an existing account from the directory or use **Create accounts from records** on the HOD dashboard. Check the selected identifiers and enter a reason. Each batch supports 25 new accounts within the shared directory input limit of 12,000 accounts. Find temporary credentials in the operator's private `data/private/outbox`. Complete first login separately for each account.
2. Approve a [calendar, scheme and batch](p1-academics.md). Configure [subjects, teaching duties and enrolment](p1-courses.md). Use the timetable coordinator to schedule the class and the HOD to [publish its week](p1-timetable.md). Check the student and faculty schedules in India time.
3. Open [Attendance](p1-attendance.md) online as the assigned teacher. Disconnect after loading the class, mark attendance, queue the register, then reconnect. Check that the server records the session once. Offline drafts need the same browser session. Sync before changing roles, signing out or the eight-hour session limit. The app cannot start from a closed browser while offline.
4. Enter [internal assessments](p1-assessments.md). A private draft should remain hidden from the student. Submit it and compare the provisional total in the student dashboard with the register. Request and independently review a correction. Check the revised total, history, printed summary and workbook export.
5. Link an active faculty profile with both faculty and mentor grants. In the HOD workspace, choose **Assign or remove mentors**, select students and the mentor, give a reason and confirm. An imported mentor ID alone grants no access. Switch to the mentor role. Only assigned students' academic summaries should appear. Remove the assignment as HOD and refresh the mentor view. The next server read should return no data for that student.
6. Check each role separately. A pending count opens its source module for review. Student and mentor views support search and printing. The overview reloads on return to the tab, on manual refresh and each minute while visible. A role switch replaces the view. Admin sees account statistics. Lab staff see published practical schedules without a class roster.

## Repeat the checks

Use a fresh, disposable checkout with no local configuration or private data. The identity runner creates and cleans its own synthetic fixtures.

```sh
npm ci
npm run check
npx playwright install chromium
npm run test:identity
```

| Area | Evidence in the repository |
| --- | --- |
| Foundation and access | Unit tests for auth, identity and the optional sandbox adapter. Browser tests for login, anonymous access, role switching and authenticated requests. |
| Records and academic rules | Records and academics suites cover import, rollback, approval, versioning and first-year boundaries. |
| Allocation and timetable | Course tests cover assignments, conflicts, publication, enrolment and scope. |
| Attendance and IA | The courses browser scenario connects a published class, offline replay, marks, corrections, reports and role dashboards. Integration tests include attendance and grouped marks examples. |
| Persistence and recovery | Database tests run migrations 001–009 against an isolated PostgreSQL engine. Integration tests verify snapshot restoration, repeat daily runs, tamper rejection and refusal to overwrite. |

## Restore a local snapshot

Set `SIET_BACKUP_PASSPHRASE` privately in the operator environment using a unique random secret of at least 20 characters. Keep a separate protected copy. Stop the preview before a manual recovery drill. From an initialized synthetic checkout run the following commands with new destinations.

```sh
npm run backup:synthetic -- backups/drill.siet
npm run restore:synthetic -- backups/drill.siet backups/recovered
```

Compare the recovered `identity-v2.json` with the original under `data/private`. The recovery directory must be new. For an application check use an isolated copy of the matching development build with the original synthetic environment and an empty private data directory. Place the recovered state there before starting the server. Sign in again and compare the class history, attendance and IA totals. Protect and remove decrypted drill copies after review. The archive contains credential hashes and records. Outbox messages, environment settings and browser queues are excluded.

Run `npm run backup:daily` for a verified daily snapshot or keep `npm run backup:daily -- --watch` running for daily checks at midnight IST. The runner verifies an existing same-day archive, retries failures and records outcomes under `backups/synthetic/runs.jsonl`. It requires an operator-managed process and private storage. No scheduled process is installed automatically.

## Production gates

The application uses a single-process local store. The SQL tests exercise schema constraints and denial of direct access. Hosted database integration, production access controls, managed backup and disaster recovery, private file storage, external delivery, load and security review, accessibility testing, migration reconciliation and institutional acceptance remain open. Obtain approved regulations, worked examples, official export formats and SIET authorization before any real records or deployment. Pending approvals in the requirements register remain unchanged.

University results, complete leave and OD workflows, parent delivery and other later-phase integrations follow the [development plan](../design/technical/development-plan.md).
