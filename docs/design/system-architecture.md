# System architecture specification

Version 0.1 | Baseline SRS 1.0 | Design stage; no application code or live infrastructure

## 1. Architectural decision

Use a modular monolith: one Next.js/React/TypeScript PWA and application server, PostgreSQL on approved Supabase infrastructure, Supabase Auth and private Storage, plus a bounded worker process for asynchronous tasks. Deploy the frontend/server to Vercel if the approved plan meets capacity, residency, reliability and background processing requirements. Keep the business logic independent of hosting-specific APIs. Each module owns its domain tables and service operations; shared interfaces coordinate workflows. This is a design proposal derived from the approved SRS, not a provisioned architecture or an assertion of vendor capabilities.

- TypeScript shared domain contracts; React and Tailwind for accessible UI; Recharts for authorized analytics; ExcelJS for Excel; choose a compatible server-side PDF library after testing institutional templates; Word export library to be selected.
- Centralize policy evaluation, identity resolution, validation, transaction boundaries, calculations, audit and event processing. Avoid duplicated business logic in UI, API, report and worker paths.
- No independent microservices at launch. Keep asynchronous workers separately runnable; investigate queue/scheduler hosting, retry and monitoring capabilities before production.
- PostgreSQL normalized authoritative records; row-level security (RLS) and scoped server operations, integrity constraints and transactional domain updates. Workflows cannot rely solely on frontend controls.
- Institutional accounts own infrastructure and repository. India-based region preferred, subject to provider verification and institution authorization. Prototype free-tier where possible. No production secrets, student records or credentials in GitHub or ZIP.
- Do not go live until all internal milestones and acceptance gates pass.

## 2. Component and trust-boundary view

```mermaid
flowchart TB
  U[Eight roles on web / installable PWA]
  CACHE[IndexedDB: minimal offline roster, timetable, pending drafts]
  U <-->|Authorized cache / sync queue| CACHE
  U -->|HTTPS + session| UI[Next.js UI and server endpoints]
  UI --> AUTH[Identity and session verification]
  AUTH --> IDP[Supabase Auth]
  UI --> POLICY[Authorization and validation]
  POLICY --> MOD[Domain services]
  MOD -->|Scoped identity + transactional write| DB[(PostgreSQL + RLS)]
  MOD --> FILE[Private object storage + scan workflow]
  MOD -->|Transactional event/outbox| DB
  DB --> WORKER[Scoped background workers]
  WORKER --> REPORT[Reports, calculation and notification jobs]
  REPORT --> FILE
  REPORT -->|Authorized gateways| EXT[Email / SMS / WhatsApp / push / approved integrations]
  DB --> BAK[Encrypted controlled backup and recovery]
  UI --> OBS[Redacted logs, audit and health metrics]
  WORKER --> OBS
```

Client input never determines trusted identity, department, grants, prior versions, marks or eligibility. Authenticated server verifies session and retrieves active assignments. Storage object keys cannot be guessed into access; signed downloads are authorized at issuance with short lifetime. Public certificate verification is a narrow separate route. Workers do not impersonate unrestricted admin. Deployment secrets reside in provider secret stores or authorized environment configuration; only public-safe browser configuration can leave server.

## 3. Logical module boundaries

| Module | Owns | Main downstream relationships |
|---|---|---|
| Identity & platform | Account mapping, institution, departments, memberships, scoped grants, MFA/session state, audit | All modules; no raw academic content implied |
| People & records | Person/student/staff master, contact versions, emergency/parent consent, verification, admission/status history | Academics, mentorship, communications, certificates |
| Academic configuration | Schemes, rule versions, courses, year/term, sections, enrollment, promotion and assignment | Attendance, marks, timetable, workload, OBE |
| Scheduling | Room/lab availability, published schedule versions, sessions, cancellation/reschedule, substitute assignments | Attendance and diary sessions, workload, reminders |
| Attendance | Session/student attendance state, separate leave context, adjustments, corrections, snapshots | Eligibility, progress, reports, notifications |
| Assessment & exams | Component definitions, draft/submitted/reviewed/final scores, exam schedules, results/revaluation, grade calculations | Assignment/project marks, eligibility, OBE, report export |
| Learning | Assignment, submission, evaluation/rubric, resource, quiz, discussion and lab record | Assessment, syllabus, outcome evidence |
| Teaching diary | Scheme syllabus topic, lesson plan, actual class record and completion | Attendance, workload, HOD dashboard, course files |
| Mentorship and grievance | Mentee assignments, progress, action plans, separate confidential counselling and grievance cases | Approved academic summaries; restricted parent communication |
| Student development | Projects, teams, guide/panel, milestones, internships, placement, achievements, clubs/events | Assessment, activity points, accreditation |
| Department administration | Leave, minutes, notices, calendar, tasks, approvals | Substitution, notifications, audit, staff workflow |
| Lab & inventory | Equipment assets, stock movements, license, maintenance, bookings | Room scheduling, budget, accreditation |
| Budget | Department budget allocation, request, procurement evidence and expenditure | Inventory and reports; no payroll/accounting/payment |
| Documents | Repository metadata, version, request, template, issue/revoke, certificate verification | Profile and event data, approvals, exports |
| Accreditation & faculty development | Versioned OBE outcomes/mappings, evidence, attainment and surveys, NBA/NAAC, faculty records, audit actions | Academic source records, project/placement/activities/inventory/budget |
| Reporting & dashboards | Scoped views, template versions and immutable report manifests, generation state | Read authorization for authoritative owners; no separate manual academic records |
| Automation & communication | Event outbox, jobs, rule schedules, notification channel/preferences, delivery and retry state | Domain services; real sending only under provider and consent authorization |

