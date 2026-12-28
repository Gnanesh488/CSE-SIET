# Development environment, project structure and implementation plan

Baseline 1.6 — **plan only**. No application source, package install, DB provisioning or deployment performed. Use approved Next.js/React/TypeScript/Tailwind modular monolith, Supabase PostgreSQL/Auth/Storage, PWA and IndexedDB, Recharts, server PDF and ExcelJS export, Vitest/Playwright, background jobs and proposed Vercel hosting. Confirm compatible package/framework/Node/Postgres versions, provider capabilities, region and cost during implementation; lock dependencies and document official references at that time. No invented version numbers or hosting SLA. Synthetic development data only, no Drive source backup.

## 1. Proposed repository layout

```text
CSE-SIET/
  README.md
  CHANGELOG.md
  docs/
    SRS.md
    requirements-register.csv
    design/{database,api,ui,testing,technical}/
    operations/                 # future deployment/recovery/admin runbooks
    user-guides/                # future role-specific documentation
  src/
    app/
      (public)/                 # login, public verification/tracker
      (onboarding)/             # restricted temporary password & MFA
      (authenticated)/
        app/[departmentId]/     # role-visible route families
        app/admin/              # institution operational UI
      api/v1/                   # narrow route handlers and auth boundaries
    components/
      shell/                    # role nav, context, accessible layout
      ui/                       # reusable controls, forms, table, status
      academic/                 # academic UI controls
    features/                   # scoped client views, hooks, form validation
      {records,schedule,attendance,assessment,learning,...}/
    server/
      auth/                     # provider, live scope, session/MFA gates
      authorization/            # per-action policy, field projection
      db/                       # server-only transaction, typed repositories
      modules/                  # domain services, invariant/rule logic
        {identity,records,regulations,courses,schedule,attendance,assessment,exams,
          learning,support,projects,placements,activities,administration,
          facilities,finance,documents,quality,reports,automation,operations}/
      jobs/                     # outbox, claim/lease, idempotent workers
      integrations/             # typed adapters and approved alternatives
      files/                    # staging, scan, classified signed access
    shared/                     # safe schemas, types, locales, tokens/utilities
    pwa/                        # account-partitioned minimal offline drafts
    locales/{en,kn}/
  supabase/
    migrations/                 # reviewed SQL after implementation authorization
    seed/                       # synthetic fixtures, no production masters
  tests/
    unit/
    db/
    api/
    integration/
    e2e/
    security/
    offline/
    performance/
    fixtures/                   # synthetic datasets and test-only rules
  scripts/                      # local setup, validation, migration and CI
  public/                       # approved public/static assets only
  .github/workflows/            # tested CI, no secrets in config
  .env.example                  # names and documentation only
  .gitignore
  package.json
  [package-manager lockfile]
```

This tree is a proposal, not created code. Route groups internal; preserve explicit paths/guards, no ambiguous templates. Server-only imports at boundaries, client-safe projections; never bundle DB/provider credentials, answer keys or confidential fields. Public GitHub repo approved, descriptive tested commits/changelog, no real institution records, credential values, protected screenshots, backups, private keys or confidential documents. Complete clean ZIP after updates. Direct main branch changes must inspect current head and never force overwrite. During team development choose branch/review strategy approved by institution; no unreviewed production deployment on push.

## 2. Environment and configuration

| Environment | Purpose and safety |
|---|---|
| Local/dev | Synthetic seeded database or isolated sandbox, fake/sandbox provider adapters, no real sends or official records; test-only rules visibly marked |
| CI | Ephemeral synthetic DB or isolated test project, reproducible lock/migrations, external provider stubs, no production token |
| Staging/UAT | Separate institution-approved deployment, independent data/auth/storage; synthetic capacity sets, scope/security/performance/recovery/UAT, authorized provider sandbox only |
| Recovery sandbox | Isolated restore target/dummy attachments, no shared production credentials or destructive restore; verify manifest and checksums |
| Production | Institution-owned approved region/plan/auth/private storage, provider approval, monitored backups, least-privilege secrets and authorized processing. No real data until written authorization/readiness. |

Proposed variable names are an inventory only: no .env created, no values. Verify provider SDK conventions before implementation. NEXT_PUBLIC_ fields are intentionally browser-public; never put secret/privileged credentials there. Public publishable keys, if actual provider explicitly supports, do not confer data access. Keep secret references in protected secret manager, safe provider metadata only in DB/UI.

