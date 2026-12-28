# SIET Department Management System
## Software Requirements Specification (SRS)

**Baseline:** 1.0 | **Date:** 28 December 2026 | **Status:** Requirements approved in discussion; implementation not started

**Repository:** https://github.com/Gnanesh488/CSE-SIET

This specification consolidates the approved 15-phase requirement analysis. The companion `requirements-register.csv` records discrete requirements by functional group with stable IDs, priority, verification approach and implementation status. Repeated requirements are retained where they apply to different workflows; counts represent traceability entries, not unique product features. This baseline is a planning artifact, not evidence of implementation or institutional regulatory approval.

## 1. Purpose and scope

Digitize and automate day-to-day CSE department operations at SIET, reduce repeated entry and paper records, preserve reliable academic history and support future expansion to other departments. Support all eight semesters of VTU-affiliated engineering schemes, including students whose first-year administration is managed separately. Transfer authorized records rather than duplicate student identities. One centralized PWA serves desktop, tablet and mobile. No public self-registration, biometric attendance, continuous GPS tracking or QR attendance in the approved baseline. Institutional accounting/payroll is outside scope. VTU integration is conditional on authorized API access.

## 2. Stakeholders and access

| Role | Authorized scope and responsibilities |
|---|---|
| Super Admin | Institution configuration, department/user/role provisioning, system operations, backup and security monitoring; no blanket access to confidential records |
| HOD | Own department oversight, approvals, delegations, allocation, monitoring, authorized reports |
| Faculty | Assigned courses, sections and labs; attendance, diary, assessments, assignments and materials |
| Student | Own academic and personal records, permitted class resources, submissions, requests and notifications |
| Mentor | Assigned mentees, academic monitoring, appointments, improvement plans and restricted counselling |
| Coordinator | Only assigned activities, such as timetable, exams, accreditation, placement or events |
| Office Staff | Authorized student records, document workflows, administrative records and limited finance/inventory |
| Lab Staff | Assigned labs, equipment, stock, maintenance and permitted academic/laboratory records |

A person holds one account with multiple scoped roles. HOD assigns/revokes department responsibilities within delegated authority; Super Admin manages institution roles. Responsibilities may be time-limited. Additional assignments include class teacher, project guide, exam in-charge, lab in-charge, placement/timetable/accreditation coordinator. Combine permissions only within valid scope, never bypass confidentiality. Enforce all permissions on the server and database (deny by default). Audit sensitive reads, exports, modifications, grants and revocations. Students see only their own confidential academic records; staff cannot infer other departments' data through reports or search. Role switching changes navigation, not independently granted access.

Provision accounts manually or via validated Excel/CSV. Log in using USN (students) or employee ID (staff); support an internal ID and approved onboarding mechanism for students awaiting USN. Issue a unique temporary password, force password change at first login, use verified email recovery or identity-verified administrator reset. MFA mandatory for HOD and Super Admin, optional for others. Deactivate accounts after departure/graduation without deleting academic history. Keep role and account lifecycle history.

## 3. Academic data and rules

Maintain distinct linked institution, department, admission batch, regulation/scheme, academic year, semester offering, section, subject, enrollment, personnel and lab batch records. Preserve time-bounded assignments and previous semester histories. Promote eligible students after verification; support lateral entry, transfer, detained, discontinued, graduated/alumni and backlog statuses. Support elective and cross-department courses, subject co-teaching, lab allocations and prerequisite records. Validate and preview imports, detect duplicates, give row-level error reports and allow controlled import rollback. Official academic profile changes require approval; permitted contact/personal edits may be self-service. Sensitive personal fields (including optional blood group) require purpose limitation and restricted access. No real student data during development.

Rules are versioned and configurable by scheme, admission batch, course, assessment component, year and effective date; do not hardcode an attendance cutoff or IA/SGPA formula. Approved official VTU and SIET rules are required before production calculations. Track original data, calculation version, rounding, verification, published status and authorized corrections. Preserve finalized history; archive records according to the institutional retention policy.

## 4. Functional specification and operating policies

The register is normative alongside the policies below. Priority groups P1–P6 are internal development milestones; all approved groups must be complete before the first CSE-wide release. Cross-module functions have dependencies, not permission to duplicate data.

### 4.1 Attendance (P1)

