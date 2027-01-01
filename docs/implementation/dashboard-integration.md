# Dashboard performance and linked identities

Version 2.0.0-dev.27 · Synthetic CSE workspaces only

## Dashboard changes

The authenticated workspace loads the role summary and timetable notices in its first response. The client can refresh immediately from the dashboard. Visible online pages refresh the summary every 55–60 seconds and notices every 15 seconds. A background read cannot replace a pending account or mentor action. The session boundary continues to check sign-in and expiry independently.

Each committed workspace has its own active directory and weekly duty indexes. A commit or external revision replaces the indexes. The directory also refreshes when a temporary grant expires. Every request still checks the current session and role. The indexes contain source data. No response is shared between users. Published lessons can be read without constructing the timetable editor. Attendance summaries skip edit tokens and detailed absence export rows. Normal register access still requires an edit token for submissions.

Overlapping database revision checks share one in-flight read. A subsequent request checks the database again. A queued mutation separates earlier reads from later reads. Tests cover 200 simultaneous probes, a sign-in between reads and recovery from an unavailable database.

## Measure the two workloads separately

```sh
npm run test:dashboards
npm run test:capacity
```

Use Node 24 and a disposable checkout with dependencies installed. The capacity test refuses an existing private data directory or local environment file.

**Populated academic workload.** The first command creates 53 user and role combinations covering all eight roles, including faculty with mentor duties. It checks projected data for equality, then measures 200 sequential dashboard calculations and JSON serialization. A local run against the previous release used the identical workload with the original overview function. Results include no network, authentication, rendering or database latency.

| Version | Total | Median | 95th percentile |
| --- | ---: | ---: | ---: |
| dev.26 | 1,902 ms | 9.52 ms | 19.58 ms |
| dev.27 | 844 ms | 3.43 ms | 9.27 ms |

**Concurrent HTTP workload.** The second command runs a loopback development server with 1,100 profiles, 200 active sessions and three bursts of 200 dashboard refreshes. It times 20 directory searches separately. The development server, client scheduling and framework overhead contribute to the elapsed HTTP time. The Server-Timing measurements cover only store access, scope checks, calculation and serialization inside the overview handler. Compare the top-level target result and over-target counts before interpreting the handler percentile.

Local burst results vary across runs. The three-second dashboard target remains open. Repeat this test on authorized staging with academic history, concurrent writes, private storage and browser rendering. The current production build deliberately disables synthetic sign-in.

## Connect sandbox identity to the linked workspace

These instructions describe the default read-only scope. From dev.31, operators can separately enable the [student semester view](student-progress.md) after checking the identity mappings.

The standard local preview is unchanged. The older `supabase-sandbox` mode verifies identity only. The new `supabase-dashboard` mode is opt-in and read-only. It requires linked database migration 016 and a dedicated synthetic project.

1. Prepare the isolated database with the [linked storage guide](data-files-jobs.md) using local synthetic sign-in. Verify the import before changing the web process. Use only existing synthetic identities and synthetic records.
2. Prepare the [private identity bindings](p1-identity.md#optional-supabase-sandbox-sign-in). Each row also needs `accountId` equal to the immutable ID of the matching synthetic account in the imported source. Keep the binding file in `data/private/sandbox-bindings.json`. Never commit it.
3. Set the web process to `SIET_STORAGE_MODE=supabase-preview`, `SIET_IDENTITY_MODE=supabase-dashboard` and `SIET_REPORT_WORKER=external`. Use the same dedicated project URL for verification and storage. Configure its publishable key and private storage credentials only on the server. Keep the development flag and loopback origin. Start any separate job worker with its own local identity configuration as described in the worker guide.
4. Restart the web process. Check a verified account, role switch and logout. Privileged accounts require verified TOTP. A wrong account ID, unverified email or unrecognized subject must prevent sign-in. Local passwords and recovery must remain unavailable.
5. Confirm that directory rows, assignment controls, module links, confidential mentor detail and write access remain unavailable. Students may view their own academic progress. Other users see role-specific summary metrics and schedules. The preview session lasts at most five minutes. A provider-side revocation can take until expiry to take effect.
6. To roll back the integration, stop the web process and restore the prior private configuration. Restart and verify the expected sign-in method. Do not enable local password fallback in a running external session.

The automated tests use isolated PostgreSQL and a test identity verifier. They do not establish hosted Supabase reachability, institution-approved bindings or production authorization.
