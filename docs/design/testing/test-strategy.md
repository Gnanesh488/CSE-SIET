# Testing and Quality Assurance design

**Documentation baseline:** 1.5 | **Status:** proposed verification design; no application tests executed | **Product:** SIET Department Management System

This plan derives from the [SRS](../../SRS.md), [requirements register](../../requirements-register.csv), [role permissions](../role-permissions.md), [logical database](../database/database-design.md), [API contract](../api/api-specification.md) and [UI architecture](../ui/ui-architecture.md). The first complete CSE deployment is allowed only after all approved modules, safeguards and acceptance gates are met. P1–P6 are internal build-and-test checkpoints, not partial production releases.

## 1. Verification artifacts

| Artifact | Planned coverage |
|---|---|
| [Scenario catalog](scenario-catalog.csv) | 128 detailed scenario families covering all 69 requirement groups: setup, actions/variants, expected outcome, evidence and design links |
| [Requirements test trace](requirements-test-trace.csv) | All 1,244 approved requirement register entries linked to a unique planned requirement check and primary scenario |
| [API contract tests](api-contract-tests.csv) | All 312 proposed API operations, exact declared request/projection/status/headers, valid condition and applicable negative variants |
| [Role-permission tests](role-permission-tests.csv) | All 1,072 role-permission cells (134 permissions × 8 roles); 552 conditional candidate cases and 520 role-only deny cases |
| [Synthetic calculation cases](synthetic-calculation-cases.json) | Explicit independently computed **test-only** examples and boundary behaviors, not official VTU or SIET rules |
| [Fixture and test data plan](fixture-plan.md) | Synthetic data graph, role/department scope, clocks, rule versions, provider stubs and isolation |
| [Release gates](release-gates.csv) | The 16 approved acceptance criteria, evidence and proposed reviewers; all gates pending |
| [Acceptance and operations plan](acceptance-and-operations.md) | UAT, performance, restore/migration, release evidence, defect handling and signoff |

Counts overlap intentionally: requirement checks, scenario families, endpoint contract rows and role-permission rows are not additive unique executable tests. A scenario family can contain multiple independent assertion targets; each requirement has its own check ID and must receive its own evidence verdict. API and role rows are test designs, not automatically implemented suites. Page and operation links are **candidate group/actor links**; the API and UI baselines remain subject to refinement (see [implementation dependencies](../ui/implementation-gaps.md)). Do not mark features or tests passed based on static mapping.

### Requirement-level execution contract

For each REQTEST-... row:

1. Read the exact assertion target (verbatim source requirement), the primary scenario's setup/actions/expected result/evidence and applicable [page/action map](../ui/screen-action-map.csv). Isolate the fixture for that target instead of giving a group blanket pass.
2. Materialize the specific field, workflow, report, control, rule or policy variant in a test fixture. For all profile/master fields, test valid round-trip, required/optional, type/format/domain range, projections, updates and applicable invalid or restricted access. For linked records, compare owning module and historical source by stable identifier. For all listed report formats/filters, verify independent source rows, totals, state, authorization and template. For named dashboard widgets, assert their exact source, scope, state, then reauthorized drilldown. For configuration/release requirements, inspect and obtain the named evidence/approval rather than pretending an endpoint test suffices.
3. At implementation, expand the family into concrete executable inputs, explicit expected values, applicable actor-specific negative/boundary checks, independent oracle and reproducible test steps. A test may map to multiple requirements only if the result proves each individual target.
4. Record observed result, environment/build/version, evidence reference, reviewer and verdict. Use Planned, Blocked, Failed, Passed, or institution-approved Alternative; cannot mark Passed while evidence is missing. Verify group integration after the individual checks.
5. Changes to SRS, policy, rule, schema, API or permission matrix invalidate affected tests; update trace links and regression impact in the same reviewed change. Keep finalized historical versions and evidence.

## 2. Test layers and proposed toolchain

