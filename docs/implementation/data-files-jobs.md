# Linked records, private files and independent jobs

**2.0.0-dev.17 · Synthetic CSE preview only**

The default local app still uses its private JSON file. The optional database mode now stores separately encrypted records in PostgreSQL, can place encrypted files in a private Supabase bucket and supports an independent scheduled process. No real-data import, provider setup or deployment is performed by this release.

## Database mapping

The [destination register](database-mapping.csv) lists 496 columns from all 54 tables created by migrations 001–016. The [schema test](../../tests/unit/db-foundation.test.ts) compares the table, column, SQL type and nullability of every entry against PostgreSQL metadata. The mapping describes possible sources and unresolved dependencies. Institutional review is still required to validate their meaning.

| Mapping | Columns | Review action |
| --- | ---: | --- |
| Source | 73 | Check the named field against the approved data dictionary. |
| Transform | 106 | Confirm format, code conversion, units, time zone or aggregation. |
| Resolve reference | 123 | Resolve the referenced record through an authorized ID mapping. |
| Managed | 49 | Use the database or storage adapter to supply these fields. |
| Needs evidence | 145 | Obtain authoritative values or policies. Repeated institution and department references count once per column. |

The [runtime mapper](../../src/server/auth/entities.ts) covers all ten top-level application domains. It separates accounts and grants, audits, profile history, academic editions, offerings and duties, timetable versions, attendance records and individual marks, assessment cells, campus events, attachments, scheduled jobs and report snapshots. The parent retains ordered references. A foreign key links children to their parent. Stable source IDs are used where available. Lists without stable IDs use their current position. Unmapped fields remain in the encrypted parent record.

[Migration 016](../../supabase/migrations/202612300016_linked_storage.sql) writes this reversible representation to `app_private.preview_entities`. Each commit updates changed rows and removes superseded references inside the same revision check as the manifest and simulated deliveries. The old domain blocks are retained for recovery. The 50 normalized destination tables from 001–014 still require institution-specific import and application adapters. The encrypted preview cannot supply verified provider IDs, reconstruct missing approval history or establish official academic equivalence.

## Configure a dedicated sandbox

Use Node 24 and the [synthetic setup instructions](persistence-offline.md). Keep the project URL, server service key, encryption key and any exports private. Use a separate empty sandbox with no live accounts. Keep the synthetic login switch and loopback origin. Never put the service key in a browser or a public environment variable.

1. For a new sandbox, apply migrations 001–016 in sequence. For a dev.16 upgrade, stop the app and its timer, take a provider backup, export the current state and preserve the encryption key separately. Apply 016 after 015. A dev.16 client cannot write the new layout.
2. For cloud files, create a **private** bucket in that sandbox. Disallow public access and direct client policies. Set `SIET_STORAGE_BUCKET` to its name in the untracked `.env.local` on every app and worker instance. Leave it blank for embedded files. Keep the same key and bucket for the life of the workspace.
3. Use the operator commands below while the application is stopped. Choose one initialization command. Both read back and compare the saved state. An empty database accepts only the seed operation. The migration command can also move existing inline files to a newly configured bucket.
4. Check status for the linked layout. Confirm the counts and compare synthetic register, report and file downloads after restarting. Sign in again after a restart or migration.

```sh
node --env-file=.env.local scripts/preview-storage.mjs status

# New empty database only
node --env-file=.env.local scripts/preview-storage.mjs seed --synthetic-only

# Existing synthetic database only
node --env-file=.env.local scripts/preview-storage.mjs migrate --synthetic-only
```

### File handling

Only profile photos and stored campus attachments are moved. Report snapshots remain encrypted records. Files use opaque keyed paths and authenticated encryption. Shared identical content uses the same object. The server verifies that the bucket is private and reads back new objects before committing file references. An upload with an uncertain result is accepted only if its authenticated contents match. Existing role and record checks continue to control downloads.

Object storage and PostgreSQL have separate transactions. A failed database commit can leave unreferenced encrypted objects. Never delete these automatically. Reconcile them against retained snapshots and backups first. A missing, altered or inaccessible referenced object blocks a fresh workspace load. Restore the original object and key before retrying. The current adapter loads referenced objects into server memory on refresh. Measure provider limits, memory and restore time before scale testing.

## Run scheduled work without an open browser

Set `SIET_REPORT_WORKER=external` in the database preview to disable the app's minute timer. Restart the app and run one command in a separate process from the project root.

```sh
# Check due jobs once, suitable for an external scheduler
npm run jobs:once

# Alternatively, run continuously until SIGINT or SIGTERM
npm run jobs:worker
```

The [worker](../../src/server/reports/worker.ts) checks due schedules in IST, revalidates current roles and template access, creates recipient-scoped report snapshots and queues and processes consent-eligible simulated parent notices. It sends no real messages. It can run while the web server is stopped. The report centre can still process due schedules on demand. Competing writers share the same revision guard.

- A successful pass prints counts and the database revision. A pass with no changes does not advance the revision.
- A report failure keeps the existing one-minute and two-minute retry delays. Three failed attempts mark the schedule failed. Missing permissions stop delivery. Review the schedule in Reports and automation.
- The standalone command retries a failed database operation up to three attempts. Continuous mode backs off from two seconds to a maximum of five minutes. Logs contain no student records. A single worker update with unchanged accounts retains active sessions. Skipped revisions or other external changes can require a new login.

## Verification and release limits

[Persistence tests](../../tests/unit/persistence.test.ts) use real SQL in isolated PGlite and a simulated storage gateway through the Supabase SDK. They exercise legacy conversion, changed-row writes, content deduplication, missing files, public bucket rejection, failed uploads and competing workers. [Cross-module checks](../../tests/unit/cross-phase.ts) check linked-record round trips and result totals.

### Parent delivery simulation in dev.18

Both the default app timer and the separate worker can process a notice without a due report. The timer runs every minute while the preview is running. Each pass simulates at most 50 eligible attempts. A worker checks current enrollment, guardian details, the exact consent grant, channel, topic and source message again. Changed or withdrawn sources show **Suppressed**. Previous simulated successes stay in history. No contact endpoint is called.

To rehearse an outage in a synthetic preview, set `SIET_SIMULATED_UNAVAILABLE_CHANNELS=SMS,WhatsApp` in the private environment of each running worker and restart. Use a verified synthetic guardian and a consenting announcement. Check **Delivery history** for attempts and retry time in IST. Failed channels wait at least one minute, then two minutes. After three failures they enter **Needs review**. Clear the setting and restart before an HOD records a reason to restart a failed delivery. Manual test outcomes remain available for queued records. The attempt history is retained. Success on one channel does not cause a retry on that channel.

Before deployment, verify the live sandbox RPC and bucket policies, reconcile all normalized imports, test real delivery providers separately with authorization and rehearse restoration of database, bucket and key together. If rollback is needed, stop writers and restore a consistent backup to an isolated project. Validate reports and file access there before changing any connection. Do not assume the retained 015 blocks contain later updates.
