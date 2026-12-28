# API specification

**Version:** 0.1.0 | **Project documentation baseline:** 1.3 | **Status:** Logical API design, not implemented or deployed.

This contract follows SRS 1.0, the 134-operation role-permission matrix, the architecture and logical database design. It contains **312 candidate API operations on 274 distinct paths and 279 JSON-schema components**, including shared error/pagination schemas. The counts describe this design inventory, not unique functional requirements. All 134 permission IDs are linked to at least one operation; all 69 requirement groups are mapped either to operations or to cross-cutting controls and release gates. This does not establish feature-by-feature implementation completeness.

## Files

- [OpenAPI 3.1 JSON contract](openapi.json) — structured routes, schemas, inputs, response projections, error statuses, security and workflow metadata.
- [API catalog](api-catalog.csv) — searchable operation IDs, paths, permission IDs, model tables, conditions and schemas.
- [Permission coverage](permission-coverage.csv) — every approved action permission and related API operations.
- [Requirements-group coverage](requirement-group-coverage.csv) — endpoint and cross-cutting requirement mapping.

The OpenAPI file is compact by path and schema to make version diffs manageable. It is valid JSON and structurally checked against the internal catalog. No live requests are available. Full independent OpenAPI tooling validation, physical schema refinements, precise domain config schemas, server implementation and end-to-end test cases remain future work. The API and data model are deliberately versionable; the proposed contracts may be refined without silently dropping approved requirements.

## 1. Transport, authentication and authorization

Proposed base path: `/api/v1`, served by the Next.js application. Use HTTPS and versioned contracts. Inputs and responses use JSON except file bytes uploaded/downloaded through separately authorized short-lived object access. No raw PostgreSQL table access from web clients. Institution data owner and active department membership are resolved server-side.

- Authenticate using USN or employee ID via a verified server-side identifier-to-provider account mapping. The identity provider handles passwords, recovery and MFA. Exact provider flow, token lifecycle and session cookie representation must be tested; no password hashes in our application database. Login and recovery return safe generic errors, rate limit and prevent identifier enumeration.
- HOD/Super Admin require MFA. Initial temporary-password-change and MFA challenge endpoints may use a restricted onboarding session which **cannot** access academic APIs until required gates complete. Session/logout/recovery enforce revocation and cookie protections.
- An authenticated endpoint verifies current active account, institution, role, scope grant, action permission, MFA/stage, resource, field classification, workflow state and effective time. Route parameters, body IDs, filters, user dashboard role and supplied department IDs are untrusted. A permitted role can still be denied for an out-of-scope resource. RLS, service projections and storage enforce the same access. No administrative bypass for academic/counselling/financial content.
- `x-permission-ids` maps to the existing permission registry; multiple IDs are **context-dependent** (specific required permission, authorized actor path and independent underlying source/field checks), never an unconditional OR. Import permission is selected by the server-validated import module. File permission requires the underlying domain entitlement and purpose. Report permission requires source read and report/export authority; approval decisions require exact workflow authority, not access to an approval queue. Job status is limited to owner or authorized operator.
- Student own records, faculty assigned courses/sections, mentor assigned mentees, coordinator delegated activity, office and lab staff assigned tasks, HOD own department and institution admin operational scope. Temporary grants expire and revocations affect current requests, jobs and offline sync.
- The five limited unauthenticated operations are login, recovery start/complete, anonymous grievance tracking by opaque protected token and public certificate verification. There is no public account registration; anonymous grievance submission starts from an eligible authenticated flow but must not expose identity in grievance record, routine logs, deduplication, reports or tracking. Anonymous tokens are protected, never in URL/query parameters, and returned only once.

## 2. Request, response and error conventions

Every path and query parameter uses declared typed schemas; reject unknown fields and invalid IDs. UUIDs are opaque identifiers, not entitlement. Validate JSON schema first, then domain-specific ranges, semester 1–8, verified scheme and cohort, date ordering, enrollment, workflow, enum state and file scan. The proposed ISO weekday is 1–7 Monday–Sunday. The `config` fields in schema components are versioned domain-specific payloads: define narrower typed schemas once institution methodology/criteria are verified; do not accept executable formulas, arbitrary SQL, unrestricted filter objects or arbitrary scope rules. Nullable/unavailable result values may be omitted in the design projections; do not replace missing or pending data with zero. Physical numeric precision and approved rounding are server-side decisions, not UI calculations.

Success envelope:

```json
{"data":{"id":"00000000-0000-4000-8000-000000000001","version":3,"state":"submitted"}}
```

List response:

```json
{"data":[],"meta":{"nextCursor":null,"hasMore":false,"limit":25}}
```

Return bounded pagination (proposed default 25, max 100), stable server-defined sort, opaque cursor bound to current user/scope/filters; filter only the documented fields. Scope before search, aggregation or pagination; no unfiltered total counts on protected resources. Return minimal typed projection rather than raw database rows. A missing optional marks/percentage field indicates unavailable data according to its explicit state. Do not show missing values as official outcomes. Use no-store for sensitive API responses and errors; no shared cache of authenticated content.

Error envelope:

```json
{"error":{"code":"STALE_VERSION","message":"The record changed. Refresh and review before retrying.","requestId":"00000000-0000-4000-8000-000000000002"}}
```

| Status | Intended behavior |
|---|---|
| 200 | Successful read or completed command |
| 201 | Resource/revision created |
| 202 | Accepted for processing; must return job/import/report status, not claim completion |
| 400 | Malformed request or unexpected fields |
| 401 | No valid session or required auth stage |
| 403 | Action forbidden when safe to disclose |
| 404 | Missing or unauthorized protected object; prevent existence leakage |
| 409 | Business conflict, lock, duplicate incompatible command, competing allocation |
| 412 | Stale ETag/expected version; return only safe current state when caller authorized |
| 422 | Semantically invalid input, unverified rule, incomplete required configuration |
| 429 | Rate limit; retry guidance when appropriate |
| 503 | Temporary service failure, not fabricated data |

Use stable error codes such as `INVALID_SCOPE`, `MARKS_OUT_OF_RANGE`, `ATTENDANCE_LOCKED`, `TIMETABLE_CONFLICT`, `RULE_NOT_VERIFIED`, `UPLOAD_QUARANTINED`, `IDEMPOTENCY_MISMATCH`, `STALE_VERSION`, `CONSENT_REQUIRED` and `DEPENDENCY_UNAVAILABLE`. Error safe messages and field-path codes must not leak protected content, raw SQL, credentials, provider internals or private records. Attach a request ID on all responses; log only redacted operational metadata.

## 3. Mutations, concurrency, approvals and background work

Use narrow action endpoints (e.g. submit, approve, publish, lock, request correction), not unrestricted CRUD for finalized records. Never use GET to mutate state. All authenticated commands require origin/CSRF validation as appropriate to the chosen cookie session. Proposed `Idempotency-Key` required for creation/workflow commands: bind to actor or privacy-preserving anonymous context, method, resource scope and canonical request digest; same key and same request repeats authorized result without duplicate effects, same key with different payload returns conflict. Do not retain sensitive raw payloads to implement deduplication. Public/credential stage operations use provider-specific nonce/throttling rather than generic action idempotency.

Versioned commands use both `If-Match` and idempotency. Server issues opaque ETag on current resource reads and writes; approval queue/detail returns exact target version and resource ETag to authorize review. For other editable lists/details, expose current version/ETag in the authorized projection or add a resource-specific detail read before implementing modification. Do not invent opaque ETags on the client. Maintain record optimistic version, validated state transitions, locks and transactional audits. If-Match cannot extend the editing window.

Approvals are resource-specific: read pending items through authorized approval queue and submit via the appropriate domain decision endpoint. Pending approval authority follows verified institutional delegation, time limits and purpose. Requesters cannot approve their own sensitive amendments by default. Rejection, return, approval and authorized publication are distinct; no automatic approval when no eligible reviewer is available. After final locking, request and append a separate authorized revision, preserve old history and recompute impacted derived values with source lineage.

Use transactional database event/outbox and job queue. A command that creates a report, certificate, quiz/assessment calculation, timetable candidate, import or external notification returns accepted/queued status where asynchronous. Poll authorized job/report/import detail; do not treat queued work as done. Idempotent workers claim leases, apply constrained service capabilities, check current permission and state/consent, retry transient failures, track attempts, and expose safe failure code. Job retry does not replay an already completed side effect. Client cannot submit arbitrary executable automation.

## 4. Main workflow contracts

### 4.1 Attendance and offline

1. `GET /departments/{departmentId}/class-sessions/{sessionId}/attendance-roster` — assigned live session, roster and version.
2. Faculty may save a draft with `PUT .../attendance-draft`; draft is not student-visible. Submit with `POST .../attendance` using an idempotency key and session version. Require appropriate valid roster/status and actual conducted session. Cancelled class never generates absences.
3. Student immediately reads own submitted attendance via student-scoped endpoint. Edit for 24 hours only while unlocked; PATCH requires current version and reason. Post-lock/late correction request receives authorized reviewer decision and append-only change.
4. Separate approval-based adjustment under verified regulation where applicable; medical leave/OD record alone does not convert actual attendance to present. Derived percentage unknown when no class conducted. Predictions conditional on future sessions.
5. Offline manifest contains only minimal timetable/roster and expiry, not counselling, finance or finalized marks. Sync batches include unique operation ID, base version and statuses. Server reauthorizes active assignment, original lock/deadline and valid enrollment. Respond per operation (applied, duplicate, conflict, rejected); never silently overwrite. Wipe account-partitioned local data at logout/expiry/account switch. Client device compromise is not solved by browser storage alone.

Example synthetic submit body:

```json
{"marks":[{"courseEnrollmentId":"00000000-0000-4000-8000-000000000003","status":"present"}],"sessionVersion":2}
```

### 4.2 Marks, results and OBE

Create a versioned assessment definition tied to course offering and approved rule; enter a draft or submit assessment marks. Mark statuses scored/absent/pending/exempted separate; a numeric mark is allowed only for scored, bounded by versioned component maximum. Submit visible provisional own record immediately. Faculty edit within 48 hours unless final lock occurs sooner. HOD or authorized exam coordinator verifies and locks, publishes when authorized for parent notification, and approves later corrections as revisions. No arbitrary student marks write endpoint. Question-level score data must actually exist for direct attainment mapping.

