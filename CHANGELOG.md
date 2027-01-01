# Changelog

## 2.0.0-dev.39 — 2027-01-01

- Added searchable role menus, staff attendance, incident follow-up with trend summaries, teaching reviews, live classroom polls and online exams with a reusable question bank.
- Added separate consent-bound parent access and fictional examples for fresh local demos.
- Kept all existing roles, academic registers and the original local data directory.

## 2.0.0-dev.38 — 2027-01-01

- Open the active role’s dashboard after login, with one sticky top navigation bar across all eight roles.
- Add class-specific attendance links, live task counts, authorized notices and a compact mobile menu.
- Keep role switching, sign-out and offline draft warnings in the account menu.

## 2.0.0-dev.37 — 2027-01-01

- Fixed the Windows launcher continuing after a negative npm exit code from an interrupted download.
- Added retries with reduced download concurrency and verification of the installed dependencies before startup. Saved demo records are untouched.

## 2.0.0-dev.36 — 2027-01-01

- The CSE launcher seeds 50 students, 10 faculty, six year and section groups and 200 enrolments. A login picker lists the fictional accounts.
- Reopen saved records and original credentials locally. An optional fresh workspace preserves earlier folders. The launcher forces local identity, local storage and simulated communications.
- Added roster and saved attendance checks to the browser workflow and two private file checks to each production profile.

## 2.0.0-dev.35 — 2027-01-01

- Added opt-in linked assessment access for assigned faculty, students, HODs and assessment review coordinators. Attendance permissions remain separate.
- Extended the hosted read check and private directory validation to assessment grants.
- Added a twelve-student publication and correction rehearsal to the disposable Supabase workflow and a fifth production isolation profile.

## 2.0.0-dev.34 — 2027-01-01

- Added an optional linked attendance mode with explicit account and grant bindings, scoped register access and a private bucket requirement.
- Extended the hosted read check and linked identity inspection to attendance.
- Added a lost-acknowledgement rehearsal, student discrepancy and independent HOD decision to the disposable Supabase workflow. Added a fourth production isolation profile.

## 2.0.0-dev.33 — 2027-01-01

- Added read-only Resend domain, Twilio SMS number and WhatsApp sender checks with redacted output.
- Extended the disposable Supabase test with Mailpit capture, consent withdrawal, conflicting database writes, gateway restart and receipt recovery.
- Flagged duplicate receipts for review and rejected conflicting receipt histories during backup verification.
- Extended public asset and private configuration checks to the operator settings.

## 2.0.0-dev.32 — 2027-01-01

- Added a disposable Supabase integration test for synthetic sign-in, HOD MFA, private files and recovery into a fresh project.
- Added separate operator checks for hosted sign-in and 15 sandbox notification routes.
- Derived the sign-in page and health endpoint release labels from the package version.

## 2.0.0-dev.31 — 2027-01-01

- Added a read-only semester view using the student's own active CSE record, including recorded and adjusted attendance, submitted IA components, published results, backlogs and GPA exclusions.
- Added an optional connection to the linked sandbox dashboard and a read-only account binding check. Limited provider requests to ten seconds per request and disabled redirects.
- Extended production isolation tests to the personal semester route. Added tests for 24 students, revaluation, withdrawal, access changes and the installed Supabase client.

## 2.0.0-dev.30 — 2027-01-01

- Added HOD delivery counts grouped by IST queue date, transport, channel, topic and status. Included overdue checks in the dashboard.
- Added read-only linked workspace inspection and persistent worker backlog reporting. Backup verification checks for duplicate notices and inconsistent receipts.
- Expanded compiled application isolation tests to 165 requests across three configurations. Check coverage against the built application route list.

## 2.0.0-dev.29 — 2027-01-01

- Compare approved project scores with current IA marks on the project page and in the report centre. Show students only their own IA row.
- Added dashboard reminders for panel reviews, HOD approvals, guide submissions and discrepancies.
- Block team transfer on pending corrections and stale register versions. Calculate scaled marks using exact review ratios.
- Added ten synthetic panel evaluations, mobile workflow coverage and tests for corrections, access and rounding.

## 2.0.0-dev.28 — 2027-01-01

- Linked dashboard counts to the report approval queue, schedule errors and scheduled results received today in IST.
- Reused the active role summary within a report request and skipped the redundant preview request after page load.
- Removed repeat previews during generation and full dashboard reconstruction for each bulk export. Added role, version, review and midnight checks.

