# Interaction design and annotated wireframes

**Baseline 1.4 — proposed screens, not rendered application.** Illustrative labels and values are synthetic or placeholders, not real departmental information. The page IDs link to the [page inventory](page-inventory.csv) and the action names to the [screen/action map](screen-action-map.csv). Every action requires current server entitlement and matching resource state.

## 1. Shared shell and layout sketches

Desktop workbench (representative faculty role):

```text
+---------------------+------------------------------------------------------------------+
| SIET · CSE           | Dashboard      [Search authorised records]   Faculty v   Bell   |
|                     +------------------------------------------------------------------+
| Overview            | Today · [Date]                          [Academic year / Term]  |
|   Dashboard         | +---------------+ +--------------+ +-------------------------+  |
|   Notifications     | | Today's classes| | Pending marks| | Attendance to submit    |  |
| Schedule            | | [N]            | | [N]          | | [N]   [Open sessions]  |  |
| Attendance          | +---------------+ +--------------+ +-------------------------+  |
| Assessment          | Today's timetable                | Pending work               |
| Learning            | Time / course / room / status     | Due date / task / status   |
|   Assignments       | [View timetable]                  | [Open task]                |
|   Study materials   |-----------------------------------+----------------------------|
|   Lesson diary      | Syllabus / workload                Exam duties / deadlines    |
| ...                 | [Scoped accessible chart + table]  [List]                    |
| [Collapse sidebar]  | [Last updated]                                                 |
+---------------------+------------------------------------------------------------------+
```

Mobile equivalent: role and department remain visible; avoid forcing the user to pan the shell.

```text
+----------------------------------+
| SIET · CSE    Faculty v   Bell    |
| Dashboard        [Menu] [Search] |
| Today · [Date]     [Term filter]  |
| +------------------------------+ |
| | Next class                   | |
| | [Time] · [Course] · [Room]   | |
| | [Open attendance]            | |
| +------------------------------+ |
| Pending work                     |
| [Attendance] [Marks] [Tasks]     |
| Today's timetable (list)         |
| Upcoming deadlines (list)        |
| Updated [timestamp]              |
| Dashboard | Schedule | More      |
+----------------------------------+
```

For each role replace cards and quick actions with the authorized widgets and routes specified in dashboard inventory. Student dashboard never shows an attendance-mark button. HOD may inspect departmental summaries, not private notes unless granted. Lab staff working without an attendance grant see their schedule, not the marking page.

### List/detail workbench

```text
[Page name]   [Current scope]                    [Primary authorized action]
[Search] [Term] [Section] [Status]                [Clear filters] [Export*]
[Column headers] [Sort] [Rows per page]
[Checkbox*] [Identifier] [Name] [Relevant fields] [Status] [Actions]
[Pagination / next]                             [Selection count and scope]
Detail panel: source/version, allowed fields only, linked history, permitted actions
```

*Only when permission and selection semantics permit. Bulk actions explicitly show whether selection is current page, selected records or whole authorized query; confirm after server validation. Never use unrestricted select-all. Filter changes reset incompatible selection and request cursor.

## 2. Sign in and role context (UI-01–08)

1. Enter USN or employee ID and password. Login uses provider verification, uniform invalid-account message, no public registration. Identifier field has suitable input/autocomplete, password visibility control and accessible errors.
2. If required, change temporary password using restricted onboarding session, then privileged MFA. Do not render app data until all gates complete. Recovery request and completion use generic status and verified token; no token in URL.
3. Load session, eligible roles and memberships. If one context, go directly to allowed dashboard; if multiple choose/view active role. Server retains exact grants. On switch, close sensitive panels, discard unauthorized cache, warn about allowed unsaved edits, refresh role-specific routes and data. The department picker never reveals unauthorized department membership.
4. Role dashboard shows authorized overview; sign out revokes session and clears private/offline cache. On expiry, protect queued offline drafts, respect expiry/wipe policy, and require reauthentication before processing; no automatic unauthorized replay.
5. Errors: wrong credentials, throttling, inactive account, provider unavailable, expired challenge, wrong code. Show safe recovery path—not identity enumeration. Preferences are user-owned; mandatory information cannot be disabled.

