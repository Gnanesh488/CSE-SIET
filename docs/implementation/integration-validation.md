# Integration and release checks

Version 2.0.0-dev.26 uses synthetic records only. Nothing here enables production sign-in or contacts a parent. Run these checks from the project root with Node 24.

## Repeat the checks

```sh
npm ci
npm run check
npx playwright install --with-deps chromium
npm run test:identity
```

The browser suite requires a clean disposable checkout without local credentials or records. To exercise just the adapter and recovery paths, run the following command.

```sh
npm test -- tests/unit/notice-gateway.test.ts tests/unit/persistence.test.ts --reporter=verbose
```

### Production build

After building, `npm run test:production` starts the compiled app on a temporary loopback port and checks 37 responses in dev.26. See [the expanded validation procedure](operations-validation.md) for dev.30 and later. It deliberately sets synthetic-development flags and checks that they remain ineffective in production. It checks anonymous reads, writes, sign-in, password recovery, session state, private page redirects, cache controls, response headers and a sentinel value in the response bodies. It closes the server in a finally block.

| Path | What to expect |
| --- | --- |
| `/api/v1/health` | Process status, release and workspace availability. An HTTP 200 alone does not authorize traffic. |
| `/api/v1/ready` | HTTP 200 with synthetic scope only when a preview store loads. HTTP 503 for an unavailable workspace, including the current production build. |

A passing production isolation test means development credentials remain disabled. A production deployment still requires institutional identity, durable storage, verified operations and SIET release authorization. Never route institutional traffic to the synthetic preview.

### Notice gateway

Local simulation remains the default. In an isolated [linked database preview](data-files-jobs.md), use the following settings only after the sandbox operator has agreed to the test contract. Configure both app and worker with `SIET_NOTICE_MODE=sandbox`, `SIET_REPORT_WORKER=external`, `SIET_STORAGE_MODE=supabase-preview`, local identity, the synthetic flag and a loopback app origin. Set these extra variables only on the worker.

| Setting | Value |
| --- | --- |
| `SIET_NOTICE_URL` | Approved test gateway HTTPS origin without a trailing slash or path. A local fixture may use HTTP on 127.0.0.1 with an explicit port. |
| `SIET_NOTICE_TOKEN` | Dedicated test bearer token of 32–512 URL-safe characters. Keep it outside Git and browser configuration. |

Start the independent worker with `npm run jobs:worker`. For a single pass use `npm run jobs:once`. A new synthetic notice retains its selected transport across restarts. Older simulated notices stay local. Verify consent for a synthetic guardian, queue an announcement, and inspect **Delivery history** in Parent communication. Review is required after three unacknowledged attempts, six attempts including pending receipt checks, or an explicit failure. A restarted check retains the original key and any known receipt. Recheck gateway availability before restarting from the HOD view. Drain outstanding sandbox work before changing modes.

The worker sends a PUT to `/v1/test-notices/{key}` with a bearer token and an `Idempotency-Key` header matching the path. The payload consists of the sandbox flag, channel, language and fixed template name `siet-connection-test`. The worker omits addresses, phone numbers, names, identifiers, marks and message text. Supported test routes are Email, SMS, WhatsApp, In-app and Push. The gateway must bind repeated PUTs to one test operation, including after a lost reply or a failed local commit.

The gateway returns JSON with `sandbox` set to true, the same key and channel, a stable opaque receipt of 8–96 alphanumeric, underscore or hyphen characters and a status of `accepted`, `delivered` or `failed`. HTTP 202 requires `accepted`. HTTP 200 or 201 can carry any of those states. After acceptance the worker requests GET on the same path. Only a matching delivered response records **Sandbox confirmed**. An invalid reply, redirect, timeout or oversized response never confirms delivery. Responses are limited to 4 KiB. The worker processes up to ten sandbox requests per pass, with a four-second timeout and exponential backoff starting at one minute.

The [loopback tests](../../tests/unit/notice-gateway.test.ts) use a temporary HTTP listener. The [database test](../../tests/unit/persistence.test.ts) injects failure between gateway acceptance and database commit. Neither establishes real device delivery, vendor compatibility or permission to transfer personal data.

### Recovery and reports

The populated drill creates 41 synthetic accounts, 24 student profiles, 12 course offerings and 12 gradebooks. It captures an encrypted PostgreSQL workspace, clears the disposable test storage, restores with a fresh key and compares the full state. The test uses PGlite and in-memory object storage. No institutional database or bucket is touched.

The drill opens four exports for each of 14 saved reports. It compares Excel cells, CSV headings and row counts, Word source references, PDF readability and bundled source metadata. Verify layout, fonts, signatures, official formats and calculations with institutional report owners. The [recovery procedure](capacity-recovery.md) covers a separate hosted rehearsal. Record measured recovery time and data loss against the institution's approved objectives.

Migration and backup validation reject missing instructors, duplicate enrollments, incomplete attendance revisions, dangling delivery records and inconsistent saved report counts or widths. Reconcile the source before retrying. Preserve previous archives and verify each with its producing release if stricter checks expose legacy issues.

## Evidence still required

Keep the [release gates](audit/gates.csv) open until the responsible reviewers have evidence for the intended environment. Hosted provider configuration, identity and role policies, signed VTU calculation examples, migration and rollback, real-device and accessibility tests, performance, security review, UAT and deployment authorization cannot be inferred from these local checks.