## 2.0.0-dev.27 — 2026-12-31

- Render the dashboard and timetable notices on the server. Skip overlapping refreshes and protect pending actions.
- Reuse directory and duty indexes while a workspace revision is current. Share concurrent storage probes and invalidate after writes.
- Added read-only linked Supabase identity verification with account ID checks and no local password fallback.
- Added eight-role workload measurements, request timing, linked database tests and browser coverage for first render.

## 2.0.0-dev.26 — 2026-12-31

- Added an opt-in HTTP sandbox adapter with idempotent submissions, receipt polling, bounded retries and consent checks. Only a fixed test template leaves the worker.
- Added a workspace readiness endpoint and a compiled-server check for isolation of private pages, API routes and development identities.
- Expanded migration and restore checks for teaching assignments, historical attendance revisions, delivery references and saved report consistency.
- Added a populated recovery exercise that reads all 14 saved report snapshots in four export formats.

## 2.0.0-dev.25 — 2026-12-31

- Autosave encrypted offline marks and diary notes. Detect concurrent edits and restore the local item count after reopening.
- Require a confirmed receipt before removing a submission. Retry lost replies with the original key, isolate unreadable entries and warn before session changes.
- Support offline correction drafts and transfer missed deadlines for online review. Never apply a correction draft automatically.

## 2.0.0-dev.24 — 2026-12-31

- Added scoped directory search, temporary duty filters and 50-account pages. Indexed account lookups and reduced repeated scans in the department dashboard.
- Set a shared 12,000-account input ceiling and retained the login budget for unsuccessful and unfinished verification. Successful sign-ins release their shared slot.
- Added a repeatable local HTTP capacity check for 200 active sessions and 1,100 profiles.
- Added encrypted linked database backups with private attachments, independent verification and recovery into an empty destination. Added migration reconciliation and recovery tests.

## 2.0.0-dev.23 — 2026-12-31

- Added a one-command local department demo and a Windows launcher with fresh credentials, separate storage and a demo-only account picker.
- Linked two cohorts to 12 classes and four timetable weeks. Added practice attendance, internal marks, submissions, quizzes, full and incomplete results, service records, accreditation examples and report snapshots.
- Expanded department, faculty and course feedback to 1–12 questions per form with a single submission, enrolment checks and separate averages. Added 12 completed surveys and one open survey.
- Indexed repeated event lookups within each campus view and kept the index current after writes.
- Added role, transcript, scope and cross-module fixture tests and a mobile Chromium walkthrough.

## 2.0.0-dev.22 — 2026-12-31

- Added a mobile assignment overview, deadline filters, evaluation reminders and a role-scoped submission report.
- Made linked coursework and its performance report follow current IA corrections. New evaluations retain the submission receipt and linked revision. Faculty can update feedback against the current score without writing a new mark.
- Aligned team visibility across the calendar and reminders. Blocked grading over drafts and pending corrections and applied the submission cutoff to physical receipts.
- Added seven assignment and IA integration tests. Extended the Chromium scenario from submission through corrected marks and feedback.

## 2.0.0-dev.21 — 2026-12-31

- Added period selection for approved student leave and OD. Stored the original marks on new requests so later changes do not rewrite the comparison.
- Added a cancellation review with linked period and request counts. HOD approval records a new attendance revision for affected sheets, preserves unrelated adjustments and closes outstanding linked requests.
- Added request filters, a dashboard shortcut, cancellation reminders, five integration tests and a browser scenario covering approval and withdrawal.

## 2.0.0-dev.20 — 2026-12-31

- Restricted new coordinator, lab and office appointments to supported responsibilities. Added expiry review and India time handling.
- Limited directory history to identity changes. Recorded the scope and expiry of new grants and revocations.
- Rechecked role, scope, department and expiry for campus operations and reports. Stopped scheduled delivery for accounts that require password replacement.
- Added session expiry and cross-tab checks to workspace pages. Added unit and browser scenarios in the [access review](docs/implementation/access-review.md).

## 2.0.0-dev.19 — 2026-12-31

- Added attempt-semester SGPA and earned-credit CGPA as a scheme option. Existing editions retain the subject-semester method.
- Unified attempt selection across exams, mentoring, placement checks and the promotion report. Revaluations replace the related offering's attempt.
- Added exam coordinator requests, independent HOD decisions and revocation for missing results under an approved exclusion policy.
- Added cumulative credit details, exclusion warnings and exact fractional credit tests. See the [VTU 2022 numerical check](docs/implementation/academic-calculations.md).

