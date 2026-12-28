# Logical database design and entity relationships

**Version:** 0.1 • **SRS baseline:** 1.0 plus approved public repository revision • **Status:** Proposed design; not SQL migrations, not deployed, no real data.

The data model derives from the SRS and 134-operation permission matrix. The catalog contains **227 candidate logical tables, 2,202 column definitions and 889 foreign-key edges** (including institution/department scope edges). These are design inventory counts, not a commitment to deploy every table exactly as written. Physical normalization, bridge table refinement, enum definitions, constraints, indexing, RLS and migration order must be finalized and tested in the database implementation stage. Some read models may be secure views rather than persisted tables. All production calculations require verified institutional regulations and rules.

## Companion files

- [Table catalog](table-catalog.csv): domain, table, scope, security classification, candidate business uniqueness and rationale.
- [Column dictionary](column-dictionary.csv): logical PostgreSQL types, required/optional fields, primary key, scope fields and foreign-key targets.
- [Relationship register](relationship-register.csv): directed FK references and required/optional cardinality.
- [Requirements coverage](requirements-coverage.csv): links every approved requirement group to its logical domain or cross-cutting design. Mapping is design traceability, not test evidence.

## 1. Invariants and scope

Every table has a stable UUID primary key and creation time. `ROOT` tables are institution-independent configuration or institution roots. `I` tables carry an institution ID. `D` tables carry institution and department IDs; department references must belong to that institution. Department columns represent **data ownership and authorization context**, not permission by themselves. Department-scoped business keys are unique within the department unless an approved global identity/verification key requires institution/global uniqueness. Institution-scoped keys are unique within the institution. All reference types and key columns in the logical register have been structurally checked.

The dictionary's `enum` is a logical enumerated domain, not a PostgreSQL type name ready to migrate. Define concrete enums/check constraints or lookup tables and valid state transitions in schema design. `jsonb` fields are limited to validated, versioned configuration/manifests/rubrics/typed values; no arbitrary executable rules or client-controlled authorization. Structured high-value joins belong in normalized relations, not unvalidated JSON blobs. Use check constraints for nonnegative numeric values, time ordering, capacity/marks bounds, required fields conditional on status and allowed scope types; enforce aggregate and cross-row invariants in transactions or suitable constraints/triggers. Optional FKs must have deliberate deletion semantics. Use restrictive deletion by default, never cascade-delete finalized academic history.

Candidate business keys with nullable columns need explicit null-safe uniqueness or partial unique indexes during physical design (e.g. teaching assignments, unscheduled sessions); they are not ready SQL syntax. Record-specific revision counters, effective time ranges and optimistic versions must be transactionally managed. A department may have a shared institutional room, open elective or transferred student; cross-department academic or room relationship requires authorized handover/designated association. Do not enforce a simplistic same-department FK that breaks legitimate cross-department enrollments; do enforce same-institution by database constraints and purpose-specific authorized cross-department linkage. Users of host courses see minimum roster/course records, not the student's home-department sensitive profile.

Design-level polymorphic scope/source keys (grants, approval targets, report manifests, survey audiences, audit/event references) must be resolved to **typed FK bridges** or server-managed resource registries in physical schema. Validate exact resource kind, institution, authorized department and state. Do not implement unrestricted polymorphic access or accept raw scope strings from client as authority. Cyclic links (people/account/files, approval and domain records) require staged creation, deferred/nullable references where appropriate, then transactional registration. Required data invariants must hold at commit time; no disabling FK checks on production imports.

## 2. ER diagrams — core academic foundation

Diagrams show selected entities and primary relationships; the relationship register supplies full edge inventory. Child FK is required unless the dictionary marks it optional. Many-to-many associations are explicit bridge tables.