## 3. Master records, allocations and import (UI-15–22, 74)

Office/authorized coordinator chooses term/scheme, download official template, stage file, validate and preview errors. Preview contains exact permitted rows, missing columns, duplicates, conflicts, proposed changes and per-row disposition. Choose correction and re-upload or apply validated batch within current scope. Show actual progress and outcomes, not completed until worker confirms. On controlled rollback show affected changes and whether finalized/downstream records block rollback. Preserve import history and audit.

Manual student/faculty entry uses staged validation, core identity and restricted personal fields separated, duplicate identifiers normalized per approved institutional rule. Self contact update is distinct from official correction; verified contact change is not automatic identity change. HOD/authorized reviewer approves official changes, promotion/transfer with scope, source, rule and impact; never lose historical semester/section. Faculty profile edits and account activation are separate permissions.

Academic structure requires effective scheme, semester, year, section, batch and course; course assignment shows lecture/tutorial/practical hours, faculty/room conflicts, workload, lab and elective scope. Proposed course/allocations remain drafts until approved publication. Role selector and department scope do not override first-year separation. Historical views immutable; official formula not editable without a version/approval.

## 4. Timetable planning, workload and substitution (UI-23–26)

```text
Timetable / editor      [Term] [Section] [Draft version]       [Validate]
Day         Period 1       Period 2     Break       Period 3–4
Monday      [Course A]     [Course B]   [Lunch]     [Lab block]
Tuesday     [Add slot]     [Course C]   [Lunch]     [Course D]
...
[Conflict list: room / faculty / batch / hours]  [Show affected slot]
[Save/edit slot] [Optional candidate generation] [Review and submit/publish*]
```

Manual creation is operating default. Each slot editor selects course/assignment, section/lab batch, faculty, room, date/day/period, consecutive slots and applicable breaks; validate faculty, room, section, batch, working hours, course weekly hours and cross-department reservations. Conflict summary lists safe details and focus links; keyboard add/edit/remove alternative to drag-and-drop, no need to drag. Coordinator draft/validate; HOD publishes approved version/effective date after revalidation. Generated candidate queued (optional), does not replace draft or auto-publish. Published timetable shows cancellation/reschedule as status/version; notify affected individuals instantly via approved channels. Room booking separate permission and approval.

Workload: theory/tutorial/practical hours, assigned nonteaching duties, planned/actual, availability and overload thresholds. Staff leave identifies affected sessions. Coordinator/HOD manually proposes candidate, recommendation explains workload/availability and expertise; substitute accepts/rejects, authorized approval grants exact temporary session scope, expiry displayed. No medical documents. Declined/expired/unapproved substitution does not allow marking.

## 5. Attendance (UI-27–29) — high-use core flow

```text
Mark attendance / [Session]                  [Online] [Scope verified]
[Course] [Section or lab batch] [Date and period] [Roster count]
[Mark all present] [Reset selection] [Search enrolled student]
USN           Student         Current     Present  Absent   [Status]
[synthetic]   [Example 1]     Unmarked    ( )      ( )      —
[synthetic]   [Example 2]     Unmarked    ( )      ( )      —
[Marked / unmarked count] [Absent preview] [Draft timestamp]
[Save draft]                     [Review and submit]
```