Module dependencies are acyclic at the service-contract level where possible. Shared workflows use commands/events rather than direct cross-module table mutations. Each module must preserve read/write boundaries and integrity; shared IDs and constraints enforce references. Do not invent a second independent student roster per module.

## 4. Data model principles (pre-ERD)

Detailed tables, columns, foreign keys and migrations belong in the next database design stage. Core decisions:

- Stable internal IDs for people and accounts; USN/employee ID are verified external identifiers with uniqueness and effective history. Student awaiting USN uses internal ID with approved onboarding, not fabricated USN. One person may have more than one verified responsibility; no duplicate account per role. Maintain identity mapping independently of email changes or auth-provider subject.
- Institution, departments, membership and scoped role-grant records; effective dates, grantor, purpose, delegation, revocation, actor and target. Institution/department ownership on domain records where appropriate, validated via foreign keys and derived relationships. Shared resources and cross-department transfers require explicit rules and scopes.
- Academic year, odd/even term, admission batch, regulation version, course catalog, course offering, section and lab batch are separate linked concepts. A course catalog record is not a teaching assignment. Students enroll into historical offering instances. Promotion/section changes create new term records without editing previous term history.
- Unique session identities and per-session student attendance. Timetable versions are published for effective dates; actual sessions retain planned version and revisions. Cancelled classes have non-conducted status, not absent students.
- Assessment score is tied to component version, student enrollment, individual evaluator and submission revision; distinct state for missing, zero, absent, exempted and pending. University results maintain source version and attempts/revaluation. IA and attainment calculation runs keep source snapshot/IDs, formula/config version, result and approval.
- Separate actual and derived academic records, read-only calculations except approved audited correction; no silent mutation of locked results.
- Files are referenced by metadata (classification, owner, purpose, object ID, version, scan status and retention), not arbitrary path supplied by client. Private bucket, quarantined upload and authorization before access. Confidential counselling/medical/grievance attachments and budget evidence use additional restricted access.
- Use transactional consistency for marks/attendance/stock/numbering and approval. Unique constraints and explicit idempotency keys prevent duplicate retries. Use effective-date versioning, immutable finalized history and auditable amendments rather than destructive replacement. Optimistic record versions detect stale edits.
- Capture temporal information in a consistent UTC format; render institutional dates/time in configured timezone (Asia/Kolkata initially proposed). Store academic session date and calendar context separately where needed. No fixed holidays or hours without institution data.
- Avoid hardcoded regulation calculation constants; use versioned validated configuration with explicit component ranges, eligibility, thresholds, rounding and formula types; verify against official examples. Reject incomplete formula/data rather than produce apparently official results.
- Implement audit append controls, integrity verification, sensitive value redaction or restricted audit storage. Define retention, recovery and purge procedures after institution review. Logs must not become a second unprotected copy of sensitive information.

## 5. Authentication and authorization design

Use the approved identity provider for secure credential verification, token/session lifecycle and MFA, subject to verification of provider capabilities. Keep a server-side normalized identifier mapping from USN/employee ID to provider identity. Provider authentication flow (including account aliases, recovery address and temporary password handling) must be validated in a synthetic proof-of-concept before selection. Return generic errors to avoid username enumeration; rate limit both identifier and network signals. Do not generate guessable or shared passwords or expose provider administrative credentials. Store no password hashes outside the identity provider. Recovery verifies contact and identity; revoke/reset sessions on required changes.