```mermaid
erDiagram
    institutions ||--o{ departments : owns
    institutions ||--o{ people : identifies
    people ||--o| accounts : has
    people ||--o{ identity_identifiers : assigned
    people ||--o{ department_memberships : belongs_to
    departments ||--o{ department_memberships : admits
    people ||--o| students : student_profile
    people ||--o| faculty : faculty_profile
    accounts ||--o{ role_grants : receives
    roles ||--o{ role_grants : defines
    roles ||--o{ role_permissions : includes
    permissions ||--o{ role_permissions : authorizes
    role_grants ||--o{ grant_scope_bindings : limits
    students ||--o{ student_program_enrollments : enrolled
    departments ||--o{ admission_batches : owns
    regulations ||--o{ regulation_versions : versions
    regulation_versions ||--o{ admission_batches : assigns
    admission_batches ||--o{ student_program_enrollments : admits
    academic_years ||--o{ academic_terms : contains
    student_program_enrollments ||--o{ semester_enrollments : advances
    academic_terms ||--o{ semester_enrollments : schedules
    sections ||--o{ section_memberships : includes
    semester_enrollments ||--o{ section_memberships : allocated
    sections ||--o{ lab_batches : divides
    lab_batches ||--o{ lab_batch_memberships : includes
    semester_enrollments ||--o{ lab_batch_memberships : participates
    regulation_versions ||--o{ courses : defines
    courses ||--o{ course_offerings : offered
    academic_terms ||--o{ course_offerings : hosts
    course_offerings ||--o{ offering_sections : serves
    sections ||--o{ offering_sections : selects
    course_offerings ||--o{ course_enrollments : registers
    semester_enrollments ||--o{ course_enrollments : studies
    course_offerings ||--o{ teaching_assignments : taught_by
    faculty ||--o{ teaching_assignments : receives
```

Stable identity is separate from admission and semester history. Promotion adds semester membership records; course offerings are delivery instances per term, independent of subject master records. Teaching/lab assignments are time-bound and may coexist for shared teaching. Backlogs and repeat attempts link to new enrollment/attempt records without changing earlier grade history. Department handover references both parties and approval evidence; identity and historical enrollment remain intact.

## 3. ER diagrams — scheduling, attendance and marks

```mermaid
erDiagram
    academic_terms ||--o{ timetable_versions : schedules
    timetable_versions ||--o{ timetable_slots : contains
    teaching_assignments ||--o{ timetable_slots : planned_for
    timetable_slots |o--o{ class_sessions : materializes
    course_offerings ||--o{ class_sessions : delivered
    class_sessions ||--o{ session_instructors : assigned
    class_sessions ||--o{ substitution_requests : requests
    class_sessions ||--o| attendance_sessions : recorded
    attendance_sessions ||--o{ attendance_records : contains
    course_enrollments ||--o{ attendance_records : receives
    attendance_records ||--o{ attendance_revisions : history
    attendance_records ||--o{ attendance_adjustments : separately_adjusted
    attendance_records ||--o{ attendance_correction_requests : challenged
    course_enrollments ||--o{ attendance_summaries : calculated
    calculation_runs ||--o{ attendance_summaries : evidence
    course_offerings ||--o{ assessment_definitions : configures
    academic_rule_sets ||--o{ assessment_definitions : validates
    assessment_definitions ||--o{ mark_submissions : versions
    mark_submissions ||--o{ assessment_scores : contains
    course_enrollments ||--o{ assessment_scores : earns
    assessment_scores ||--o{ mark_revisions : history
    assessment_scores ||--o{ question_scores : detail
    assessment_definitions ||--o{ assessment_questions : contains
    assessment_questions ||--o{ question_scores : measured
    mark_submissions ||--o{ assessment_publications : publishes
    course_enrollments ||--o{ internal_mark_results : derived
    calculation_runs ||--o{ internal_mark_results : computes
    course_enrollments ||--o{ university_course_results : attempts
    semester_enrollments ||--o{ semester_results : derived
```

### Attendance integrity

- A class session is an actual instructional event, tied to planned timetable version where scheduled. An extra class has no slot but a unique server-generated session ID. Reschedule/supersede links preserve original event; cancellation is non-conducted.
- Use stable session ID + enrolled student/course identity as attendance identity. Enforce exact offering, section/batch membership and effective enrollment on session date (including approved backlog registration). The roster is not copied independently into a permanent second student table.
- Record submitted/locked session status separately from per-student actual presence. Unrecorded is neither absent nor present. Validate roster completeness and explicit absent/present when required. Cancelled sessions cannot create absences.
- 24-hour correction window after submission, overridden by earlier lock and authorization. Beyond it, approval request references an append-only revision. Adjusted status is a separate approved record under explicit regulation basis; leave/OD alone does not alter actual or adjusted attendance.
- Objective derived snapshot: conducted, attended, absent, optional adjusted attended, effective rule version, source and computed timestamp. Zero conducted has unavailable percentage. Store shortage/prediction as computed result with assumption, not a final eligibility authority.
- Offline sync uses unique operation ID per account, expected base version and current authorization; repeat acknowledgement, detect conflicting edits, reject expired grant/lock or route to approved correction. Do not simply merge or last-write-win.

