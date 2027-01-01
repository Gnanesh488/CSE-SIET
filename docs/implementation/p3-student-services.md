# P3 · Student services

This development build uses synthetic CSE records. Keep personal details, clinical information, real grievances and employment documents out of the demo. The [coverage register](p3-coverage.csv) maps 123 requirements to their review locations and limits. A preview still needs institutional testing.

## Set up a walkthrough

1. Follow [identity setup](p1-identity.md) and [P1 integration](p1-integration.md). Link active student profiles in semester 3 or later and at least two active faculty profiles. Keep first-year records separate.
2. Set up a class with enrolled students and teaching duties. Publish sample exam results in [Academic services](p2-academic-services.md) for CGPA and backlog checks.
3. Grant specific responsibilities with expiry dates. Switch to the relevant role before each step. Use separate browser profiles for the reviewer and student.
4. Open **Workspace → Academic services**. Use a service tab, open the relevant group, complete the form and confirm. Times use IST. Refresh after another user changes the records. Check the latest values before resubmitting.

| Service | Coordinator scope | Who else participates |
| --- | --- | --- |
| Mentorship | No coordinator | HOD, faculty with mentor grant, assigned student |
| Cases | `grievances:academic`, `grievances:conduct`, `grievances:facilities`, `grievances:other`, `grievances:escalate` | Eligible filers and one routed handler |
| Feedback | `grievances:surveys` | HOD and eligible students |
| Projects | `projects:manage` | Team, guide, assigned reviewer, HOD |
| Placements & internships | `placements:manage` | Student and HOD with different document permissions |
| Clubs & achievements | `activities:manage` | Student, assigned faculty, club lead, HOD |

An administrator grant alone gives no access here. Always check the selected role. Private file links are rechecked against the current screen before retrieval. The usual Excel and print controls exclude counselling notes and are unavailable for grievances. Authorized viewers can still copy information. Keep downloaded files private.

## Mentorship

The HOD can select individual students or a group in the P1 workspace. In Mentorship, review the suggested distribution of unassigned students and confirm it with a reason. Check the attendance, IA and result summaries for each mentee. A flag is a prompt to review the original records.

A student can propose a meeting. The assigned mentor can accept it, schedule a parent meeting, record shared outcomes and set follow-up dates. The dashboard counts pending requests and due follow-ups. Parent communication history shows delivery metadata. Use the separate private note form for confidential material. Only the author with the matching current mentor grant and assignment can view that note through this service. Reassign the student and check that neither mentor can access the previous private note after handover.

## Grievances and surveys

A confidential case supports evidence. For an anonymous case, copy the private code **before submitting**. Keep identifying details out of the text. No attachment is accepted. The code is required to track replies, rate the resolution or request reopening. It cannot be recovered. Someone with the code and access to the service can use it. A handler cannot open an anonymous case from a second role.

Choose the category and priority. Enter a staff login ID to exclude a conflicted handler. Routing uses an active category grant with HOD fallback and an escalation contact. Assign independent reviewers before testing. The development deadlines are one day for urgent, three for high and seven for normal priority. The app checks escalation on access. Reminders appear in the workspace. Test after expiry and after a grant change.

Under **Grievances & surveys**, the HOD or a coordinator with the Feedback surveys responsibility can open a survey. Enter 1–12 distinct questions, one per line, with up to 360 characters each. Choose a course for faculty and course-end feedback. Enrolled students can respond. Department surveys cover the eligible student population.

Students rate every question from 1 (lowest) to 5 (highest) and submit the whole form once. The closing date is inclusive in India. The server keeps per-question totals apart from the duplicate-response check. Vote receipts omit names and answers. The HOD and survey coordinators can see each mean only after closure with at least five responses. Historical single-question forms keep their original scores. Identity and timing may still be inferred from infrastructure logs or small cohorts. The local store and backups are accessible to operators. Independent privacy review is required before any real use.

## Projects