- Choose actual conducted session using assigned teaching scope; cancelled/unconducted session cannot generate absence. Load current roster and version; initial unmarked state, explicitly set present/absent (mark-all then adjust), support consecutive periods using validated distinct sessions and lab batch. No silent default. Draft saved without publishing; draft stays separate from actual record.
- Validate every enrollment, no duplicates, complete status or explicit permitted alternative; preview totals and absentees, confirm exact session(s). Submit via current version/idempotency. Successful server response shows saved time and actual totals; no fake success on timeout. Student own view visible instantly after submitted, not after draft.
- Faculty authorized edit within 24 hours and unlocked; show server deadline/timezone, reason and last updated. After deadline or lock, route to discrepancy/correction request (student may raise own discrepancy), reviewer accepts/rejects with reason/evidence. Approved correction creates revision, not destructive overwrite.
- Student attendance detail: subject records, conducted/attended/absent, actual percentage, separate approved adjustments and adjusted/eligibility value only where verified rules permit. Separate leave/OD request status never means present. If conducted = 0, show “Not yet available”. Show future-class shortage prediction only with verified threshold and stated future-session assumptions.
- Offline: before loss of connection fetch authorized minimal manifest. Show downloaded session/expiry; local draft rows pending queue with own operation IDs/base version. Offline UI indicates unsynced, never implies student visibility. Auto/manual sync only on reconnect with still-active scope, ledger/lock/version checks. Per-item applied / duplicate / rejected / conflict / expired. Conflict panel shows safe server state, submitted draft reference and allowed request/reload/resolution, never last-write-wins. If authorization revoked suppress cached data and process according to approved expiry policy. Teaching diary/correction drafts local only until authorized online action contracts refined.
- Daily absent alert: backend sends verified consented parents daily, deduplicated; own attendance submission not proof of delivered message. Show safe delivery state only to authorized personnel. Export/report from report centre; no unauthorized roster/parent phone from attendance screen.

## 6. Internal marks and university exams (UI-30–35)

```text
Internal marks / [Course] [Assessment]     [Rule version] [Max: configured]
[Status: Draft / Submitted / Provisional / Verified / Locked / Published]
USN           Student             State            Score
[synthetic]   [Example 1]         Scored v         [ / max]
[synthetic]   [Example 2]         Absent v         —
[synthetic]   [Example 3]         Pending v        —
[Invalid cells / missing count]   [Import preview] [Save draft] [Submit]
```

- Authorized faculty select versioned assessment component and course, maximum/minimum, question/CO mapping, weighting/scaling and grading rules. Official academic configuration is reviewed/versioned. Unknown or unverified rule blocks official final calculation.
- Entry grid supports keyboard row/column navigation, per-student state scored, absent, pending, exempted and validated range/decimal precision. Scored zero is numeric 0, distinct from absent/pending. Uploaded spreadsheet preview errors and proposed changes; use same official validation as direct form. Draft, submit and official lock separate.
- Submitted internal marks become instantly visible to student as provisional. Authorized evaluator edit within 48 hours unless locked sooner; reason and revision history. Student may request own discrepancy. HOD/exam coordinator verifies and locks; controlled publication and parent notification only for authorized published assessment; post-lock amendment approved separately. Display actual state, source/version and last update. A displayed preview is not official unless server validates.
- Internal results show component values and formula provenance, missing data flags, best-of/weighted/scaled stage outputs where verified, minimum eligibility and final mark state. No marks in peer views, no client authoritative calculation, no inferred grade. Performance charts scoped; at-risk flags support intervention, not an official decision.
- Exam coordinator drafts internal/university timetable, rooms/seating, invigilation duties and attendance routing; only approved schedule published. Restricted question papers use separate purpose-bound screen, no answer key leakage. University results manual/validated import, source and revaluation history, verify official scheme/grades before SGPA/CGPA/backlog/eligibility display. Show pending/unverified if no official calculation, not 0. Preserve prior attempts.

## 7. Learning, syllabus and assignments (UI-36–42)