From the published timetable, load the assigned roster and session; allow manual present/absent, mark-all-present/select-absentees, Excel import and offline marking with later synchronization. Record conducted, cancelled, rescheduled, substitute, extra/remedial and backlog sessions; support multiple consecutive periods and lab batches. Prevent duplicate per-student/per-session entries. Submit immediately visible records, permit faculty correction for 24 hours and require authorized correction after locking. Separate approved leave, medical leave and OD from actual attendance; do not automatically turn absence into presence. Any formally authorized adjusted attendance remains separately identifiable with basis and audit history. Calculate per-regulation eligibility, shortage prediction, minimum future attended sessions and allowable absences using validated class counts; no classes conducted must not be mislabeled as zero-percent attendance. Estimates depend on future classes and are not official eligibility decisions. Show daily/weekly/monthly and subject/semester/mentor reports. Consolidate daily absentee notifications to verified parent contacts, plus shortage alerts; avoid duplicate messages. Offline changes must be locally protected, expire, retain session IDs and idempotency keys, detect conflicts on sync and respect original locks and approval requirements.

### 4.2 Assessments and examinations (P1/P2)

Support dynamic scheme-based components, best-of-N, averaging, weighted/calibrated marks, scaling, conversion and rounding. Distinguish zero, absent, pending, exempted and draft values. Prevent negative or above-maximum values; ensure required component data is complete before final calculation. Faculty can enter manually or via validated imports. Students see submitted marks immediately as provisional; HOD or authorized exam coordinator verifies/finalizes. Allow corrections for 48 hours after submission unless already locked; late changes require documented approval and version history. Notify parents after each published internal assessment under consent policy. Support exam schedules, eligibility, seats/rooms, invigilation, attendance and restricted question papers. Enter university results manually or via import, calculate scheme-specific grades, SGPA/CGPA and track failures, backlogs, revaluation and supplementary exams. Do not imply official result certification without validation. Export approved internal sheets and reports.

### 4.3 Timetable and workload (P1/P2)

Manual timetable creation is the operating mode; coordinator prepares and HOD approves publication. Include drag-and-drop and validated Excel import, daily/weekly section, faculty, room and lab views. Automatic generation is an approved enhancement to be completed before full release, but must remain optional and report unsatisfied constraints instead of publishing an invalid schedule. Configurable working days, period lengths, breaks and Saturday schedules; check faculty, rooms, lab capacity, availability, subject hours, cross-department conflicts, concurrent student batches and workload limits. Publish approved changes immediately and notify affected people. Substitution assignment is manual, with automatic suitability/availability/workload recommendations, acceptance/rejection, approval and temporary scoped attendance access. Preserve timetable versions and planned/actual workload. Manage room bookings, capacity, maintenance and utilization.

### 4.4 Assignments, learning and syllabus (P2)

Faculty publish assignments, instructions, deadlines and marks; accept online files/text and physical submissions tracked digitally. Block late online submissions; authorized staff may record physical late submissions as late without implying acceptance. Resubmission respects deadlines and explicit permissions. Support group/individual assessment, rubrics, feedback, revision history and assignment-to-IA integration. Publish marks immediately when evaluation is published. Similarity checking flags matches for human review; never automatically penalize students. Direct faculty publication of subject/module materials, file uploads and external links, resource history, preview, search and reuse under access and copyright rules. Quizzes, objective marking, discussions, doubts, feedback and lab record submission. Maintain scheme syllabus, topic plans, CO mapping, lesson approval, teaching diary and intended versus actual completion. Faculty update diary daily; integrate timetable and attendance to reuse class records. Compute syllabus completion using defined topic/hour basis.

### 4.5 Mentorship, communication and student development (P2/P3)

Manual and automatic balanced mentor assignment with verification; monitor assigned students, support meetings, action plans and follow-ups. Restrict confidential counselling records to assigned mentor and explicitly authorized personnel; ordinary academic summaries and parent alerts exclude counselling data. Academic-risk flags support human mentorship, not punitive automatic decisions. Identified and anonymous grievances, confidential routing, tracking, escalation and resolution; anonymous identity must not be disclosed through ordinary logs or reports. Collect course/faculty/department feedback with appropriate privacy. Parent contact verification, consent, preferences, language, delivery log and communication history; daily absentee notices, assessment publication, shortage and authorized progress alerts. Email, SMS, WhatsApp and in-app/push channels. External delivery depends on provider provisioning; failures remain visible, retry safely.

Mini/major projects: student-created teams with faculty approval, title/proposal approval, guide assignment, milestones and reviews, panel, marks, files, links, human-reviewed similarity checks and archival. Placement/internship: student skills/resumes, opportunity notices, configurable verified eligibility, registration, rounds, offers, internship approvals/progress/evaluation, higher education and entrepreneurship. Achievements/activity points verified by faculty or coordinator; portfolios, clubs, registration, events, attendance, feedback and certificates. Confidential data and evidence are permission-controlled.

### 4.6 Administration, laboratories and documents (P2/P4)