| Layer | Purpose | Proposed implementation |
|---|---|---|
| Unit | Domain rules, exact decimals, schema/enums, eligibility, timetable constraints, redaction and time windows | Vitest/TypeScript; pure versioned domain functions, injected clock; no live services |
| Database | Migration, unique/FK/check constraints, tenant and term isolation, RLS, transactions, immutable revisions and race safety | Isolated local/staging PostgreSQL/Supabase with synthetic fixtures; run as real application role, not owner |
| API/contract | OpenAPI request/response, status, headers, error envelopes, object scope, versioning, pagination, idempotency | Vitest HTTP harness and independent OpenAPI schema validation; invoke actual server APIs when implemented |
| UI/end-to-end | Real user workflows, role contexts, loading/error/empty, forms, grids, file/queue state and responsive layout | Playwright Chromium/Firefox/WebKit where supported; run desktop/tablet/phone matrix, real keyboard/manual test |
| Integration | Domain event/outbox and cross-module consistency; provider adapters, exports, files, scheduling and failure/retry | Local test doubles and approved provider sandbox; assert actual persistent state |
| Privacy/security | Authorization, field/tenant isolation, file classification, session gates, audit, safe error, dependency/secret/config review | Authorized synthetic-only staging tests, reviewed CI scanning, manual security assessment; no tests against unrelated live systems |
| Offline/PWA | Scoped minimal cache, expiry, local drafts, reconnect, queue and conflicts | Browser network emulation and actual device test; independent server ledger comparison |
| Load/recovery | Response times, concurrent usage, jobs, backup/restore, RPO/RTO, failure and rollback | Approved load harness in isolated staging, monitored recovery drills; details in acceptance plan |
| UAT | Actual faculty/student/office/lab/mentor/coordinator/HOD/admin workflows, localization and accessible use | Institution representatives and authorized signoff using synthetic records until real-data approval |

Tool names reflect the approved design stack; exact package versions, provider support and CI configuration are pending implementation. Unit tests must not substitute for real database constraints, RLS tests must not run only as privileged bypass role, and browser-only hidden-button tests cannot establish authorization. No tests currently exist as runnable code.

## 3. Contract verification rules

For each API-... row apply its declared method, route, request schema, successful status/projection and required headers. Check path/query/body/header validation, official domain condition, typed error envelope and minimal authorized data projection. Compare actual database/event/job state before/after.

- Valid authorized fixture: active correct identity, onboarding/MFA gates complete, exact effective grant and object/field/purpose/time/state, approved rule where required. Multi-permission operations use the exact applicable independent conditions, not blanket any-of.
- Unauthorized/auth-limited: missing, expired, suspended or restricted session; wrong department/record/role, missing explicit case/field/assignment permission, wrong workflow state. Safe 401/403/404 as configured; no existence leaks, raw exceptions, identifiers, hidden counts or writes. Limited public auth/recovery/tracking/verification endpoints have their own rate-limit/token/generic safe response contract, not private API access.
- Invalid: unknown fields, missing required fields, malformed typed identifiers, range/state/official configuration validation; no unintended write. Error code/message and request ID safe, no sensitive payload or provider credentials. No GET mutations except intended operational access logging.
- Required X-CSRF-Token and Origin protection; invalid/missing token rejected. Idempotency: same actor/key/payload replays authorized result without duplicate side effect, changed digest conflict and invalid grant denial. If-Match: correct server-issued opaque ETag; missing/stale rejected, then reload/review; lock/deadline not bypassed.
- Scoped list: authorize before filtering/counting/pagination, bounded limit and caller/filter-scoped cursor; corrupt/foreign cursor rejected without hidden results. Export and signed file access separately reauthorize underlying data and recipient.
- A 202 is only queued/accepted: assert authorized status, job record where applicable, worker success/failure and output manifest. Recovery responses remain uniform and must not expose identity via job status. Simulate provider/worker timeouts and verify no false completion/replayed effects.

No independent OpenAPI tool was available in v1.3; augment the static validation with standards validator and runtime response testing after contract refinements. For any missing list/detail/status/ETag/config schema, open a linked design issue and block corresponding scenario until resolved. Do not invent endpoints or acceptance results.

## 4. Authorization matrix test profiles

Every AUTHZ row copies the exact role and scope code from the [permission matrix CSV](../role-permissions.csv). Resolve the permission's original conditions and actor-specific API applicability using its permission ID and candidate operations. A CONDITIONAL row is **not** unconditional access. A role-only DENY row isolates that role without any independent qualifying grants, then tests denied commands/reads and safe filtered projections as appropriate. Public limited operations are tested separately; denial from a role alone does not ban public sign-in or public verification.

| Profile | Positive candidate setup | Required boundary variants |
|---|---|---|
| AZ-S | Active own account, record or explicitly self/eligible action | Other account/record; suspended/expired session; own record with illegal action/state |
| AZ-I | Authorized institution operational capability and exact purpose | Other institute if applicable; unrelated departmental records; confidential data; no self-elevation |
| AZ-D | Authorized responsibility in own department | Other department; unauthorized resource, field or sensitive purpose; expired authority |
| AZ-C | Assigned course/section/session; approved substitute exact scope if relevant | Other subject/section/batch; assignment revoked or expired; unapproved substitute; locked session |
| AZ-E | Enrolled/eligible student/participant and permitted action | Not enrolled/eligible, peer/team mismatch or expired deadline; management action from participant |
| AZ-M | Current assigned mentee and separate case/purpose for confidential notes | Other mentor's mentee, reassigned record, no case/purpose access; parent/export/search/offline leak checks |
| AZ-G | Explicit action-specific scoped grant with effective dates, purpose and underlying source permission | No grant, wrong action/scope/field/purpose, expired/revoked; grant cannot imply unrelated authority |
| AZ-A | Authorized published audience | Draft/unpublished/expired item, wrong audience or sensitive attachment; no creator action from read |
| AZ-L | Assigned lab/facility/batch and action-specific grant | Different lab/batch, no marking or inventory grant, expired scope; restricted procurement info |
| AZ-P | Current project/team/meeting participation and correct actor-specific task | Other team/meeting, unassigned evaluator or student attempting approval, revoked membership |
| AZ-DENY | Role-only session with no independent grant; protected operation applicable to tested permission | Direct URL, forged context or resource ID, alternate endpoint/list/export/file/worker/cache; deny/filter and no side effect |

