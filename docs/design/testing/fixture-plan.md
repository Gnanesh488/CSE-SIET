# Synthetic fixture and environment plan

Proposed only; no production records or credentials. Use obvious fictional identifiers such as TEST-CSE-S01, TEST-CSE-F01 and uniformly invalid non-deliverable test contact domains (e.g. example.invalid email). Never dispatch real email/SMS/WhatsApp/push or access actual university/placement systems for tests. Approved local/sandbox sink collects dummy messages. Use ephemeral test-only generated provider credentials retrieved via secret manager; no credentials stored here.

## Base graph (minimal deterministic fixtures)

| Fixture | Proposed entities and relationships |
|---|---|
| Institution and departments | TEST-INST; TEST-CSE, TEST-OTHER, TEST-FIRSTYEAR; current term and archived term, separate department memberships; initial CSE deployment selection |
| Academic structure | Two synthetic schemes, rule A/B and historical versions, semesters 1–8, equivalent subject code across schemes, theory/lab/integrated, core/elective, backlog offerings, two sections/lab batches, rooms/capacities/equipment; explicit cross-department assignment only |
| Roles | TEST-SA operational admin, TEST-HOD-CSE and TEST-HOD-OTHER; TEST-F1 assigned course/section, TEST-F2 other course; TEST-S1 and TEST-S2 peer students; TEST-S3 other department; TEST-M1 mentor S1 and TEST-M2 mentor S2; TEST-C1 timetable coordinator only, TEST-C2 exam/criterion scoped grant; TEST-O1 office record authority, TEST-O2 additionally finance grant; TEST-L1 lab A, TEST-L2 lab B. Create one multi-role identity with independent faculty + mentor grants; isolate role-only tests with no extra grants. Test account deactivated, restricted onboarding, privileged MFA, expired/revoked temporary substitute and case grant. |
| People | Synthetic roster field values, regular/lateral/transfer, detained/discontinued/graduated/alumni, private contact optional blood group, test profiles/employment statuses; historical academic IDs preserved; guardian verification and consent versions (verified, unverified, revoked). All contact endpoints dummy. |
| Sessions and assessment | Conducted, cancelled, rescheduled, remedial, consecutive theory/lab sessions and approved/unapproved substitute; draft/submitted/locked attendance; no conducted session case; marks scored 0, max, decimal, absent, pending, exempted, invalid; draft, submitted provisional, locked, published and corrected revisions. |
| Learning and support | Individual/team assignment, unrelated member, deadline and file/text/physical evidence, quiz with synthetic key, resource draft/published/archived, lesson plan/diary, confidential counselling sample note tagged test-only, shared plan, identified/anonymous grievance, survey low/high counts and protected token. |
| Student development | Project team/guide/panel, milestones, approved/unapproved reviews; eligible/ineligible placement, synthetic resumes/offers, internship workflow; achievements verified/unverified, clubs/events and certificates. |
| Administration and quality | Leave/OD and approvals, protected medical dummy file, meeting/circular audiences, inventory transaction/stock/maintenance, restricted budget and vendor docs, repository file states, certificate validity/revocation, task recurrence, outcome mapping/attainment evidence, accreditation criteria and archived report versions. |
| Files | Small internally generated text/PDF/spreadsheet/image fixtures, safe malformed/type mismatch/oversize test data, synthetic innocuous scanner test marker only in authorized isolated test environment, checksum manifest, access/download expiry and quarantined status. No real exams or signatures. |
| Operational | Fake mail/SMS/WhatsApp/push sinks, optional provider sandbox; job success/retry/terminal failure/revocation, report manifests with missing source, backup metadata and encrypted synthetic backup snapshot. |

## Test clocks, statuses and concurrency

Use injected deterministic clock (e.g. explicit instant T0, Asia/Kolkata display; store UTC consistently). Capture achieved submission time from server, not a manipulated client timestamp. For each configured boundary test before, exactly at, just after according to institution-approved semantics; 24-hour attendance edit and 48-hour marks edit, lock earlier, deadlines, leave ranges, expiry, scheduled publication and notification windows. Test two browser contexts and parallel API commands against same roster/record/ledger. Include legitimate requests using exact current versions, simultaneous conflicting update, stale version, identical and mismatched idempotency keys, unconfirmed timeout and safe replay. Assert database version/transaction/outbox audit, not just visible response.

Attendance local draft IDs must be unique per operation, persistent within authorized account context and expire per policy. Test queue item accepted, duplicate, stale, locked, unauthorized, expired, partial network loss, logout/role switch and device loss policy. Local teaching diary/correction draft is not server confirmed. Sensitive cache inspected only with synthetic placeholders.

## Oracle and fixture generation

At implementation, seed minimal graph per test or isolated transaction, deterministic ID generator, fixed clock, rule version and reproducible source snapshots. Fixtures independent of production and no raw anonymized exports unless approved; prefer fully synthetic. Generate random-but-seeded edge combinations where relevant, record seed/failing case, shrink input. Independent test oracle for numeric cases uses exact decimal/rational arithmetic and approved source worksheet. Do not use production calculation function to generate its own expected value. Use test-only rules and explicit examples for engineering tests, plus verified institutional rules/expected outputs for acceptance. Report golden files compare normalized text/cells/totals/metadata and selected rendered pages; XML/PDF variable timestamps deterministic or normalized.

## Environments

1. Local/unit: no provider network; isolated schema or ephemeral test database. No secrets in source.
2. CI/integration: resettable synthetic database, RLS under actual identities, local provider sink, deterministic migrations; never use production DB or fallback credentials.
3. Staging/UAT: institution-approved separate environment, synthetic 1,000-student/100-staff initial and future 10,000-student datasets; role representatives, realistic workload and controlled load tests.
4. Recovery sandbox: isolated restore target and dummy attachment buckets; no production overwrite, verify backup integrity and reconciliation before signoff.
5. Production: only after authorization/ready review; no unrestricted testing or real record handling until approved privacy, migration and operational policies. Smoke checks minimal and authorized; no test messaging to real contacts.

Artifacts captured as run ID/build/schema/rule version, environment, fixture seed, expected/observed values, sanitized request ID, source/hash, result, defect and reviewer. Public GitHub contains only synthetic fixtures and non-confidential docs; protected test data/results remain in institution-owned restricted locations.