Student leave/OD approved by mentor/class teacher within delegated limits; escalations outside limits follow authorized workflow. Faculty leave HOD approval; integrate affected classes and substitutions. Medical attachments restricted. Maintain department meetings, minutes, action items, approvals, circular numbering/publication by HOD and authorized staff, audience-specific acknowledgments and calendar. Maintain equipment/computer/software/license, purchases, issues/returns, condition, stock, maintenance, warranties, disposal and physical verification. Lab and office staff use assigned inventory permissions. Department budget/expenditure/purchase/vendor/quotation/order/invoice tracking restricted to HOD and specifically authorized office staff; respect institutional spending authorization, not a replacement for accounting. Document repository, categorized versions, templates/letterhead/numbering, approved signature/seal and certificates. Automatic issuance only for preauthorized eligible categories, other requests require approval; verification ID/QR and revocation reveal only necessary details. Track delegated tasks, priority, recurring schedules, evidence, approval, reminders and reassignment.

### 4.7 Accreditation and faculty development (P5)

Configurable program/scheme criteria and outcome mappings, CO/PO/PSO/PEO and Bloom taxonomy. Authorized approval of mappings, assessment question-to-CO links and direct/indirect attainment based on approved methodology and available evidence. Configurable weights and targets, survey privacy by category, verified calculation and controlled corrections with data provenance. Track gap/action/improvement history. Use NBA criteria and NAAC departmental contributions (AQAR/SSR); automatically retrieve authorized existing records and allow evidence uploads, coordinator management with HOD approval, readiness/missing-evidence reports. Do not invent missing evidence or per-question university data. Faculty qualifications, publications, projects, research funding, FDPs, industry interactions and achievements. Compile course files automatically with faculty customization, audit checklists, findings/action-taken reports and multi-year comparisons.

### 4.8 Dashboards, reports and automation (core/P6)

Provide default role-specific dashboards with permitted customization, live updates, scoped global search, quick actions, filters, drilldowns, notifications, approvals and task centres. Provide centralized report templates, configurable report builder, filters, columns, totals, charts, logo/letterhead and authorized signatures, PDF/Excel/CSV/Word, on-demand/scheduled exports and access-controlled historical regeneration using versioned source records and templates. Support background jobs with retries, deduplication, failure notifications and completeness warnings. Automate routine calculations, approval routing, deadlines, recurring tasks, event/remedial/mentor alerts and accreditation collection. Mandatory institutional alerts and user preferences coexist; apply consent and privacy restrictions. Authorized manual corrections include reasons, approvals and immutable history.

## 5. Technical architecture and non-functional requirements

Approved stack: PWA with Next.js/React/TypeScript, Tailwind CSS, Next.js server-side APIs, PostgreSQL via Supabase, Supabase Auth and Storage, proposed Vercel deployment, Git/GitHub, Recharts, server-side PDF library (ReportLab only if a compatible Python worker is selected), ExcelJS, IndexedDB, background job queues/scheduling, Vitest and Playwright. Use a modular monolith initially with bounded modules and centralized domain logic. Exact library versions, infrastructure plans and database/API design follow in separate design specifications. Do not rely on free-tier production guarantees.

Institution owns production accounts/source/data; India hosting preferred, subject to approved availability and compliance. Development uses free tiers where practical and synthetic records; separate staging/production, public repository (code and synthetic data only), secret management, no real records or secrets in commits/ZIP. Capacity targets: 1,000 students, 100 staff, 200 concurrent users initially; 10,000 students future institution scale. Performance targets are acceptance targets under an agreed representative workload: dashboard ≤3s, attendance submission ≤2s, standard search ≤2s, marks submission ≤3s, standard report ≤10s; large reports asynchronous. 99.9% monthly availability target, RPO ≤24h, RTO ≤4h. Daily encrypted database and attachment backups, 90-day retention, off-site backups, restore drills, alerts and selective/point-in-time recovery where supported. Confirm costs, SLAs, regional hosting, retention and operational ownership before production.

Security: secure credential hashing via approved auth provider; MFA, session expiry/revocation, rate limiting, suspicious logins and secure recovery. Server-side validation and authorization, database RLS, encryption at rest/in transit, scoped signed file links, input/file/MIME/size validation, malicious file detection, injection/XSS/CSRF protections, dependency scans, error redaction, security logs and incident response. Use transactional changes, constraints, unique stable IDs, indexed queries, versioned migrations, concurrency checks, validated imports, data consistency verification and authorized exports. Protect local offline data and disable offline cache for confidential counselling, finance and finalized marks. Test cross-role and cross-department boundaries, expired grants, import failure, export access, wrong recipient, stale offline edits, notification duplication and restoration.

