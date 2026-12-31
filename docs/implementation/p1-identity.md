# P1.2 identity and access preview

See the [dev.20 role and session review](access-review.md) for responsibility selection, appointment expiry in IST and multi-tab behaviour.

Version 2.0.0-dev.2 runs on a single local development server using synthetic identities. The default UI covers identifier login, two-factor prompts, first-login password replacement, password recovery, session revocation, account provisioning and scoped role changes.

## Quick start

Use Node 24 and npm 11. Run these commands in the repository root.

```sh
npm ci
npm run setup:synthetic
npm run dev
```

Open http://127.0.0.1:3000. Use the generated identifier and password from your private terminal. For DEMO-HOD and DEMO-ADMIN, add the corresponding setup key to an authenticator application as a time-based key and enter a fresh six-digit code. Setup prints the credentials once. The eight original fixtures represent existing users. The faculty fixture also has a mentor assignment.

On upgrade from dev.1, run setup once to create the new private identity-v2.json file. The old synthetic fixture and any existing .env.local are left intact. Check SIET_SYNTHETIC_DEV=1 and SIET_DEV_ORIGIN=http://127.0.0.1:3000 in the local environment. Restart the server after configuration changes. The setup script refuses to overwrite v2 fixtures.

## Try the workflows

1. Sign in as DEMO-HOD and open the directory. Provision a synthetic faculty or student account using a unique identifier. The local delivery simulator writes the temporary password into a new file under data/private/outbox. Read the matching identifier, kind and value there. Never upload or share those files.
2. Sign in with the temporary credential and set a different password of 15–128 characters. The application grants workspace access only after successful replacement and any required MFA.
3. Select a faculty member in the directory. Give an assignment a responsibility, future expiry and reason. Select the member again to revoke the additional assignment. The user must sign in again after any change. Selecting the newly assigned context never grants access to an academic record by itself.
4. Use Forgot password to request a one-time recovery code. Use the latest recovery entry in the private outbox. It expires after 15 minutes or server restart. HOD and Super Admin must also submit a fresh authenticator code. Successful recovery signs out prior sessions. An authorized administrator can alternatively issue a fresh temporary password. Deactivation preserves the account and audit history.

The local outbox holds **plaintext test secrets**. Only use disposable synthetic accounts. Remove delivered test messages from your own local outbox when no longer needed. It provides no real email, SMS or identity verification. No personal data belongs in reasons, test fixtures or GitHub.

## Access rules and limits

- The CSE HOD can manage non-privileged accounts whose active grants all belong to CSE. A Super Admin can manage cross-department identity metadata. Neither can edit their own account through the directory. No academic, counselling, financial or private profile fields are exposed.
- This first CSE preview permits temporary mentor, coordinator, lab and office responsibilities for faculty. Only Super Admin can assign HOD or Super Admin. Privileged changes require a sign-in within five minutes. On first promotion, a new authenticator setup key is delivered to the development outbox. A privileged grant requires MFA for the entire account, including lower-privilege contexts.
- Added roles require an expiry and a supported responsibility or appointment label. Course, lab and mentee records remain separately assigned. Coordinator and office delegation for account administration is not enabled.
- Directory changes check session, origin, CSRF, role, department, revision and reason. The [directory](capacity-recovery.md) supports scoped search, expiry filters and pages of 50 within a 12,000-account input limit. It saves the state file by replacement. Sessions, throttles and recovery challenges are process-local. The local outbox and state writes are separate. Run one development process. Use a transactional database and delivery queue before shared deployment.
- The account directory uses GET and POST /api/v1/accounts with server-validated actions. First-login replacement and MFA are additional steps of POST /api/v1/auth/login. Recovery uses POST /api/v1/auth/recovery/request and /complete. These preview routes do not cover the entire planned versioned API contract.

## Optional Supabase sandbox sign-in

The Supabase JS SDK adapter accepts only a development sandbox with synthetic accounts. Use a separate authorized project with existing verified test users. Pre-enroll TOTP for HOD and Super Admin. No production project, service key, user import or database migration is required for local mode.

1. Run synthetic setup first. In data/private/sandbox-bindings.json create a JSON array with one object per mapped test account. Each object must have a unique uppercase identifier matching a local fixture, a subject equal to its Supabase user UUID, and its verified sandbox email. Keep this file private.
2. Set SIET_IDENTITY_MODE=supabase-sandbox, SIET_SUPABASE_URL to the project HTTPS origin and SIET_SUPABASE_PUBLISHABLE_KEY to the project's publishable key in .env.local. Keep the loopback development settings enabled. Restart and sign in with the mapped identifier and its sandbox password.
3. The server checks the provider user ID and verified email, challenges an enrolled TOTP factor when required and checks AAL2. The adapter attempts local provider sign-out and discards provider tokens after verification. The preview issues its own five-minute session. A provider revocation is not reflected until that session expires. Local password fallback, recovery and directory writes are disabled in provider mode. To return to the local simulator, set SIET_IDENTITY_MODE=local and restart.

The provider path is covered by mock tests only. A connected sandbox is still needed for live verification. Real provisioning, provider recovery delivery, enrollment and lost-factor handling, continuous provider session checks and production SSR integration remain open.

## Database and testing

The second migration adds roles, permissions, role permissions, department and institution grants, scoped permission bindings and append-only audit events. It seeds seven IAM permission definitions. All 13 tables in both migrations have forced RLS and default-deny application access. No hosted database was changed. The application continues to use the local test store. Authority checks in database transactions, complete role seeds, production policies and audit ingestion still require integration.

Run npm run check for linting, types, Vitest and build. For browser and API tests use a **fresh disposable checkout** without .env.local or data/private, run npm ci, npx playwright install chromium and npm run test:identity. The runner creates test fixtures and removes its temporary credentials and data afterward. Use npm run test:e2e for individually configured Playwright runs. Credential-dependent tests skip without the fixture variables. No production deployment is configured.

SDK references [password sign-in](https://supabase.com/docs/reference/javascript/auth-signinwithpassword), [verified user](https://supabase.com/docs/reference/javascript/auth-getuser), [TOTP](https://supabase.com/docs/guides/auth/auth-mfa/totp) and [sign-out](https://supabase.com/docs/reference/javascript/auth-signout).

See [read-only linked dashboard verification](dashboard-integration.md#connect-sandbox-identity-to-the-linked-workspace) for the separate storage integration using pinned account IDs.