Faculty create subject assignment with marks, deadline, instructions, attachments, publish now/scheduled; enrolled student sees eligible list and deadline in institutional timezone. Submission type individual/team, text/files and clean upload state, receipt and history. Block late online submission; physical evidence status distinct. Group membership/eligibility checked, authorized resubmission only. Faculty rubric/feedback and evaluation, instant authorized student marks when submitted; IA integration server-side. Similarity screening consent/provider availability, human review and protected submission comparisons, never automatic plagiarism sanction.

Notes/resources: module/topic organization, publication, archive/version, resource search, protected preview/download, approved external links. Quiz builder (faculty) and learner question flow: keyboard focus, time/deadline, explicit submit, server evaluation, no answer key in client before allowed release. Discussion thread and reply with authorized participants, moderation, no confidential detail. Lab experiment and digital record follow assigned batch enrollment and evaluation. Syllabus topic plan, HOD approval, daily teaching diary linked to actual session, completion/progress and CO mapping; actual vs planned chart uses verified hours. Offline draft is clearly local, resubmitted online only under current scope.

## 8. Mentorship, grievances and communication (UI-43–48)

Mentor allocation and breadth restricted by relationship. Mentee dashboard shows shortage/backlog and academic trend with timestamp, optional parent meeting/appointment and shared improvement steps. Student sees own shared plan; internal counselling case separate, gate purpose and allowed actor. HOD monitoring uses authorized academic aggregates. Redact notes from notification, report, routine search and parent messages; no bulk note download.

Grievance: choose identified or anonymous, category, severity, evidence attachment. Clearly explain anonymous handling and safe tracking token shown once; token not URL, analytics, generic feed, or routine logs. Limited tracker returns only safe case state/published response; no identity by ID guessing. Assigned non-conflicted reviewer triages, records response, escalation and resolution; reopen per workflow; confidential attachments separately authorized. Survey creation and eligible participation distinct; anonymous results privacy suppression and no raw identifying dashboard. Parent contact verification + consent before any dispatch; no separate parent role; notification language/channel and delivery retry behavior, no sensitive counselling/medical details, deduplicate.

## 9. Projects, placement and activities (UI-49–54)

Project register team and guide/panel, title/proposal draft, approval, milestone schedule, progress and evidence links, review rubric, evaluator feedback, final mark approval and eligible repository. Only team/appointed evaluator sees participant records; no leaked repository links or unapproved project grades; human similarity review. Placement profile own editable fields and resume, authorized viewer, verified eligibility rules, registration, drive rounds, offers, internship approval/progress/evaluation and certificate evidence. Student eligibility reason and actionable next step; no public offer/resume; reports aggregate with privacy checks. Activities: submit evidence, progress status, faculty verification, points and portfolio history, clubs/events eligible enrollment, attendance and feedback, certificates from approved issuance flow.

## 10. Administration (UI-55–66)

- Leave/OD: category/day range, verified applicant identity, supporting file (medical protected), balance if applicable, affected classes; request, delegated student or HOD staff review, reason, approve/reject, cancellation request, history. Own request cannot be self-approved; approved student leave separate from actual attendance.
- Meetings, circulars and calendar: agenda, invitation audience, attendance, minutes draft and chair approval, action item links, circular numbering, publish schedule/expiry and acknowledgements. Calendar connects module dates, filters and accessible list.
- Inventory: assigned lab asset ID, condition, location/availability, issue/return/movement, warranty and fault evidence; stock transaction with explicit quantity and resulting server ledger, physical verification and approval, maintenance status. Low-stock and fault alerts link to scoped action. Disposal/transfer review retains history. No unrestricted supplier/finance document.
- Budget: restricted category/version/availability, purchase request vendor/quotation, expense evidence, approve under limits, prohibit over-allocation or unauthorized self-approval. Show calculated totals/source, not banking or payment workflow.
- Documents and certificates: classification, version, upload scan, authorized preview and download. Certificate eligible category, verification, official signature/template, review and issue/revoke. Automatic issuance only preauthorized eligible categories. Public verification ID exposes validity/revocation only. Never serve source signature/seal publicly or reveal student details in public verifier.
- Tasks: HOD/authorized coordinator creates/reassigns, recurring schedule, due date and priority, assigned staff update progress and evidence, reviewer approves/completion, overdue reminder. No staff task controls in student view.