Responsive English/Kannada UI, institutional branding once supplied, dark/light modes, keyboard navigation, screen reader support, accessible contrast, search, pagination, loading/error states, destructive confirmation and low-bandwidth optimization. Integrate email/SMS/WhatsApp Business API/push, Google Drive and Calendar where authorized, Excel, certificate QR, similarity-check service, GitHub project links, institutional email and optional VTU API. Google Drive as an end-user integration is distinct from source management; project files must be maintained in GitHub, not Drive. Paid/unsupported integrations require institution-approved alternatives and budget decisions.

## 6. Development milestones (not public releases)

| Priority | Groups |
|---|---|
| P1 | Authentication and access control; student/faculty records; academic regulations; subject allocation; attendance; internal assessments; timetable |
| P2 | University examinations; faculty workload/substitution; assignments/resources; syllabus/lesson planning; leave/OD; parent communication |
| P3 | Mentorship; grievances; projects; placements/internships; achievements/activities |
| P4 | Meetings/circulars; academic calendar; laboratory/inventory; budget; documents/certificates; tasks |
| P5 | OBE/CO-PO; NBA/NAAC; faculty development |
| P6 | Advanced reports/automation, with basic reporting and security in earlier groups |

Build all approved modules before first full CSE deployment. Develop/test sequentially and integrate continuously. Use synthetic records and module-level tests. Manual and bulk migration of authorized historical data after verification. Prioritize reliability/quality; no invented deadline. No nonfunctional release controls or fake metrics. Source code maintained in public GitHub repository (approved 28 December 2026; no confidential records or credentials) with descriptive commits and changelog; push tested updates after each modification when write access is available; deliver complete updated project ZIP here (no secrets or real student data). No Google Drive source backup. Institution approval and training/handover required before production.

## 7. Acceptance and release gates

1. All approved requirements in the register implemented and individually verified; any approved alternative documented.
2. Eight roles function correctly; multi-role and department boundaries, scoped grants and expiry verified.
3. Academic calculations tested against institution-approved official scheme examples.
4. All cross-module integrations function without data duplication or inconsistent totals.
5. No unresolved critical/high-severity security vulnerabilities; security review completed.
6. No nonfunctional buttons or incomplete production workflows.
7. Reports match validated source records and official templates.
8. Offline attendance synchronizes reliably, including conflict/lock handling.
9. Backups restored in a controlled recovery drill.
10. Desktop, mobile, keyboard, screen-reader and low-bandwidth usability tested.
11. Performance/capacity/availability and recovery targets verified against agreed conditions.
12. Institutional data migration validated and reconciled.
13. External integrations or approved alternatives operational.
14. User acceptance testing completed and signed off.
15. Technical/user/admin documentation and institution handover complete.
16. Institutional authorization to process real records and deploy obtained.

## 8. Unresolved institutional dependencies

| Information required | Impact |
|---|---|
| Official SIET logo, branding, institutional identity and working hours | Branding/timetable production configuration |
| Actual student/faculty counts, deployment budget and infrastructure ownership | Capacity, provider plans, operations |
| Applicable VTU batch/scheme rules, attendance and OD treatment, IA formulas, passing/credits/CGPA/promotion rules | Academic calculation/eligibility validation |
| Existing authorized master/attendance/marks/result records | Production migration |
| Official report, certificate, course file, NBA and NAAC templates; SIET attainment methodology | Report and accreditation acceptance |
| Actual approval hierarchy and delegated limits | Workflow configuration |
| Verified parent contacts/consent, institutional privacy/retention policy, incident response procedure | Data protection and communication |
| Authorized SMS/WhatsApp/email/push credentials, similarity provider, VTU API access | External integration approval/alternatives |
| Development resources/team and deadline | Schedule estimation |
| GitHub write access verified; branch and commit tracking | Direct updates and version tracking |

No unverified official formula, provider availability, current legal requirement or cost is represented as a confirmed fact; these must be verified at the relevant design/production gate. This SRS does not authorize processing real data or deploying a live system.

## 9. Change control and traceability

Use stable register IDs in issues, commits, design/API specifications and test cases. Requirement status starts `Not implemented`; change only with test evidence and reviewer approval. Record deviations and impacts on security, academic calculations, reports, schema and migration. Resolve overlaps by linking shared domain functionality while retaining individual acceptance contexts. The register's priority mapping is derived from the approved 28 module groups; cross-cutting platform, security and basic report capabilities start in P1 and continue in later milestones. Subsequent design documents will provide exhaustive role-permission matrix, ER diagrams, API contracts and page inventory. No application code or schema is part of this SRS package.
