# Operator checks for delivery and reporting

Version 2.0.0-dev.34 · Synthetic environments only

## Check a linked workspace without running jobs

Use the worker's private configuration in an isolated checkout with Node 24. Follow the [linked storage setup](data-files-jobs.md) and the [notice gateway contract](integration-validation.md). Use a dedicated synthetic database with migration 016, a private storage bucket, local worker identity, an external report worker and a loopback development origin. Keep the service key, storage key and optional sandbox bearer token out of Git.

Run `npm run check:integrations` with the worker's local environment file. The check verifies bucket privacy even when there are no uploads, reads a fresh linked snapshot, verifies referenced private objects, reconciles workspace totals and checks the revision a second time. It does not change storage, start a job, contact the notice provider or verify a hosted sign-in. Run it outside busy periods because it downloads all referenced objects. A concurrent write invalidates the sample. Repeat after writes settle.

| Exit code | Meaning | Response |
| --- | --- | --- |
| 0 | Snapshot verified and no attention flags | Inspect the counts for ordinary queued work. This result cannot authorize deployment. |
| 1 | Invalid configuration, unavailable storage, inconsistent records or revision change | Check the failed step and repeat with a stable private snapshot. Keep an unverified restore offline. |
| 2 | Snapshot verified with outstanding problems | Check report schedules, notification transport and delivery history. Recheck after resolution. |

The output excludes recipients, message bodies, receipt identifiers and file paths. Keep operational totals private. A successful sample cannot establish that the worker is alive. Compare samples before and after a scheduled operation and verify the worker logs.

## Review outstanding work

- Open **Parent communication → Delivery summary** as HOD. Reports offers the same summary for filtering and export. Dates refer to the original queue date in India. Each notice channel counts separately. Status reflects the latest known outcome.
- The dashboard links overdue checks to Parent communication. The five-minute grace period is an operational default for this preview. It starts at the queue time, next retry time, next receipt check or manual restart as applicable. It does not change the retry schedule. Suppressed notices and completed deliveries cannot become overdue.
- The worker logs outstanding issues on every pass. The single-pass command returns a failure code for persistent attention flags even when that pass had no new failures. A report still due from a previous IST date counts as overdue. Failed schedules and schedules stopped with an error require investigation. A manually stopped schedule with no error does not count.
- Keep the sandbox worker configured until its queue is drained. A pending sandbox notice with a simulation-only worker raises a transport mismatch. Check the original operation before retrying. A simulated result or sandbox receipt does not mean a family was contacted.
- Backup capture, archive verification and restore now reject duplicate notice keys, orphaned or inconsistent receipts, simulation and sandbox outcome mixing and further attempts after completion. Retain the original archive for review if validation fails.

## Verify the compiled app

Run `npm run check` on a clean checkout. The production test starts five disposable loopback servers in sequence. It checks 64 responses per configuration in dev.36, including denied imports, exports, saved report downloads, timetable notices, private page redirects and sample document verification. The test checks the package version on the sign-in page, offline worker cache policy and seven private paths. It also inspects public and compiled static files for a defined list of private configuration names and file types. This limited check cannot identify arbitrary secrets. The test compares the requested routes with the compiled API and private page inventory. Newly added routes must have an explicit test.

| Configuration | Expected behavior |
| --- | --- |
| Local preview with demo flags | Sign-in disabled and readiness unavailable |
| Sandbox identity with local storage | Sign-in disabled and readiness unavailable |
| Linked dashboard identity with database and sandbox flags | Both health and readiness unavailable |
| Linked attendance with database and sandbox flags | Health and readiness unavailable. Register reads and writes denied. |
| Linked academics with database and sandbox flags | Health and readiness unavailable. Marks and attendance reads and writes denied. |

All five profiles use synthetic settings. No institutional data or production credentials are required. These checks establish isolation only. Hosted database recovery, actual provider acceptance, SIET security review, user acceptance and authorization remain open.

Use the [provider validation guide](provider-validation.md) for disposable service and hosted checks.