Propose a mini or major project for an enrolled class. Enter teammate USNs. Each invitee must accept before guide allocation. The guide reviews the team, title and proposal. Review overlapping words in the proposal with a human reader. This check covers local proposal text only.

Track milestones, progress, links, reports, presentations and guide feedback. Schedule each review with a rubric, maximum and one independent reviewer. Use additional rounds for other reviewers. Once all reviews are marked and a report is present, the HOD can approve the mean of the review percentages. A standalone project uses 100 points.

For IA, configure an open **Project** component and assign a guide who teaches the relevant section and all team members for that component. Select it during approval. The guide submits the scaled team mark to IA. For example, 16/20 gives each member 40/50. Draft, locked or previously submitted marks block transfer. Follow the existing IA review and correction process. Completed records support exhibition scheduling.

### Verify a transfer

1. Reviewers open **Project reviews due** after the scheduled time. When a team submits a report and every review has a score, the HOD sees **Project scores awaiting approval**.
2. The HOD checks the scaled value displayed beside the IA component. The synthetic calculation weights each review equally, averages the exact score-to-maximum ratios and rounds the scaled result half up to two decimals. For a maximum with more than two decimals, the result cannot exceed the maximum. SIET still needs to confirm the rule. Existing approvals keep their original value.
3. The assigned teaching guide opens **Project marks ready for IA**. A draft, unresolved correction, existing entry, missing teaching permission or closed entry blocks the whole team. If the register changes during review, reopen Projects before submitting. The transfer records the original approval and uses the standard IA submission process. Locking and publication still require their existing reviews.
4. Check **Project IA reconciliation** under Projects or Reports. Each row shows the approval, current IA entry, component stage and comparison. The HOD sees the department, the guide needs component access to the team and each student sees only their own entry. A project coordination or panel assignment alone gives no access to individual IA marks.
5. **Project IA checks** flags differences and blocked transfers. Check drafts and pending requests in Internal assessment. An approved individual correction can legitimately differ from the original team score. The comparison stays visible while the values differ. It never replaces the correction or changes the original approval. A missing allocation requires review by the HOD.

Fresh synthetic workspaces include ten completed panel reviews across twelve projects. Existing workspaces keep their original history. Use a course with an open Project component for an IA transfer exercise. The seeded courses use test, assignment and laboratory components, so their project scores are standalone.


## Placements and internships

Students upload a sample résumé and control coordinator access. Create a company and an opportunity with semester, CGPA, backlog, registration and drive rules. Required academic checks depend on published results. Confirm eligibility with the placement office before relying on it. Registration requires a shared profile. Record rounds, interviews and multiple offer letters. Students and placement coordinators can review individual job documents. HOD batch summaries count a placed student once and show verified offers separately.

Register an internship with an organization and dates, review the request, add progress, submit completion evidence and evaluate it. Record higher education or entrepreneurship separately. All actions stay in the local workflow. No employer receives applications or messages.

## Clubs and achievements

Submit an achievement with evidence. An authorized verifier checks it, records a reason and awards points. Approved entries populate the student's portfolio. Create a club, assign a faculty coordinator, register members and announce a workshop or seminar. Register before the event, record presence after it begins and collect feedback. Check the event report and supporting files. After verification, present attendees can download a sample HTML certificate and print it from a browser. Official signing, numbering and revocation belong to P4.

## Verification and release limits

Run `npm run check` and `npm run test:identity` in a disposable checkout with Chromium installed. See [unit scenarios](../../tests/unit/student-services.ts), [browser workflow](../../tests/e2e/courses.spec.ts) and [database checks](../../tests/unit/db-foundation.test.ts). Test with dummy uploads only.

The application still uses a local synthetic store. The [schema migration](../../supabase/migrations/202612300011_student_services.sql) prepares two private append-only tables with forced row-level security. Hosted persistence, independent anonymous intake, secure attachment screening, live notifications, formal academic validation, user acceptance and deployment approval remain release gates.