Import or manually register university result sources and attempts; verify authorized source before derived grade and SGPA/CGPA/backlog. Calculation uses correct version of applicable official rule, not a fixed generic formula. OBE mappings and survey evidence depend on verified criteria/config, appropriately protected responses and approved direct/indirect weights. Calculate in job, show provenance and missing evidence, verify/lock; amendments require authorized correction and recalculation.

### 4.3 Schedule, substitution and leave

Coordinator drafts timetable, adds/edits slots, validates conflicts, may request optional generated candidate. Manual creation remains operating default; automatic generator not a substitute for HOD approval. Publish after concurrent conflict validation and effective-date control. Changes/cancellations/reschedules preserve history and immediately notify affected users. Room availability and session faculty/section/lab overlap validated from actual reservation/assignment state.

Leave requests belong to applicant. Mentor/class teacher may approve within delegated student limits; HOD approves staff leave, no self-approval. Approved staff absence identifies affected classes and enables recommendations, not automated substitution. Authorized staff manually propose suitable substitute, substitute accepts/rejects, approval grants exact temporary session capability until expiry.

### 4.4 Learning, projects and student support

Assignments allow online/file/text and physical submission recording; block late online submissions. Validate submission owner (individual enrollment or approved team, exactly one) and file purpose; faculty evaluation may publish feedback and link authorized marks to IA. Similarity review is human-led; provider output is not proof of plagiarism. Quiz endpoint never returns answer keys to eligible students; objective score calculated on server. Teaching diary links actual class session and syllabus coverage.

Projects register teams, proposals, guide/panel, milestones and reviews; restrict to involved students and assigned guide/panel. Placement, internships, achievements and event data use explicit consent, verified eligibility/evidence and granted scope; no auto-punitive decisions. Mentor appointment scheduling metadata separate from confidential case. Counselling notes require exact case access and are excluded from ordinary notifications/reports. Anonymous grievance tracking is limited to opaque token, not guessed identity. Survey participation and aggregate analysis separate; suppress revealing low-count results when privacy requires.

### 4.5 Files, reports, certificates, finance

Upload flow uses purpose-limited staging ticket, short-lived authorized byte upload, validation of exact bytes/type/size and hash, quarantine/scan, final clean state, then domain attachment. Reject malicious/unknown type, expired grant or unauthorized resource; object keys and signed links never grant unrestricted list access. Download reauthorizes resource and file state, returns expiring link. Do not expose credentials/signature source, private medical evidence or confidential file metadata via generic list.

Central reporting supports validated template/version, allowed filters/columns, selected format, authorized sources, asynchronous large exports, background status, manifest with completeness and lineage, access rechecked at download or scheduled distribution. PDF/Excel/CSV/Word implementation and exact layouts depend on official templates. Neutralize spreadsheet formula injection. Automated issuance only eligible preauthorized certificate categories; other requests need verified approval. Public QR verification returns minimum validity/revocation status, no person identifiers or document download.

Finance is restricted departmental budget tracking, not bank/payment processing. Stock/budget changes rely on transactional ledgers/limits, not client-submitted totals. Approval requires delegated financial authority.

## 5. Module and release sequencing

| Milestone | API work |
|---|---|
| P1 | Identity, roles, secure server policy, master records, regulation/course/offering, scheduling, attendance, IA, basic dashboard/reports, shared audit/files/approval foundations |
| P2 | Exams, workload/substitution, learning, syllabus, leave/OD, parent communication |
| P3 | Mentorship, grievance, projects, placement/internships and verified achievements/events |
| P4 | Meetings, circulars/calendar, lab/inventory, budget, document/certificate and task workflows |
| P5 | Outcome-based education, accreditation, faculty development, course files/academic audit |
| P6 | Advanced custom reports/automation, optional generation and approved integration adapters, completed before full initial release |

All milestones are internal; no first full department release until the approved acceptance criteria pass. Security, backup, tests, access enforcement and traceability begin in P1. External services remain authorized/conditional, with approved alternatives when unavailable. Live production operations are not permitted until authorized.

## 6. Verification status and outstanding work

Completed structural checks: unique operation IDs and method/path combinations, declared path parameters, request/response schema references, all component references, JSON schema syntax (Draft 2020-12), required conditional workflow version header, exact permission IDs, table-name references, full permission mapping, and valid JSON parse. Seven governance/release requirement groups have no standalone user API route: AC, DEV, GIT, RES, SAFE, TECH, TEST; they are enforced by cross-cutting design, operations or test/release processes. Every actual business action still needs test evidence. No API calls, physical migrations, provider integrations or RLS tests have been executed.

Next, refine the UI page/action inventory and map screens to operation IDs; specify physical schema, exact rule/config enums and response detail/version projections; build module-level positive and denied access tests, error fixtures, concurrency, idempotency, callback and job failure scenarios. Validate official VTU/SIET policies and provider capabilities before production-grade contracts or deployment.