Every authenticated request resolves the provider identity to active application account and institution membership, confirms required MFA and first-login state, resolves active role/action grants, validates resource scope, applies field and workflow state constraints, executes a transaction and records required audit facts. The role view affects navigation only. Do not trust editable client-side claims or long-lived cached authority. RLS should derive scope from server-validated identity/grants and deny by default; verify RLS for all tables/views/storage and indirect relationships. Sensitive columns and attachments require explicit projections, object-level policies and controlled access, not only generic row checks. Elevated service credentials stay server-only and limited to approved operations; if a technical service key bypasses RLS, isolate its usage and reapply authorization in the constrained server method. No direct unrestricted client DB access.

Detailed action scopes and restriction examples are in [role-permissions.md](role-permissions.md). Administrative privilege is not confidential academic authority. Use service capabilities for jobs, role revocation and temporary expiry; approval delegation must not be broader than grantor's authority. Proposed separation-of-duties default prevents requester self-approval of sensitive amendments. Escalation hierarchy and exception cases require SIET sign-off.

## 6. Interface contract principles

API specification follows the ERD. Proposed application endpoints are versioned server endpoints for identity, people, academic setup, schedule, attendance, assessment, learning, mentoring, projects, placement, administration, inventory, documents, OBE, reporting and jobs. Use paginated scoped listing, stable sort, cursor where useful, validated filter identifiers and narrow action endpoints rather than arbitrary table CRUD for workflows. Server determines authorized fields and never returns raw rows containing unrelated columns. Use typed request/response schemas, standardized safe errors, correlation IDs, per-operation permissions, record version and idempotency tokens on writes.

Example generic operations (illustrative, not final routes):
- draft/create import -> preview validation -> approve/apply -> result summary/rollback where authorized
- draft -> submit -> review -> publish/lock; after lock, create correction request -> approve -> append amendment
- create report job -> return job identifier -> status -> authorized expiring download
- upload request -> authorized staging -> validation/scan -> approved metadata -> authorized download
- offline sync batch -> per-record verification, applied/conflict/rejected status -> scoped reconciliation

Never perform writes via GET routes. Protect cookie-authenticated writes from CSRF where applicable. Sanitize rich text and attachments; restrict embedded content and external URLs. Rate limit login, search, verification, report creation and uploads. Validate file content, extension, bytes and type. Bulk imports require preview, validation and confirmation; keep row-level errors with sensitive details visible only to authorized responsible user.

## 7. Critical workflows

### 7.1 Attendance and offline synchronization

```mermaid
sequenceDiagram
    participant F as Assigned faculty
    participant P as PWA
    participant A as Authorized attendance service
    participant D as PostgreSQL
    participant J as Notification worker
    F->>P: Open scheduled class and roster
    P->>A: Request active session + scoped roster
    A->>D: Validate assignment and session
    A-->>P: Minimal roster + version
    F->>P: Mark attendance
    alt Offline
      P->>P: Protect draft + session/version + unique operation ID
    end
    P->>A: Submit or synchronize
    A->>A: Reauthorize, check lock, expiry and idempotency
    alt Valid version
      A->>D: Atomic attendance records, audit and outbox
      A-->>P: Acknowledged records / new version
      D-->>J: Eligible committed event
      J->>J: Validate verified contact + consent + deduplication
    else conflict or expired assignment
      A-->>P: Conflict/rejected metadata
    end
```

Attendance states: unrecorded/draft, submitted, locked, correction requested, approved amended revision (actual absent/present distinct from record state). Update calculated attendance only from conducted eligible sessions. Immediately show the student's own submitted attendance. Editing allowed for 24 hours after submission if not locked; late or stale offline drafts do not bypass original deadline. Approved OD/leave/medical leave tracked separately and do not directly convert absence. Reconcile approved adjustment only when official basis exists. Parent daily digest scheduled after institution-agreed cutoff; suppress duplicate, incorrect or unverified-recipient alerts; send correction where authorized. Do not show predictions as official eligibility.

Offline cache contains minimal roster, timetable and permitted drafts; no counselling/finance/finalized marks. Partition by account and institution, wipe on explicit logout/account switch and expire locally; protect as far as verified browser capabilities permit. Browser local storage alone does not guarantee protection on a compromised device. Enforce online revocation immediately upon reconnection; restrict offline access duration and record acceptance when grant expires. Conflict resolution must not merge incompatible attendance revisions automatically. Record offline operation IDs distinctly from server event/job IDs.

