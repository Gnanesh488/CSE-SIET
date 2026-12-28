# Technical design readiness review and outstanding decisions

**Project:** SIET Department Management System (CSE-SIET) | **Baseline:** 1.6 | **Date:** 28 December 2026

This ends the planned technical design refinement, not implementation or production readiness. All approved requirements remain authoritative. User approval to continue design does not authorize implementation, deployment, real record processing, credential creation, API activation or hosting. Separate explicit development instruction is required.

## Design status

| Area | Produced | Status / gate |
|---|---|---|
| Requirements | 1,244 trace entries, 69 groups; 8 roles, roadmap/acceptance | User-approved; institutional details/signoffs pending |
| Architecture | Logical modular monolith, security/data boundaries | Proposed; infrastructure/provider versions pending |
| Physical DB | 227 baseline tables, 2,202 baseline columns, 215 supplements, 889 FK profiles, 161 enum domains covering 245 columns, 40 JSON-field contracts, infrastructure proposals | Candidate types/keys/constraints/versions; actual SQL/RLS, extensions, typed per-field config, normalization/migration/index tests pending |
| API | 312 base + 135 proposed additional operations (447 candidate total), 147 supplemental components, 70 versioned write/read contracts, 12 typed rule categories | Structurally checked, standalone supplement not merged; exact per-actor/detail/write/official rules/compatibility and runtime validation pending |
| UI/UX | 77 route families, 91 dashboard requirements, 18 dependency dispositions, responsive/accessibility intent | Design approach; partly refined gaps, policy/implementation gates; no rendered frontend |
| QA | 128 scenarios, 1,244 planned checks, 1,072 role-permission pairs, 312 base + 135 supplemental API test rows, 21 sample math cases, 16 release gates | Plans, not runtime results, official math certification, scan, load, restore, UAT or signoff |
| Development | Proposed layout, environment isolation/secret boundary, CI and P1–P6 slices | Planning only, no app scaffold |
| Repository | Public Gnanesh488/CSE-SIET approved, no Drive source backup, ZIP per stage | Documentation updates; actual app commits pending |

## 18 UI dependencies

See [disposition register](ui-dependency-disposition.csv). Every UX-G01 to UX-G18 has a design disposition or remaining resolution. This is **not** a claim all 18 are fully closed. Candidate read/detail/version contracts are present; feature-specific write/field projections, official sources, actual tests, providers/privacy and institution decisions remain. Do not mark a production flow available solely due to candidate route.

## Institution-controlled dependencies (open)

| Dependency | Proposed confirmer (not assumed assignment) | Blocking use |
|---|---|---|
| Official VTU batch/scheme, attendance/OD, IA maximum/minimum/rounding, grading/repeat/backlog/promotion, assessment/CO and expected examples | Academic authority/HOD/exam/OBE coordinator | Final eligibility, marks, grades, promotion/attainment; test-only examples until verified |
| Working hours, periods/Saturday/holiday, room/faculty limits and cross-dept/first-year rules | Department/institution authority | Actual published timetable and first-year access/handover |
| Approval hierarchy/limits, HOD own leave, emergency recovery, contact verification and corrections | Institution/security owner | Effective grants, approvals, official corrections |
| Privacy/processing/retention, confidential counselling and anonymous grievance/survey, verified parent contacts/consent, incident response | Institution data/privacy owner | Real data, confidential scope, communication, retention |
| SIET branding, English/Kannada, official letter/certificate/report/course-file/accreditation templates, signatures | Department/institution owners | Official output and production UX |
| Infrastructure ownership/region/cost/capacity, compatible SDK/provider, external channel/API access or alternatives | Institution platform/integration owner | Hosting, integration, notifications, backups and availability |
| Authorized existing records/history and migration, actual counts | Institution data owner | Actual import/reconciliation; never public repo/ZIP |
| UAT, accessibility validation, training/handover and final authorization | Institution owner/users | Production readiness and go-live |

## Gate before starting development

The proposed design supports starting **synthetic-only technical foundation implementation after separate explicit authorization**, not activating official academic workflows or declaring every physical/API detail final. Start P1 scaffold, CI, schema migration/validation, guarded identity and scoped fixtures in isolated environment. Before each module's write path, review exact physical constraints, typed request/response, actor permissions and tests; update trace. Do not invent credentials, production projects, data or schedule. Resolve institution-dependent configs before official calculation/approval/export and actual processing.

Before first production deployment, all modules and the 16 approved acceptance criteria must pass: official rules, role boundaries, no critical/high security findings, working controls/reports, offline reliability, recovery, performance, verified migration, integrations/alternatives, UAT, docs/handover and institutional deployment/data authorization. Technical-design approval waives no gate.