## 2.0.0-dev.18 — 2026-12-30

- Added read-only weekly timetable snapshots for students and multiple eligible faculty registers per saved week.
- Added encrypted partial attendance and optional teaching notes. Faculty review transferred notes against approved topics after synchronization.
- Added bounded simulated parent delivery with consent and source checks, delayed retries, review after three failures and reasoned HOD restarts.
- Extended browser, database and unit coverage for reopening, retry safety and data minimization.

## 2.0.0-dev.17 — 2026-12-30

- Mapped 496 columns across 54 tables and added a schema comparison test.
- Added migration 016, reversible linked records and a verified upgrade path for legacy preview data.
- Added private Supabase storage for encrypted profile photos and attachments with verification before commit.
- Added one-shot and continuous workers for report schedules and simulated notices. See the [operator guide](docs/implementation/data-files-jobs.md).

## 2.0.0-dev.16 — 2026-12-30

- Added an optional encrypted PostgreSQL preview store, migration 015, revision checks, transactional test deliveries and explicit seed and export tools.
- Added a passphrase-protected offline register for one selected faculty class. The offline page queues marks for the existing attendance sync process.
- Made draft replacement atomic and kept throttled or temporarily unavailable submissions queued.
- Added isolated PostgreSQL tests and extended the Chromium attendance scenario. See the [setup and recovery guide](docs/implementation/persistence-offline.md).

## 2.0.0-dev.15 — 2026-12-30

- Read the latest approved topic revision in both the teaching diary and course file. Keep logged hours on the original topic.
- Count scoped offering enrollments for batch and faculty summaries, including published revaluations. Keep current-student checks on result entry.
- Remove the linked activity download after a QR participation document is revoked. Preserve attendance and points.
- Added six standard regression checks for R01–R03. No data migration is required.

### Audit of 2.0.0-dev.14

- Mapped 1,244 requirements and 16 release gates in the [P1–P6 audit](docs/implementation/release-audit.md).
- Added 27 standard tests and three separate release checks for revised hours, historical cohorts and revoked participation samples. The three release checks fail on dev.14. Application behavior is unchanged.

## 2.0.0-dev.14 — 2026-12-30

- Added a role-scoped dashboard, report builder, promotion review, saved template versions, historical snapshots and bulk generation.
- Added PDF, Word, CSV and Excel output, calendar export and opt-in foreground notifications.
- Added local scheduled delivery, distribution review, retries, audit events and migration 014. Review the [release limitations](docs/implementation/p6-reporting.md) before evaluation.

## 2.0.0-dev.13 — 2026-12-30

- Added scheme-specific outcomes, course mappings, published IA and SEE sources, configurable survey analysis, versioned attainment and follow-up actions.
- Added coordinator checklists, source summaries, evidence review and SAR, AQAR and SSR contribution workflows.
- Added faculty development records, course file summaries, internal and external audit records, action verification and reviewed evidence archives.
- Extended synthetic tests and added a protected schema for future hosted quality data. See the [P5 guide](docs/implementation/p5-accreditation.md) for assumptions and review limits.

## 2.0.0-dev.12 — 2026-12-30

- Added [department administration](docs/implementation/p4-administration.md) with role-specific actions, reminders and report exports.
- Connected meeting approvals to recurring work, deadline tracking, circular acknowledgements and a consolidated calendar.
- Added assigned lab access, maintenance, loans, transfers, stock verification and disposal review.
- Added category ceilings, vendor quotations, purchase orders, bill review and exact paise accounting.
- Added versioned documents, letter requests, QR sample certificates, minimal verification, P3 award integration and revocation.
- Added separately selectable office and coordinator responsibilities, database safeguards and permission checks. All workflows remain synthetic.

## 2.0.0-dev.11 — 2026-12-30

- Added [student services](docs/implementation/p3-student-services.md) for the synthetic CSE workspace and mapped P3 requirements to review locations.
- Added balanced mentor allocation, student appointments, shared action plans, restricted counselling notes and follow-up reminders.
- Added confidential and anonymous grievance workflows with deadline routing, reopening, feedback and survey reporting thresholds.
- Linked project invitations, guide decisions, reviews and verified team scores with P1 assessments.
- Added placement and internship workflows, consent-controlled résumé sharing, batch statistics, achievements, clubs, attendance and sample participation certificates.
- Extended database protections, service tests and the mobile browser walkthrough. Real data and external delivery remain outside this build.