### 7.2 Internal assessment, results and OBE

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Submitted: authorized faculty
    Submitted --> Submitted: correction within 48h and not locked
    Submitted --> Verified: authorized review
    Verified --> Locked: HOD or exam coordinator approval
    Locked --> CorrectionRequested: reason + evidence
    CorrectionRequested --> Locked: rejected
    CorrectionRequested --> Amended: approved new revision
    Amended --> Locked: approved final revision
```

Student sees submitted values as provisional immediately; parent notices only after authorized published assessment. Distinguish published provisional status, final lock, verification and correction history. Validate maxima and rules, do not treat pending as zero, compute only eligible complete inputs with versioned formulas and traceability. Locking overrides 48-hour edit window. Amendments append versions, recompute impacted derived marks or eligibility with a reason and audit, preserve previous reports and regenerate only by explicit current/historical version selection. University marks imports capture source authority; no unauthorized portal access. OBE calculations consume approved question-level/course evidence when available, versioned mappings, targets and survey methodology; missing evidence remains missing and prevents unsupported claims. Keep provisional displays clear when dependent values change.

### 7.3 Timetable, leave and substitution

Coordinator creates/imports draft; validate faculty, room, lab, enrollment/group, hours, working days, breaks, capacity and shared resources. HOD approves version. Manual is default; optional automatic generation is a constrained scheduling candidate, not published until verified/approved. Faculty leave identifies affected session(s); suggest available faculty based on subject suitability/workload without auto-assignment. Authorized manual selection, acceptance/approval and exact temporary session grants; close grants on expiry/cancellation. Preserve original and replacement entries. Changes publish notices immediately after authorized publication. Schedule cancellation prevents absent records. Use transactional resource reservation and conflict recheck at approval because multiple editors may race.

### 7.4 Files, approvals and certificates

Create request with authorized purpose, upload to temporary quarantine, verify content and scan, then attach versioned metadata. Unscanned/failed uploads are not accessible. Approval routing uses type, department, delegated limit and role; no unresolved approval path auto-approves. Certificate generator reads verified profile and approved template/source snapshot; assigns unique serial transactionally; signature/seal usable only through approved operation. Automatic generation limited to predefined eligible categories. Verification endpoint returns minimal valid/revoked/invalid result under rate limits; PDF requires separate authorized access. Issuance history retained; revocation does not destroy record. Budget approvals track departmental authority, not execute payments.

## 8. Event-driven jobs, reports and integration boundaries

Use transactional outbox written alongside domain change to avoid reporting a committed action as missing or delivering an uncommitted change. Workers claim eligible jobs safely using transaction/lease, persist attempts and idempotency keys, retry transient errors with bounded backoff, record terminal failures/dead-letter for authorized operator review. Never log secret provider headers or sensitive bodies. Job payload references resource IDs and minimal context rather than entire academic or counselling records. Check current record state, recipient permissions and consent at dispatch, not just enqueue. Reauthorize scheduled reports when generated and downloaded. Use job capability restricted to operation, department, recipient and purpose. Never replay old emails/SMS blindly after restore.

| Domain event (illustrative) | Derived action |
|---|---|
| Attendance submitted or corrected | Update authorized aggregate, shortage analysis, daily notification digest, report manifest |
| Assessment submitted | Student provisional display; no parent publication event yet |
| IA marks published or amended | Published result notification, authorized analytics and attainment recomputation |
| Timetable published | Scope-specific notification and new session version |
| Staff leave approved | Suggest substitute candidates; no auto-assignment |
| Assignment evaluated | Published feedback and validated IA component synchronization |
| Certificate authorized | Generate PDF and issuance/verification metadata once |
| Stock threshold reached / warranty approaching | Authorized maintenance/inventory alert |
| Accreditation evidence approved | Refresh readiness metrics, missing-evidence report |

Maintain a report manifest: report type, filters, requester and intended audience, authorized data version/snapshot, template/formula version, generated time, status, source lineage, checksum and expiry. Permit historical regeneration using preserved versions, not rewriting old values with current data unless clearly labeled. Exports must apply same scopes as screens and exclude unverified or confidential fields unless separately authorized. Large exports queued; validate at execution and download; limit abusive queries. Neutralize spreadsheet formula injection in untrusted exported text; retain meaningful numeric values.

Separate external adapter interfaces for email, SMS, WhatsApp Business, web push, Drive/Calendar user workflows, similarity service and authorized VTU integration. Use a non-delivering synthetic adapter during development. Production sending must be provisioned, authorized, consent-aware, tested for wrong recipient and documented failure handling. Costs, quotas, residency, provider limits and availability are not yet verified. If approved API unavailable, no scraping or pretending integration exists; institution approves manual alternative. GitHub is sole project source destination, not Google Drive.

## 9. Deployment, recovery and observability

```mermaid
flowchart LR
    DEV[Synthetic local development] --> CI[Public GitHub CI checks]
    CI --> ST[Separate staging + synthetic / approved test]
    ST -->|Acceptance and institutional authorization| PROD[Institution-owned production]
    PROD --> MON[Health and redacted monitoring]
    PROD --> BAK[Encrypted database + object backups]
    BAK --> DR[Controlled restore exercise]
