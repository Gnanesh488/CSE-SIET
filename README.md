# SIET Department Management System

Repository target: https://github.com/Gnanesh488/CSE-SIET

[P1–P6 release audit](docs/implementation/release-audit.md) · **Production blocked** · [16 review gates](docs/implementation/audit/gates.csv) · Synthetic data only

## Optional hosted CSE demo · 2.0.0-dev.40

[Render + Supabase setup guide](docs/hosting.md) · Fictional accounts only · Manual deployment

Hosting is off by default. The Render configuration uses a single Node service and a dedicated Supabase project. The local demo does not need hosting credentials. Use `npm run hosting:init` only when preparing a separate hosted copy. It creates private files locally and makes no network requests.

## Local CSE demo · 2.0.0-dev.40

Use **More** or **Menu** to find a tool by name. Live classroom polls and open exams appear directly in student tasks. **Parent sign in** uses a separate private code from the demo terminal. Existing users can ask the HOD to issue a code under **Parent access**. See the [CSE tools guide](docs/implementation/demo.md#cse-tools).

Sign in to open the dashboard for your active role. Use the sticky top bar for common tools and **More** for other permitted modules. On phones, **Menu** contains both groups. Select your initials to change roles or sign out.

Use a local folder outside OneDrive. [Windows installation and connection troubleshooting](docs/implementation/demo.md#if-installation-stops)

Extract the project and double-click **START-DEMO.cmd** on Windows with Node.js 24 installed. Open [the local sign-in page](http://127.0.0.1:3001/login) when the terminal says Ready. The first run creates 50 students in years 2–4 across sections A and B, 10 faculty and five supporting accounts. Later launches reuse the same local files and credentials. No Supabase connection or deployment is required.

[Demo logins, presentation steps and local backups](docs/implementation/demo.md)

## Linked internal marks · 2.0.0-dev.35

[Connect internal assessments to Supabase](docs/implementation/linked-assessments.md) with separate permissions for marks and attendance. The synthetic workflow covers faculty entry, student discrepancies, independent review and publication to the semester record.

## Linked attendance pilot · 2.0.0-dev.34

[Connect attendance to an isolated Supabase workspace](docs/implementation/linked-attendance.md). Explicitly pinned faculty, students and HODs can submit attendance, request corrections and review decisions within their assigned roles. The default linked dashboard remains read-only.

## Notification delivery and recovery · 2.0.0-dev.33

[Check provider settings and delivery recovery](docs/implementation/notification-validation.md). The optional operator command checks sender configuration without sending messages. The GitHub validation workflow uses an isolated inbox to exercise worker retries and consent withdrawal.

## Supabase and notification checks · 2.0.0-dev.32

[Provider validation](docs/implementation/provider-validation.md) covers disposable Supabase services in CI, a separate hosted sign-in check and sandbox receipt checks across five channels and three languages. Hosted checks need a private SIET test environment.

## Personal semester records and linked identity checks · 2.0.0-dev.31

CSE students with an active profile can open **My semester record** to compare attendance, IA marks, published university results and credit averages. The [student and operator guide](docs/implementation/student-progress.md) explains access, result selection and the optional read-only Supabase connection. Production sign-in stays disabled.

## Delivery monitoring and production checks · 2.0.0-dev.30

The HOD dashboard highlights overdue notice checks. Parent communication and Reports now share a delivery summary without contact details or message text. Operators can [check linked storage and queued work](docs/implementation/operations-validation.md) without running a delivery or generating a report. The compiled application is tested under three configurations. Production access stays disabled.

## Project reviews and internal assessment · 2.0.0-dev.29

The dashboard links panel reviews, approvals and transfers to Projects. The [project marks guide](docs/implementation/p3-student-services.md#projects) explains how to check a team transfer against the current IA register. Ten synthetic panel reviews are included in a fresh populated workspace.

## Dashboard and report integration · 2.0.0-dev.28

The workspace links reviewers to pending approvals, schedule owners to errors and recipients to reports received today. See [verification and benchmark instructions](docs/implementation/report-dashboard.md). The release remains restricted to synthetic workspaces.

## Dashboard performance and identity integration · 2.0.0-dev.27

The workspace now returns the authorized dashboard and timetable updates on the first page load. See [performance measurements and sandbox identity setup](docs/implementation/dashboard-integration.md) to reproduce the checks and configure the optional read-only linked dashboard. The three-second target remains under review.

## Integration and release checks · 2.0.0-dev.26

[Integration checks and operating instructions](docs/implementation/integration-validation.md) cover the test notification gateway, linked workspace recovery and report verification. Run `npm run check` for the compiled application checks too. Production authentication is disabled. Use `/api/v1/ready` to check workspace availability. A healthy process alone cannot serve the department.

## Offline attendance recovery · 2.0.0-dev.25

[Prepare a teaching week](docs/implementation/persistence-offline.md#try-offline-attendance) and wait for the saved indicator before closing the offline page. Return to Attendance in the same session to confirm synchronization. Changes to a submitted class and drafts transferred after the deadline require online review. [Review conflicts and corrections](docs/implementation/p1-attendance.md#test-offline-and-retry).

## Directory capacity and database recovery · 2.0.0-dev.24

[Measurements and recovery procedure](docs/implementation/capacity-recovery.md) · [Identity tests](tests/unit/identity.test.ts) · [Database tests](tests/unit/persistence.test.ts)

Account management now searches and pages authorized accounts. A local HTTP test exercised 200 signed-in sessions against a directory of 1,000 students and 100 staff. Database archives include private uploads. Restores require a separate empty project and independent readback. Hosted validation remains open.

[Local walkthrough](docs/implementation/demo.md) · [Developer setup](#run-the-separate-developer-preview-without-the-populated-demo)

### Confidential feedback

[Grievances & surveys](docs/implementation/p3-student-services.md#grievances-and-surveys) accepts up to 12 ratings in one submission. Try the open department survey as a student. The HOD and survey coordinator can view averages for the 24 closed local demo surveys.

### Coursework and IA corrections

[Coursework walkthrough](docs/implementation/p2-academic-services.md#coursework-and-resources) · [Integration tests](tests/unit/courses.test.ts)

Open **Academic services → Coursework & resources** to find upcoming assignments, submitted work and evaluations. Linked tasks show the current internal assessment mark and retain earlier feedback. The submission register is available in Reports. The preview uses synthetic accounts only.

### Leave, OD and attendance

[Review and cancel period credits](docs/implementation/p2-academic-services.md#leave-and-od) · [Integration tests](tests/unit/cross-phase.ts)

Teachers can select absent periods for credit after leave approval. The HOD reviews the proposed changes in Attendance. Approving a cancellation withdraws only the credits linked to that application. Original marks remain in the register. Credits created before dev.21 require manual review.

### Role assignments and session checks

[Eight-role access review](docs/implementation/access-review.md) · [Permission tests](tests/unit/role-boundaries.test.ts)

The directory offers role-specific responsibilities, upcoming expiry dates in IST and a filtered history of account changes. Open tabs close the previous workspace view after a role switch or sign-out. Scheduled reports exclude accounts awaiting a mandatory password change.

### Academic calculations and GPA review

[Calculation methods and worked example](docs/implementation/academic-calculations.md) · [Tests](tests/unit/transcript.test.ts)

Exams, mentoring, placements and promotion reports now share subject result selection. Existing schemes retain their calculation method. The optional attempt-semester method reproduces the VTU 2022 Appendix I(a) example. Institution-specific rules still need review. GPA exclusions require a coordinator request and independent HOD approval.

### Offline timetables, attendance drafts and parent notification retries

[Offline guide](docs/implementation/persistence-offline.md) · [Test the delivery queue](docs/implementation/data-files-jobs.md#parent-delivery-simulation-in-dev18)

Students and faculty can open their saved week without a connection. Faculty can resume encrypted attendance drafts and review teaching notes after sync. Parent notifications use a simulator with consent checks, timed retries and HOD review. No real messages are sent.

### Linked database records, private files and background reports

[Setup and recovery guide](docs/implementation/data-files-jobs.md) · [Database mapping for 54 tables](docs/implementation/database-mapping.csv)

The optional Supabase preview supports encrypted record-level updates and private file storage. An independent worker processes scheduled reports and queues synthetic notifications. Local JSON remains the default. Provider verification and normalized production imports remain open.

### P1–P6 regression fixes

Course files now follow approved lesson-plan changes. Historical batch and faculty totals retain published results after graduation. Revoking a participation document also disables its activity download. The [six regression tests](tests/unit/cross-phase.ts) run in the standard suite.

### P6 reporting and automation

Open **Workspace → Reports and automation** to personalize the dashboard, build reports, save versions and schedule in-app delivery. Review the [P6 walkthrough](docs/implementation/p6-reporting.md) and [83-requirement register](docs/implementation/p6-coverage.csv). Use synthetic data only. Live providers and institutional deployment remain pending.

### P5 outcomes and accreditation

Open **Workspace → Accreditation and outcomes** to review outcome mappings, lock attainment, collect NBA and NAAC evidence, verify faculty contributions and manage academic audits. Students use **Outcomes and surveys**. See the [P5 walkthrough and worked calculation](docs/implementation/p5-accreditation.md) and [130-requirement review](docs/implementation/p5-coverage.csv). Use synthetic data only. Official formulas, evidence and report templates require institutional validation.

### P4 administration

Open **Workspace → Department administration** for meetings, circulars, calendar, tasks, laboratories, inventory, purchasing, documents and sample QR certificates. Use the [P4 walkthrough](docs/implementation/p4-administration.md) and [requirements review](docs/implementation/p4-coverage.csv) for access scopes, workflows and release limits. Use synthetic records only. Certificates have no official validity.

### P3 student services

Open **Workspace → Academic services** for mentorship, counselling, grievances, surveys, projects, placements, internships, clubs and achievements. See the [P3 walkthrough](docs/implementation/p3-student-services.md) and [123-requirement review](docs/implementation/p3-coverage.csv) for roles, examples, data protection and release limits. Use synthetic information only.

### P2 academic services

Open **Workspace → Academic services** to review exams and results, faculty workload and substitution, coursework, lesson planning, leave and OD, and consent-based parent communication. Use the [P2 walkthrough](docs/implementation/p2-academic-services.md) and [requirements crosswalk](docs/implementation/p2-coverage.csv). External delivery is simulated. Use synthetic records only.

The [P1 integration walkthrough](docs/implementation/p1-integration.md) covers role dashboards, bulk account activation, mentor assignments, attendance and assessment summaries, recovery drills and release limits. Use synthetic records only.

The [internal assessment guide](docs/implementation/p1-assessments.md) covers component setup, scoped marks entry, calculation rules, independent review, student discrepancies and Excel reports.

The [attendance guide](docs/implementation/p1-attendance.md) covers period marking, encrypted offline drafts, automatic and manual retries, independent corrections, separate approved credits and attendance reports.

The [timetable guide](docs/implementation/p1-timetable.md) explains weekly planning, conflict checks, Excel import, optional suggestions, HOD publication and personal schedules.

The [subjects and teaching guide](docs/implementation/p1-courses.md) covers the course catalogue, faculty allocation, elective requests, enrolment, substitute coverage and weekly workload.

Use the [academic walkthrough](docs/implementation/p1-academics.md) to review teaching calendars, scheme versions, batch assignments and first-year handovers. Use local synthetic accounts to test CSE student and faculty profiles, Excel and CSV import, scoped record changes, independent approval, history and rollback. An optional Supabase sandbox adapter supports linked test identities. Production access remains disabled.

## Run the separate developer preview without the populated demo

```bash
npm ci
npm run setup:synthetic
npm run dev
```

Open http://127.0.0.1:3000. Use only generated synthetic credentials. Start with the [records walkthrough](docs/implementation/p1-records.md) and [identity setup](docs/implementation/p1-identity.md). Run `npm run check` for lint, types, unit/database tests and production build.

- [Software Requirements Specification](docs/SRS.md)
- [Requirements register (CSV)](docs/requirements-register.csv)
- [Role-permission matrix](docs/design/role-permissions.md) and [machine-readable matrix](docs/design/role-permissions.csv)
- [System architecture](docs/design/system-architecture.md)
- [Logical database design and ER diagrams](docs/design/database/database-design.md)
- [API specification](docs/design/api/api-specification.md) and [OpenAPI contract](docs/design/api/openapi.json)
- [UI/UX architecture](docs/design/ui/ui-architecture.md) and [page inventory](docs/design/ui/page-inventory.csv)
- [Testing and QA design](docs/design/testing/test-strategy.md) and [requirement test trace](docs/design/testing/requirements-test-trace.csv)
- [Technical design finalization](docs/design/technical/readiness-review.md): [physical database](docs/design/technical/physical-database-specification.md), [API supplement](docs/design/technical/api-contract-refinement.md), [development plan](docs/design/technical/development-plan.md)
- [Changelog](CHANGELOG.md)

The register contains traceability entries, not a deduplicated count of unique features. Priority labels reflect internal milestones; dependent dashboard and automation capabilities belong to the milestone of their underlying module as well.

Hosted production identity, normalized database integration, object storage and academic validation remain pending. The technical design readiness review documents remaining feature-specific implementations and institutional dependencies; do not deploy or activate official computations before validation. Official VTU/SIET regulations, report templates, operational constraints and authorization remain pending. Use only synthetic records during development.

GitHub write access has been verified; public repository visibility is explicitly approved. Never commit production records, credentials, secrets, backups, private keys, or real user data. Do not overwrite any existing repository files without inspecting them.