| Proposed variable family | Boundary |
|---|---|
| APP_ENV, APP_ORIGIN, APP_LOCALE_DEFAULT, APP_TIMEZONE | Environment configuration; no hardcoded CSE/scheme; approved zone/branding |
| NEXT_PUBLIC_APP_NAME, NEXT_PUBLIC_APP_ORIGIN | Non-secret UI config only |
| SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY | Verified target per env, user/session scope; publishable key only if supported |
| DATABASE_URL, MIGRATION_DATABASE_URL | Server-only least-privilege application and separately controlled migration owner; no browser/logs, no migration role in user requests |
| SUPABASE_SERVER_CREDENTIAL_REF, SERVICE_WORKER_CREDENTIAL_REF | Restricted server/worker purpose, narrow policy, never admin bypass |
| SESSION_KEY_REF, CSRF_KEY_REF, IDEMPOTENCY_KEY_REF, OFFLINE_CONTEXT_KEY_REF | Server-managed key/rotation/provider session verification, no literal source |
| FILE_BUCKET_PRIVATE, FILE_STAGING_BUCKET, FILE_SCAN_PROVIDER_REF | Isolated/classified storage and scanner; exact limits approved |
| EMAIL_PROVIDER_REF, SMS_PROVIDER_REF, WHATSAPP_PROVIDER_REF, PUSH_PROVIDER_REF, GOOGLE_PROVIDER_REF, SIMILARITY_PROVIDER_REF, VTU_API_REF | Optional authorized adapters, disabled if unavailable, dev sink; no raw keys in UI/database/commit |
| JOB_WORKER_REF, SCHEDULER_AUTH_REF, BACKUP_STORAGE_REF, ALERT_DESTINATION_REF | Narrow operator/worker credential, reauthorization, idempotency, safe error |
| OBSERVABILITY_ENV, ERROR_REDACTION_POLICY, LOG_RETENTION_POLICY | No secret/medical/counselling/anonymous identification, approved retention/access |

Separate keys/accounts per environment, least scope/MFA, revocation/rotation, no env in ZIP. Validate at startup and fail closed if wrong env or missing critical auth/DB/storage. Optional provider explicitly unavailable, not fake success. Approved alternatives documented. Production rejects synthetic fixture/test-only rule activation and misconfigured real sends. Verify dependency licenses, integrity and supported versions at implementation; pin/review upgrades.

## 3. Internal implementation sequence

Routes validate session, action-specific grant, typed input and exact projection. Domain service enforces workflow version/lock/invariants transactionally; audit/outbox same transaction; worker uses typed capability/event and rechecks consent/source/recipient. Never all-purpose raw CRUD, raw grant or raw row read. Server official calculation only from verified rule; client advisory preview. Shared UI supports localization and accessible error/loading/queued/lock states.

| Milestone | Implementation slices (proposed order) | Mandatory exit |
|---|---|---|
| P1 | Skeleton/toolchain/CI; identity/session/RBAC and private schema; records/import/academic rule drafts, allocation/timetable, attendance/offline, IA, core dashboard/queue/report; shared audit, file/approval/jobs | Physical migrations/RLS under synthetic identities, per-module positive/negative tests, no fake official rule; review official dependencies |
| P2 | Exams/results/backlogs, workload/substitution, assignments/materials/quizzes/discussions, syllabus/diary, leave/parent communication | Cross-module linkage/notifications, own/assigned scope, official source when applicable, failure/idempotency and regression |
| P3 | Mentorship/counselling/grievance/surveys, project, placement/internship, achievements/clubs/events | Confidentiality/anonymity and consent, actor/team/reviewer proof, regression |
| P4 | Meetings/circulars/calendar, inventory/maintenance, budget, documents/certificates, tasks | Finance/inventory transactional ledger, protected docs/minimal QR, approval/recurrence/history, regression |
| P5 | CO/PO/PSO attainment, NBA/NAAC, faculty development, course files/audits | Verified source/methodology, calculation and evidence lineage, regression |
| P6 | Advanced reports/export/automation, live scoped dashboard, approved integrations, remaining gaps | Full feature trace, security and reports, accessibility/performance/offline/recovery/migration/UAT; all 16 gates before CSE full deployment |

No partial public releases. Test component/module and prior regressions. Unverified institution-dependent configs block official activation, not replaced with hardcoded assumptions. Quality over schedule; team/resources/deadline pending.

## 4. CI and deployment plan

During implementation select supported package manager and commit lockfile. CI: format/lint/typecheck, independent OpenAPI validation and generated schema consistency, unit, migrations/constraints/RLS, API/integration, E2E/accessibility, security/dependency/secret scans, synthetic report/source checks. Credential/provider tests isolated, no real sends. Staging deployment gated on inspected commit/evidence, reviewed rollback and versioned artifact/environment. Measure SDK/provider behavior and targets against approved workload, no free-tier production guarantee. Verify infrastructure ownership/budget/region/privacy/retention and authorization. Tested rollback/recovery includes encrypted DB/attachment backups, compatibility and source reconciliation. Production migration separately authorized; no real records in public repo/test artifacts.

See [QA plan](../testing/acceptance-and-operations.md), [release gates](../testing/release-gates.csv), [physical schema](physical-database-specification.md), [API refinement](api-contract-refinement.md).