## 11. Accreditation and faculty development (UI-67–71)

OBE screen uses versioned outcome tree, course outcomes, Bloom levels, mapping matrix and scale/target with accessible cell labels. Link question/assignment/quiz/lab evidence only where data exists; verify official config. Calculate asynchronously, show data completeness, missing outcome/evidence, direct/indirect components, targets, gap and approved weighted results. Authorized reviewer verifies, locks and approves revisions; corrective actions tracked with due dates/owner. Do not calculate official attainment from invented question scores.

NBA/NAAC view framework version, criterion/metric owner, required evidence checklist, authorized uploaded/source-derived evidence, completeness and approval, year-wise export; separate readiness estimates from official certification. Faculty professional records and research/grants/FDP/achievement evidence, own submissions and reviewer verification. Course file generated from authorized versioned sources; missing evidence requires review. Academic audit finding, action and closure with scope/version trail.

## 12. Reports, approvals and operations (UI-09, 72–77)

Report builder: select authorized template/version, term/source, columns/filters, permitted layout and output format. Preview row counts only in authorized scope; mark incomplete fields, exact date/rule/version, chart/table accessible. Large jobs accepted with job/report ID and pending state, poll scoped status, failure/retry with reason, success manifest and restricted download. Scheduled distribution rechecks source, recipient and consent. No fake PDF/Excel/CSV/Word export; official layouts pending institution templates. Neutralize spreadsheet formula-injection. Reports never use broader columns/recipients just because a user has report permission.

Approval center shows current requester/approver items only, opens resource-specific detail/version, action reason and evidence. Commit action via exact domain endpoint with If-Match/idempotency. Separate approval, publication, locking, revocation; approval not presumed from queue visibility. Stale version refreshes and requires explicit review; no blind retry; no self-approval by default.

Platform operations: institution/department scoped account and grants, audit redaction, health/storage/backup metadata and restore-test job, masked integrations, job status and authorized retries. Show operational dependency failures and request IDs, not confidential source payload. Restore test limited to approved recovery environment, not production overwrite. External providers display configured/unavailable/failed, no data transfer without approval.

## 13. Shared state and acceptance semantics

| Response / condition | UI behavior |
|---|---|
| Loading | Disable duplicate action; provide skeleton or accessible progress |
| 202 | Queued/processing with authorized poll or refresh; not success |
| Empty authorized results | Clear filters or authorized create option; no protected count leakage |
| 400 / 422 | Inline field/policy error; link rule/version or missing data; preserve permitted input |
| 401 | Reauthenticate/restricted onboarding; no app data until gates complete |
| 403 / 404 | Generic access/unavailable state where needed; no existence or field leakage |
| 409 | Conflict/lock/duplicate, surface safe current state and next allowed action |
| 412 | Stale version; reload authoritative resource and review before retry, never override |
| 429 | Slow down and retry as allowed, no repeated automatic authentication calls |
| 503 / network timeout | Distinguish not-confirmed from failed; query original status/idempotency, retry safely |
| Online to offline | Only allowed cached context and drafts; show expiry and last confirmed sync |
| Revoked/expired grant | Clear sensitive view, revoke controls/cached data as policy requires, rescope |
| Upload quarantined | Block attachment/publication, show safe validation outcome and remediation |

Confirm destructive/high-impact actions with target, scope, irreversible effect and reason; focus return and screen-reader announcement. Provide a clear path to cancel with unsaved-change warning. Error, empty, loading, draft, pending/locked, denied, success, stale and offline states need acceptance tests for every applicable screen. All controls must be functional at release and tied to tested API/server state; no pretend or inert interactions.