## 2.0.0-dev.10 — 2026-12-29

- Added [Academic services](docs/implementation/p2-academic-services.md) with role-filtered actions, private downloads, report printing and Excel workbooks.
- Added exam publication, seating, attendance, SEE entry and import, review, backlogs and credit averages.
- Connected workload, daily cover requests, leave decisions and separate attendance adjustments to the P1 timetable and registers.
- Added group and individual submissions, assessments, quizzes, resource versions and teaching diaries.
- Added a consent-aware synthetic family outbox, dashboard reminders, migration 010 and integration tests.

## 2.0.0-dev.9 — 2026-12-29

- Connected the eight P1 increments through role-specific schedules, metrics, pending reviews and printable progress summaries.
- Added HOD bulk account creation and confirmed mentor assignments with revision checks, audit history and migration 009.
- Added optional emergency contact and employment type fields. Existing eight-column faculty templates remain valid.
- Added grouped best-of-N assessment rules and calculation regression tests.
- Added encrypted local backup, restore verification and a daily backup runner. See the [integration guide](docs/implementation/p1-integration.md).

## 2.0.0-dev.8 — 2026-12-29

- Added scheme-based internal assessments, teaching duty and lab group restrictions, private drafts, Excel preview and immediate provisional visibility.
- Added normalized average, weighted and best-of-N calculations with scaling, configurable rounding and minimum checks.
- Added 48-hour corrections, early locking, independent decisions, controlled publication and revision history.
- Added class and individual reports, migration 008 and [assessment verification instructions](docs/implementation/p1-assessments.md).

## 2.0.0-dev.7 — 2026-12-29

- Added scoped attendance registers for published classes, lab batches and substitutes with period-level marks and versioned Excel import.
- Added encrypted session-bound drafts, reconnect and manual retry, duplicate prevention and explicit conflict review.
- Added immutable revision history, a 24-hour correction window, student requests, HOD decisions and separate approved credit.
- Added threshold estimates, missing entries, absence lists, Excel and printable reports, migration 007 and [verification instructions](docs/implementation/p1-attendance.md).

## 2.0.0-dev.6 — 2026-12-28

- Added coordinator timetable planning, drag-and-drop editing, weekly settings, optional suggestions and Excel import.
- Added room, teacher, workload, calendar and enrolment checks, independent review, publication and version history.
- Added scoped day and week views, in-app notices, Excel download and browser PDF printing.
- Added private migration 006 and timetable tests. See the [walkthrough](docs/implementation/p1-timetable.md).

## 2.0.0-dev.5 — 2026-12-28

- Added scheme-specific subject proposals, bulk CSV, outcomes, marks and prerequisites.
- Added independent HOD review, multi-section teaching, co-teachers, lab groups, temporary coverage and weekly teaching totals.
- Added scoped rosters, elective requests, backlog enrolment and historical closure.
- Added migration 005 and tests for data visibility, conflicting assignments and linked accounts. See the [course guide](docs/implementation/p1-courses.md).

## 2.0.0-dev.4 — 2026-12-28

- Added academic calendars, teaching-day counts and versioned scheme settings for synthetic data.
- Added independent review, version comparisons, dated batch assignments and student record checks.
- Separated first-year handover submissions from CSE directory access.
- Added migration 004 and tests for permissions, input validation, academic history and transfers. See the [academic walkthrough](docs/implementation/p1-academics.md).

## 2.0.0-dev.3 — 2026-12-28

- Added a searchable student and faculty directory, account linking, private profile updates and thumbnail uploads for synthetic users.
- Added XLSX templates, CSV and workbook validation, session-bound previews, duplicate checks, batch commit and controlled rollback.
- Added scoped office proposals, independent HOD decisions, semester history and linked account deactivation.
- Added six private database tables and automated tests. See the [records guide](docs/implementation/p1-records.md).

## 2.0.0-dev.2 — 2026-12-28

