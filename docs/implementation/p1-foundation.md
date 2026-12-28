# P1.1 — synthetic application foundation (2.0.0-dev.1)

## Running locally

Prerequisites: Node 22–24 and npm 10+. The checked-in lockfile pins the dependency tree. Tested on Node 24.24.0 and npm 11.21.3.

```bash
npm ci
npm run setup:synthetic
npm run dev
```

Open http://127.0.0.1:3000. Setup generates eight **local synthetic** accounts, one for each approved role. The faculty fixture also has an assigned mentor role; use it to test context switching. The setup command prints newly generated passwords locally; it saves only salted hashes in an ignored file. Never share the output, fixture file, local environment or credentials. Existing fixtures and .env.local are not overwritten. If restarting existing local work, use previously generated credentials or remove only the synthetic fixture and regenerate; restart the server after changes. The development server must remain loopback-only.

## Implemented in this increment

- Next App Router, React, strict TypeScript, Tailwind/PostCSS; one responsive light-theme login and workspace.
- Synthetic-only identifier sign-in, one server-verified session with absolute eight-hour lifetime, assigned-role context selection and sign-out. All eight role labels are supported; faculty has two role grants in seed fixtures. Scope here is context ownership only, not resource/row-based application permission enforcement. No academic records yet.
- Explicit development flag + loopback origin; production and test mode cannot activate the local authentication store. Invalid fixture data disables sign-in. Session tokens are opaque, stored hashed in process memory, conveyed via HttpOnly Strict cookie; development loopback HTTP is intentionally the only supported transport. State-changing requests check Origin; session mutations also require a synchronizer CSRF token. The bounded process-local login limiter and sessions are for this single-process sandbox, not production. Restarting the process invalidates every session; no shared session store. Retrieval of the fixture is server-only.
- Health endpoint reports authentication mode and disconnected database, never claims a provider connection. Private initial PostgreSQL migration (six identity tables) with scoped composite references, unique and validity constraints, explicit schema/table revocations, RLS enabled and forced, no client policies. The migration is independent of the synthetic login store. It is not wired to a hosted database.
- ESLint, static type checking, unit + isolated PGlite migration tests, HTTP integration tests, browser smoke test source, and basic GitHub CI workflow (no deployment).

## API surface for the local preview

| Route | Method | Result |
|---|---|---|
| /api/v1/health | GET | Safe health and authentication mode |
| /api/v1/auth/login | POST | JSON identifier/password; local session cookie |
| /api/v1/auth/session | GET | Own verified synthetic identity and assigned contexts, or 401 |
| /api/v1/auth/switch-context | POST | JSON grantId, matching CSRF; only an assigned grant |
| /api/v1/auth/logout | POST | Matching CSRF; revoke session and clear cookie |

These are sandbox adapters, not a replacement for the production API contract in the design baseline. No production credentials or data are accepted.

## Verification

```bash
npm run check
# With the synthetic setup completed, run the API integration tests:
# Set SIET_TEST_FACULTY_PASSWORD in your local terminal environment, without committing it.
npm run test:e2e -- auth-api.spec.ts --workers=1
# For browser tests, install the browser separately:
npx playwright install chromium
npm run test:e2e -- access.spec.ts
```

PGlite is a development-only embedded PostgreSQL engine for checking core migration syntax, constraints and RLS, not a substitute for Supabase integration tests. The tests attempt unauthorized access as a non-bypass authenticated role. In the partial migration, photo/file references, provider FK, role grants/permissions, version update enforcement, audit log, mutation guard, overlap/lifecycle controls and all application access policies are deferred to later migrations. No permanent deletion workflows are exposed.

## Still pending

Live Supabase identity, account provisioning/import, identifier routing, temporary-password changes, recovery, privileged MFA, provider-side revocation, role assignment authority, grant validity/delegation and resource access checks, actual student/faculty masters, complete migration chain, academic logic, audit and approvals, offline functionality, full UI accessibility/performance checks and hosting. Do not deploy this as an institutional system. The approved SRS/design documents remain authoritative. Official institutional approvals, real-data processing, and academic rules remain blocked pending authorized inputs and verification.

## Implementation verification record — 2026-12-28

- Lint and TypeScript type checks: passed.
- Vitest: 20 passed (16 auth/security/domain tests, 4 isolated PostgreSQL tests).
- Playwright: 5 passed (3 browser and 2 HTTP integration tests). The execution environment's standard browser download failed; an independently installed temporary Chromium executable was used for these smoke tests. No browser binary is bundled. Mobile layout was checked at 375px for horizontal overflow; comprehensive accessibility and cross-browser testing are still pending.
- Production build: passed; a local production-mode health request confirmed synthetic authentication disabled and database disconnected despite the enabled local development fixture.
- npm runtime dependency audit: no advisories reported at the time of the check. This is not a full security assessment.
- No hosted provider, real institutional data or production deployment was used. CI workflow is supplied; remote CI status is not yet verified.