### Marks integrity

- Assessment definitions version maximum marks, scheme/formula mapping and required inputs. Use fixed precision numeric (scale selected after approved formulas). No magic sentinel values, numeric zero is separate from absent/pending/exempted.
- Assessment score references an enrollment of the same offering. Question scores reference questions of that version and satisfy maxima and aggregate rules. Store genuine question evidence only; never infer question-level marks from total.
- Submission states and publication separate. Provisional own student display immediately on valid submission. Faculty edits for 48 hours unless locked earlier. HOD or authorized exam coordinator verifies/locks; post-lock correction appends approved revision and invalidates/recalculates downstream derived runs. Parent notification event only on authorized publication, with consent.
- University attempts and revaluation append immutable result versions. SGPA/CGPA and backlog derive using validated version of grade/credit/repeat rules, not a generic formula. Missing official evidence marked incomplete.

## 4. ER diagrams — learning, support and student development

```mermaid
erDiagram
    courses ||--o{ syllabus_modules : includes
    syllabus_modules ||--o{ syllabus_topics : contains
    teaching_assignments ||--o{ lesson_plan_versions : plans
    lesson_plan_versions ||--o{ lesson_plan_items : contains
    class_sessions ||--o{ teaching_diary_entries : recorded
    teaching_diary_entries ||--o{ diary_topic_coverage : covers
    syllabus_topics ||--o{ diary_topic_coverage : measured
    course_offerings ||--o{ assignments : publishes
    assignments ||--o{ assignment_submissions : receives
    assignment_submissions ||--o{ assignment_evaluations : evaluated
    assignments ||--o{ assignment_groups : teams
    assignment_groups ||--o{ assignment_group_members : includes
    course_enrollments ||--o{ assignment_group_members : joins
    course_offerings ||--o{ learning_resources : shares
    learning_resources ||--o{ resource_versions : versions
    students ||--o{ mentor_assignments : mentee
    faculty ||--o{ mentor_assignments : mentor
    mentor_assignments ||--o{ mentor_meetings : schedules
    mentor_assignments ||--o{ counselling_cases : restricted
    counselling_cases ||--o{ counselling_notes : contains
    mentor_assignments ||--o{ improvement_plans : follows
    grievances ||--o{ grievance_assignments : routes
    grievances ||--o{ grievance_updates : tracks
    projects ||--o{ project_members : contains
    students ||--o{ project_members : joins
    projects ||--o{ project_guides : assigned
    projects ||--o{ project_reviews : evaluated
    project_reviews ||--o{ project_review_scores : scores
    opportunities ||--o{ opportunity_registrations : receives
    students ||--o{ opportunity_registrations : applies
    opportunity_registrations ||--o{ recruitment_results : progresses
    students ||--o{ internships : undertakes
    students ||--o{ student_achievements : submits
    clubs |o--o{ events : organizes
    events ||--o{ event_registrations : receives
    event_registrations ||--o| event_attendance : records
```

Learning and assessment are connected via explicit component mappings, rather than manual re-entry. Conditional uniqueness prevents multiple active group memberships and ambiguous submission identities. Online deadlines enforced using trusted server time; physical late evidence recorded separately from authorized acceptance. Group submissions have individual evaluation rows. Similarity scores support human review, not an automated disciplinary decision. Student personal contact and counselling are separate. Anonymous grievances and surveys require privacy-preserving eligibility and token design; no identity linkage in ordinary logs. Projects/team members, guides and review panel are independent scoped relationships. Placement criteria and activity points are versioned and verified. Sensitive offer/medical/counselling data are not included in ordinary reports.

## 5. ER diagrams — administration, documents and operations