- Added synthetic account creation, first-login replacement, privileged TOTP, recovery, deactivation and session invalidation.
- Added scoped access management with expiry, revision checks, grant revocation and access history.
- Added optional Supabase sandbox sign-in and a second PostgreSQL migration for scoped identity and audit records.
- Added provider mocks, lifecycle, SQL and browser coverage plus an isolated CI test runner. See the [P1.2 guide](docs/implementation/p1-identity.md) for setup, limitations and upgrade instructions.

## 2.0.0-dev.1 — 2026-12-28

- Started authorized synthetic-only P1 implementation: locked Next.js, React, TypeScript and Tailwind stack.
- Added responsive login and role-context workspace, strictly local synthetic sessions, role switching, logout and health route.
- Added six-table private PostgreSQL foundation migration plus isolated constraint/RLS tests.
- Added unit/API/browser smoke test source, CI checks and implementation guide. Production provider integration and official academic workflows remain pending.

## Technical design refinement baseline 1.6 — 2026-12-28

- Specified candidate physical types/keys/constraints for all 227 logical tables, 2,202 baseline columns, 215 supplemental columns and 889 FK edges; 161 controlled technical enum domains and 40 JSON-field contracts.
- Added standalone 135-operation OpenAPI supplement (147 schemas), proposed 70 versioned write/read ETag mappings, 135 planned contract checks and strict draft rule schema for 12 categories.
- Recorded all 18 UI dependency dispositions, unresolved institutional/implementation gates, proposed project layout/environment/CI and development readiness plan.
- No application code, SQL migrations, runtime tests, actual provider/official rule verification, production data or deployment. Supplement remains separate pending review/merge.

## Testing and QA design baseline 1.5 — 2026-12-28

- Added 128 detailed scenario families and individual planned checks for all 1,244 requirement entries across 69 groups.
- Mapped 312 proposed API operations and all 1,072 role-permission cells (552 conditional candidates and 520 role-only denies) to test design.
- Added 21 synthetic calculation fixtures, fixture/environment plan, UAT/performance/migration/recovery strategy, and 16 independent release gates.
- Design traceability and sample arithmetic checked; no application, actual test execution, official calculation certification, security/performance/restore/UAT evidence or institutional signoff.

## UI/UX architecture baseline 1.4 — 2026-12-28

- Added 77 proposed screen families, 312 primary API action mappings, candidate navigation for all eight roles, and 91 approved dashboard/widget requirements.
- Added annotated workflow wireframes, proposed accessible light/dark visual tokens, responsive and localization decisions, and 69 requirement-group mappings.
- Documented 18 implementation dependencies, including API read/version projections, official rule/configuration decisions, offline semantics and feature-level acceptance traceability.
- Design documentation only; no frontend, implementation, browser accessibility test or deployment.

## API specification baseline 1.3 — 2026-12-28

- Added proposed OpenAPI 3.1 contract containing 312 candidate operations, 274 paths and 279 component schemas.
- Linked all 134 permission IDs and 69 requirement groups to API or cross-cutting design; added operation catalog and coverage registers.
- Structurally validated JSON, schema references, unique operations, typed path parameters and data-model references.
- No live APIs, database policies or application implementation created or tested.

## Logical database design baseline 1.2 — 2026-12-28

- Added proposed logical database design, ER diagrams, table/column dictionary and FK relationship register.
- Mapped 69 requirement groups to logical domains or cross-cutting design.
- Structurally checked 227 candidate tables, 2,202 columns and 889 foreign-key edges.
- No physical SQL migrations, RLS or application code created or tested.

## Repository policy revision — 2026-12-28

- User approved public GitHub repository instead of private visibility. All other confidentiality and secret-handling requirements remain unchanged.

## Design baseline 1.1 — 2026-12-28

- Added a proposed 134-operation, eight-role permission matrix with stable permission IDs, scopes, linked requirement groups and negative test scenarios.
- Added system architecture specification with module boundaries, trust boundaries, critical workflows, deployment and recovery design.
- Verified repository write permission; public visibility must be changed to Private before publication.
- No application code, schema or deployment created.

## Requirements baseline 1.0 — 2026-12-28

- Consolidated the approved 15-phase requirement analysis, final safeguards, conflict resolutions, technical choices and acceptance criteria.
- Added an ID-based requirements register with verification approaches and initial implementation status.
- Replaced Google Drive project-source storage with GitHub; retained ZIP delivery.
- No application code, database or deployment created.
- Direct GitHub write access is not yet verified; this package is not a pushed repository revision.
