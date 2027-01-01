# Provider validation

Version 2.0.0-dev.35 · Synthetic data only

## What each check proves

| Check | Services used | Evidence |
| --- | --- | --- |
| `npm run check` on a GitHub-hosted Linux runner | Temporary Supabase projects in Docker, then the normal test suite | Auth, MFA, REST, private storage, backup and restore in isolation |
| `npm run check:hosted -- --synthetic-only` | SIET's configured synthetic web sandbox | One real sign-in and logout, access restrictions and unchanged academic revision |
| `npm run check:notices -- --synthetic-only RUN_ID` | Approved worker test gateway | Channel receipts and replay behavior without recipient data |
| `npm run test:production` after build | Compiled app on loopback | Isolation of synthetic functionality under production settings |

All four checks leave institutional deployment disabled. A GitHub result cannot certify SIET's hosted project, the delivery of a message to a family or institutional data recovery.

## Disposable service test

The GitHub-hosted Linux runner must have Docker, Node 24 and no SIET or Supabase settings. The ordinary local check skips this step visibly. The standalone command `npm run test:stack` rejects environments outside that runner. It uses Supabase CLI 2.75.0 in randomly named temporary projects. It does not link a cloud project. The test applies only the linked workspace migrations 015 and 016, with their required private schema.

The first project receives the generated CSE workspace, including 24 students, 14 reports and private objects. The test checks independent readback, anonymous and authenticated access restrictions, student access, HOD access without and with a TOTP factor, logout and an encrypted snapshot. It stops the source before starting the recovery project. The second project uses an empty database, a new encryption key and a separate bucket. Every restored field must match the source. The restore timer measures application recovery and verification after service startup. It excludes the time to provision infrastructure.

The archive covers application records and files. Supabase Auth users, factor enrolments and private operator bindings require a separate recovery plan. Never move test users to an institutional system.

## Hosted identity

The [linked academic mode](linked-assessments.md) can check marks and attendance in one session. The initial role must have an explicit grant for each register being checked. A coordinator needs the assessment review grant as the initial responsibility for this command.

For the optional [linked attendance mode](linked-attendance.md), the same command accepts a pinned faculty account in addition to student and HOD accounts. It verifies the initial role's register, checks the student semester record when enabled, then verifies logout. The disposable project workflow also exercises writes. The hosted command only reads academic data.


1. Follow the [linked sandbox setup](dashboard-integration.md) and [binding checks](student-progress.md). Use synthetic accounts approved for testing. Keep notice credentials out of the web process. The service key and storage key stay in private configuration.
2. Enable the student view for the test. Choose a linked student with at least one subject and a separate HOD with a verified TOTP factor. Each account's initial role must match the one being checked.
3. Run `npm run check:hosted -- --synthetic-only` once per account. Pipe one JSON object from a local secret manager through standard input. Use fields `identifier`, `password` and `role` (student or hod, plus faculty or coordinator in supported register modes). Include `code` as a six-character string for the HOD and for any student using MFA. Supply a fresh code for each attempt. Avoid shell history, command arguments, chat, public CI and committed credential files.
4. The command verifies the private bucket, linked directory and academic records before sign-in. It checks role, dashboard limits, student access, logout and the linked revision. It creates normal provider authentication events. Exit 1 identifies the stage to investigate. Stop if the workspace changed and repeat in a quiet window. A disabled or unconfigured environment must fail.
5. Retain the sanitized result, timestamp and commit in the private evidence register. Disable the optional student view after the rehearsal if it was previously disabled.

## Gateway receipts

Use the [worker configuration](integration-validation.md) with an approved test-only gateway that accepts the fixed connection template. The operation creates sandbox test receipts. Never point it at a sender that routes tests to real recipients.

Generate a fresh random run ID of 32 lowercase hexadecimal characters, for example with `node -p "require('node:crypto').randomBytes(16).toString('hex')"`. Pass this value in place of RUN_ID. Each of the 15 combinations of five channels and three languages receives two identical PUT requests and a GET using the same idempotency key. Only the sandbox flag, channel, language and fixed test template are submitted. The check does not open the academic database or process the parent queue.

Require a consistent receipt per route, distinct receipts between routes and a final delivered status. Exit 2 identifies pending, failed or unverified routes. Reuse the same run ID to retry a pending test. Use a new ID for independent evidence. Exit 1 means the check could not start. Results contain no provider tokens or receipt identifiers. Verify actual provider acceptance and operational consent separately before any real communication.