```mermaid
erDiagram
    leave_categories ||--o{ leave_requests : classifies
    people ||--o{ leave_requests : applies
    leave_requests ||--o{ leave_attachments : contains
    meetings ||--o{ meeting_participants : invites
    meetings ||--o{ meeting_minutes : versions
    meetings |o--o{ department_tasks : actions
    department_tasks ||--o{ task_assignees : assigns
    department_tasks ||--o{ task_updates : tracks
    circulars ||--o{ circular_audiences : targets
    circulars ||--o{ circular_acknowledgements : acknowledges
    rooms ||--o| lab_facilities : houses
    lab_facilities |o--o{ inventory_assets : holds
    inventory_assets ||--o{ asset_movements : history
    inventory_assets ||--o{ maintenance_requests : maintains
    consumable_items ||--o{ stock_movements : ledger
    financial_years ||--o{ budget_allocations : allocates
    budget_allocations ||--o{ purchase_requests : requests
    purchase_requests ||--o{ purchase_documents : evidence
    budget_allocations ||--o{ department_expenses : incurs
    document_categories ||--o{ documents : categorizes
    documents ||--o{ document_versions : versions
    document_templates ||--o{ certificate_requests : uses
    certificate_requests |o--o{ issued_certificates : generates
    issued_certificates ||--o{ certificate_revocations : history
    approval_workflow_versions ||--o{ approval_requests : instance
    approval_requests ||--o{ approval_steps : routes
    approval_steps ||--o{ approval_decisions : append
    files ||--o{ file_grants : limited_access
    domain_outbox |o--o{ background_jobs : dispatches
    background_jobs ||--o{ job_attempts : retries
    notifications ||--o{ notification_deliveries : records
    report_templates ||--o{ report_requests : generates
    report_requests ||--o{ report_manifests : evidence
    backup_manifests ||--o{ restore_tests : tests
```

Stock and budget utilization are derived from validated movement/approved expense ledgers. Use transactions and lock affected balance rows during issue/return/concurrent purchases; never allow stale UI totals to authorize overspend or negative stock. Department system does not execute financial transactions. Certificate numbering is atomic; public verification reveals only minimal authorized validity/revocation status and never raw signature, PDF or profile data. Files private by default, scan status must be clean before access; grant AND parent resource entitlement required. Signed download URL expiry does not replace authorization at issuance. Restricted medical evidence is never included in scheduling metadata.

## 6. ER diagrams — OBE and accreditation

```mermaid
erDiagram
    admission_batches ||--o{ program_outcome_versions : defines
    courses ||--o{ course_outcome_versions : defines
    course_outcome_versions ||--o{ co_program_mappings : maps
    program_outcome_versions ||--o{ co_program_mappings : maps
    course_outcome_versions ||--o{ assessment_outcome_mappings : measures
    assessment_questions |o--o{ assessment_outcome_mappings : maps
    surveys ||--o{ survey_questions : contains
    surveys ||--o{ survey_responses : receives
    survey_responses ||--o{ survey_answers : contains
    survey_questions ||--o{ survey_outcome_mappings : maps
    program_outcome_versions ||--o{ survey_outcome_mappings : measures
    attainment_config_versions ||--o{ attainment_runs : applies
    calculation_runs ||--o| attainment_runs : source
    attainment_runs ||--o{ student_co_results : computes
    attainment_runs ||--o{ outcome_attainment_results : aggregates
    outcome_attainment_results ||--o{ improvement_actions : drives
    accreditation_frameworks ||--o{ accreditation_criteria : versions
    accreditation_criteria ||--o{ criterion_assignments : assigns
    accreditation_criteria ||--o{ accreditation_evidence : evidence
    accreditation_criteria ||--o{ criterion_metric_results : computes
    faculty ||--o{ faculty_achievements : records
    course_offerings ||--o{ course_files : compiles
    course_files ||--o{ course_file_checklist : checklist
    academic_audits ||--o{ audit_findings : records
```

Keep approved outcome definitions, mappings, survey privacy, attainment configuration and evidence versioned. Course outcome and program outcome are different entity types; mapping source must be real authorized assessment question/component, quiz question or lab experiment. Survey responses can be anonymous and cannot be traced from ordinary output. Direct/indirect weights and target levels require institution-approved methodology. Missing official university evidence must not be fabricated or given zero without approved rule. Accreditation criterion calculations read authorized existing records with manifests; no copied independent admission/placement/attendance counts. Historical reporting reads versioned outcomes and evidence from appropriate academic year and scheme.

## 7. Authorization and data classification