```

Use version-pinned dependencies and lockfile, separate secrets/envs, versioned schema migrations, reproducible seed for synthetic testing. Staging/production data and identity projects independent; no production credentials on developer client. CI runs lint/typecheck, unit/integration tests, role/RLS negative tests, E2E, security scans and migration validation. No rollout on failing critical checks. Back up before migrations; backward-compatible changes and explicit rollback/recovery plan; no destructive schema migration without review. Deploy approved version, record commit and migration IDs, provide maintenance mode and rollback strategy.

Approved targets: 1,000 students and 100 staff, 200 active concurrent users initially, future 10,000 students. Dashboard ≤3 s, attendance ≤2 s, search ≤2 s, marks ≤3 s, report ≤10 s for agreed standard dataset; larger jobs asynchronous. Validate with agreed realistic network, device, data volume and percentile definitions; use indexed scoped filters, cursor pagination, limited fields, controlled cache invalidation and async report generation. Never expose private pages via shared CDN cache. 99.9% monthly availability target, daily backups with 90-day retention, RPO 24 hours and RTO 4 hours target; count provider outages and validate actual pricing/plan feasibility. Don't promise free tiers meet service level.

Backup both database and object content, version manifests and protected storage; keep off-site encrypted copies, record completion and checksum, monitor failures; practice restore in restricted environment. Verify restored source-to-file consistency and count reconciliation. Restrict restore access, review dual control and reapply current consent/permission revocations. Test failure modes: partial upload/import, provider outage, repeated retries, duplicate notifications, database conflict, stale cache, restore and invalid migration.

Observability: redacted request/job IDs, latency/error counters, job backlog, delivery failure rates, audit event integrity, security alerts, storage utilization, backup freshness, admin system health. Keep logs free of plaintext credentials, medical/counselling content, resume details, marks and unnecessary personal identifiers. Set retention/alert ownership and incident handling before production. No production monitoring dashboards expose confidential records by default.

## 10. Architecture decisions and open verification

| ID | Decision | Status / constraint |
|---|---|---|
| ADR-01 | Modular monolith with background workers | Approved stack alignment; worker hosting/queue design pending |
| ADR-02 | Stable internal person identity and scoped grants | Proposed implementation approach, verify identity provider flow |
| ADR-03 | PostgreSQL RLS plus application authorization | Design decision; validate policy coverage and field protection via tests |
| ADR-04 | Versioned academic rules and immutable finalized revisions | SRS aligned; official scheme/formula examples pending |
| ADR-05 | Manual timetable/substitution operating mode, optional auto generator | SRS aligned; actual constraints pending |
| ADR-06 | Limited PWA offline queue and reauthorization on sync | SRS aligned; storage/device risks and expiry duration pending |
| ADR-07 | Transactional outbox/idempotency for jobs and integrations | Proposed reliability mechanism; worker service choice pending |
| ADR-08 | Private staged file storage, scan and scoped expiry | SRS aligned; scanner, storage limits and signing solution pending |
| ADR-09 | Provider-region and free-tier development, institution ownership | Verify plans, capacity, residency, privacy and budget |
| ADR-10 | Public GitHub (code only) and tested ZIP per confirmed change | Public visibility explicitly approved by user; confidential records and secrets prohibited |

No claims of current provider plan limits, legal compliance, exact VTU thresholds, assessment formulas or accreditation rules are made here. These are dependencies for production and should be verified using official sources and institutional authorization. Further design: role-permission sign-off; normalized schema and ERDs with constraints/RLS; API contract; page/action inventory; calculation fixtures; test case catalog; production readiness plan. Requirements register statuses remain Not implemented.