For all profiles test wrong actor, object, state, field, grant time, purpose and department where applicable; verify server, database, files, search/count, reports, background jobs and offline sync enforce identical boundaries. For faculty vs mentor or multi-role user, independently valid grant may authorize the precise action, but turning role view or taking a union of candidate permissions cannot create entitlement. Restrict HOD to own department; restrict Super Admin to operational scope without confidential bypass. Test temporary responsibilities expire and revoked access takes effect on next server request/job/sync. Student independently controls only own permitted access. Confirm both positive and negative state transitions for every applicable cell (including no self approval where required). Use exact source conditions, not broad role labels.

## 5. Academic calculations and independent oracles

No official VTU/SIET attendance threshold, IA weighting/rounding formula, grade point, passing criterion, promotion or OBE attainment method has been supplied/verified. The [synthetic fixtures](synthetic-calculation-cases.json) are invented arithmetic for engineering correctness and edge behavior under explicitly stated assumptions, not rules used in production. Obtain approved versioned regulations and sample worksheets from institution; independently compute expected results rather than testing implementation against itself.

- Test multiple schemes and cohort binding; separate theory/lab/integrated categories and historical/changed rule versions. Each calculation stores rule version, inputs, intermediate values, rounding/precision, missing/absent/exempted state, output and eligibility status with lineage.
- Boundary cases: zero conducted classes, threshold equality and one below/above, future assumption infeasible; actual separate from adjustments. Deadline path 24h attendance and 48h marks, at exact boundary per approved semantics, early lock wins; provisional visible immediately after submitted, published parent dispatch only. Test malformed/negative/excess scores, exact zero vs pending, ties, missing component, scale, weight validity, rounding tie, final lock and reviewed recalculation.
- University results: credits/grades per verified scheme, absent/fail/incomplete/revaluation/supplementary/multiple attempts and approved exclusion rules. Unknown source stays unavailable; not generic zero grade. No grade points or thresholds invented.
- OBE: only actual question/assignment/quiz/lab/available official evidence, configurable mapping/weights/targets/levels, cohort and survey privacy. Missing evidence is not zero, direct/indirect and combined provenance explicit, approval and lock, authorized revisions. Verify actual approved institutional examples with OBE coordinator and HOD.
- Independent source reconciliation: assignment/project graded result feeds IA only once; timetable and attendance drive workload/syllabus without cancellation double count; derived reports count exact source versions and approved exclusions. No duplicate events/retries.
- Test-only fixture expectations must be replaced or supplemented by signed official cases for production acceptance. Unit synthetic math pass alone cannot satisfy official calculation gate.

## 6. Priority, continuous integration and evidence

At every internal milestone: run reviewed requirement cases for its scope, previous regression suite, relevant API/permission/DB and cross-module tests. P1: identity, records, regulations, allocation, attendance, IA, timetable/shared foundations. P2: exams/workload/substitution/learning/syllabus/leave/parent messaging. P3: support/project/placement/activities. P4: administration, facilities/finance/documents/tasks. P5: OBE/accreditation/faculty development. P6: advanced reporting/automation. Security, accessibility, testing, audit, backup and integration foundations begin early and continue. Feature priority is the register milestone; shared-dependent cases test at earliest needed milestone and rerun once fully integrated.

Proposed CI stages after code exists: format/lint/types → deterministic unit/schema → migrations/constraints/RLS/contract → integration/job/storage → E2E/browser and permission suites → security dependency/secret/config scans and regression → staging performance/restore/UAT and production authorization. A failed gate blocks deployment. Test secrets only via approved environment config; separate dev/staging and prod infrastructure, no live personal data in CI, reports, screenshots or repository. Store restricted evidence in institution-controlled access, with public repository only synthetic artifacts and redacted test metadata.

All 128 scenario families, 1,244 requirement checks, 312 API rows and 1,072 role cells must remain Planned or Blocked until evidence exists. This version only validates design traceability; there is no application, runtime API, physical database, official calculation certification, security scan, load result, restore drill, UAT or deployment.