| Classification | Examples | Required control |
|---|---|---|
| internal | Published course catalog, scheme metadata, approved timetable | Department/audience authorization, not implicitly public |
| restricted | Identity profiles, roster, assessment marks, reports, resumes | Object, column and scope restrictions; scoped exports; audit sensitive reads/modifications |
| confidential | Counselling, grievance case, medical files, financial records, signature/secret references | Explicit case/purpose or financial grant; enhanced audit; no routine administrative access, offline or generic search |
| narrow public projection | Certificate validity endpoint only, approved public website content if later requested | Separate minimal fields/rate limiting; no general table access or student identifiers |

Design roles through the permission matrix. RLS should cover SELECT, INSERT, UPDATE and DELETE separately, including WITH CHECK for target rows. Derive current person/account and grants from trusted provider identity plus live authorization; deny stale/revoked/inactive roles. Distinguish operator/admin service functions from academic reads. Apply field-level protections through narrow DB views/service projections and storage policies; never expose answer keys, guardian contacts, confidential notes, audit payloads or secret references through ordinary table reads. Treat analytics aggregate leakage and row counts as authorization problems. Every exposed view/RPC/function and file route needs explicit policy review; privileged functions need strict parameter validation, safe search path and restricted execution. Privileged DB credentials do not belong in browsers, public repo or ZIP. Use synthetic test accounts across two departments, role grants with expiry and denied record IDs to verify policies.

## 8. Physical schema roadmap and performance

P1 migration foundation: institutions, roles/account mapping and grants; people, course schemes/enrollments and assignments; rooms/timetable/session; attendance/marks; shared files, approvals, calculation/audit and idempotency. Add P2 exams/learning/leave/substitution and parent notification; P3 support/student development; P4 administration/inventory/budget/docs; P5 OBE/accreditation; P6 advanced reporting/integration. Common authorization, audit, transaction and backup patterns begin P1. No first public release until all approved acceptance gates pass.

- Index all high-use FKs and scoped list predicates (institution, department, term/courses/section, states, effective dates); design unique indexes for USN/employee identifiers, session/record, enrollment/attempt, assessment submission versions, certificate IDs, job and offline idempotency. Use partial indexes on active grants, current enrollment and pending jobs; test query plans with synthetic realistic data. Search and report queries must filter authorized scope before aggregation.
- Candidate exclusion or locking strategies for overlapping effective memberships, room/time bookings, faculty/session schedules. Validate concurrent publication and assignment with transactions. Index and enforce canonical normalized IDs. Ensure all constraints survive bulk import/rollback.
- Decimal exactness for marks, credit, budget and weights; choose precision based on official ranges. Dates/timezones handled consistently; no hardcoded college timings. Enforce infrastructure-level encryption and access configuration after service verification; sensitive data may require further field encryption with managed keys.
- Use immutable finalized records/revision tables, secure audit and safe metadata; restrict physical purge under approved retention policy. Domain-specific immutable historical snapshots support reporting. Audit log contains IDs, action, time, integrity metadata, not copies of confidential bodies. Sensitive before/after payloads confined to appropriate protected revision records; design generalized revision/event links during physical stage.
- Use versioned SQL migrations, transactional creation where feasible, safe rollback/forward-fix, reproducible synthetic seed and integration tests. Build schema in dependency order, then staged FK constraints for cycles. Test migration from clean DB and prior version. Separate development, staging and production.
- Database + object backups daily, 90-day retention, encrypted off-site copy, restore tests, record/file matching and reauthorization after restore. Verify provider and institutional budget; no claimed SLA or live configuration.
- Validate targets using realistic attendance-heavy concurrent sessions, marks uploads, paginated listings, semester-end reports and background jobs. Derived summaries/cache only if needed; verify recalculation lineage and cache isolation.

## 9. Validation and production dependencies

Current validation is **structural only**: unique table names, column names, candidate key columns, FK targets/types, and complete requirement-group mapping. No database has been created; no SQL migrations or RLS tests have run. Before implementation: finalize physical tables vs views, explicit enum/check definitions, typed scopes/bridge relations, composite FK constraints, immutable revision semantics, exact audit payloads, column access, RLS policy and test fixtures. Institutional inputs remain necessary: official VTU rules, actual periods, delegated authority, assessment methods, approved attendance treatment, document templates, retention/consent, accreditation criteria and performance infrastructure. Do not import real records until approval. 
