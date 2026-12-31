# Access review · 2.0.0-dev.20

Synthetic CSE workspace only. This review covers the application layer. Hosted authorization policies, real identity providers and institutional security approval remain open.

## What to check by role

| Active role | Expected responsibilities | Boundary to verify |
| --- | --- | --- |
| HOD | CSE operations, approvals, departmental appointments | No editing another department, privileged accounts or the signed-in account through the directory |
| Super Admin | Institution account administration and academic catalogue setup | No student attendance, assessments, counselling or financial records through the admin role |
| Faculty | Own profile and classes, timetable, attendance, IA and course work | Course and lab assignments determine access to individual students |
| Student | Own profile and grades, enrolled classes, personal services | A classmate’s confidential data must stay out of screens, reports and downloads |
| Mentor | Assigned mentees and eligible requests | Mentee reassignment or a lost grant removes access to the previous group |
| Coordinator | Selected activity and common department services | Exam management and IA review are separate. Grievance review is category-specific |
| Office | Common services and the selected administrative assignment | Finance, record preparation and document processing use different assignments |
| Lab | Assigned laboratories, equipment and common services | Subject preparation requires a separate responsibility. Laboratory access requires allocation |

## Temporary appointments

1. Open **Access management → Open directory** as HOD or Super Admin. Select the account and **Assign temporary role**. Coordinator, office and lab appointments offer only supported choices for that role. Already active choices are omitted. Mentor, HOD and administrator appointment labels are descriptive. They cannot assign students or extend access to other departments.
2. Choose an expiry in **India Standard Time** and enter a reason. Check the displayed appointment after saving. An assignment change ends the affected user's sessions. A new privileged role also requires MFA. Sign in again and select the assigned context.
3. Use **Assignments ending within 7 days** to review upcoming expirations in the current directory snapshot. Refresh before acting. To withdraw one assignment, select **Revoke role**, check the responsibility and give a reason. Other current assignments remain on the account.
4. **Recent access changes** shows up to 20 permitted identity events. The full server history is retained separately. Academic, counselling, report and financial workflow reasons stay out of this directory view. Older grant events may omit scope or end time.
5. Existing appointments are preserved. Review any historical free-text duties against the [responsibility list](../../src/shared/responsibilities.ts) and replace obsolete ones using the normal revoke and grant workflow. First-year handover remains a separate first-year office context.

## Session and report checks

Open the same workspace in two tabs. Switching roles or signing out in one tab should close the previous view in the other. Reopen it to use the current role. The signal carries no account or session details. When broadcasting is unavailable, the workspace rechecks on focus, visibility change, reconnect and a one-minute interval while visible. The server checks the current session on each authorized operation. A device without connectivity cannot learn of a remote revocation until it reconnects. Local expiry still applies. See [offline recovery](persistence-offline.md).

The report worker checks both owner and recipient when a job is due. Expired or revoked grants, disabled accounts and compulsory password replacement stop delivery. Review stopped schedules after eligibility is restored. A previous download on the device cannot be recalled.

## Evidence and remaining work

- [Role boundary tests](../../tests/unit/role-boundaries.test.ts) cover eight base roles, department separation, expired or withdrawn assignments, changed scopes, operation receipts, time conversion and directory history.
- [Identity tests](../../tests/unit/identity.test.ts) exercise assignment, expiry and revocation with signed-in synthetic accounts. [Report tests](../../tests/unit/reporting.ts) exercise scheduled access changes.
- Chromium scenarios cover [two tabs](../../tests/e2e/access.spec.ts), [responsibility selection](../../tests/e2e/identity.spec.ts) and [attendance recovery](../../tests/e2e/courses.spec.ts).

Run `npm run check` and, in a clean disposable checkout with Chromium installed, `npm run test:identity`. Review all grant combinations, hosted storage policies, real-device recovery and sign-off with SIET before closing the access and security release gates.
