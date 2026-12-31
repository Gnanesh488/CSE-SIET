# Directory capacity, migration and recovery

## Account management

In **Access management**, open the directory. Search by all or part of a name or identifier. Select **Roles ending within 7 days** to find temporary assignments. Each search applies the active role and department restrictions before counting results. The server returns up to 50 accounts per page. Search terms travel in a request body. Selecting an account starts a new edit. Check its identifier before saving.

Input validation allows 12,000 accounts including inactive entries, leaving room for the future 10,000-student target. This is a safety limit. A unit test parses 10,100 entries and checks for duplicate identifiers near the end. New accounts can still be linked in batches of 25. Mentor assignment supports 250 selections. The selection list initially shows 50 rows and can expand without discarding selections.

The process permits 200 simultaneous sessions. Login reserves a slot before asynchronous verification. Successful logins release the shared slot. Up to 12 failed, incomplete or in-flight attempts share a one-minute window. Each recognized account has a separate 12-attempt limit, including successes. These limits are process-local. A shared deployment needs coordinated throttling, session handling and operational tests for peak sign-in traffic.

## Local measurements

Run `npm run test:capacity` in a clean, disposable checkout after `npm ci`. The script refuses an existing private data directory or local environment file. It uses a loopback Next development server on port 3104, generates isolated records, and removes its temporary credentials when it finishes. It takes no external endpoint or user-supplied identities.

The 31 December 2026 run used 1,000 student and 100 staff profiles. It established 199 student sessions and one HOD session in groups of four. Three warm rounds each requested the overview API for 200 signed-in users. The HOD also ran 20 sequential searches for the last account. The script checks the response scopes and reports observed timing.

| Request | Samples | Median | 95th percentile | Maximum | Target |
| --- | ---: | ---: | ---: | ---: | ---: |
| Overview | 600 | 1,465 ms | 2,557 ms | 2,794 ms | 3,000 ms |
| Account search | 20 | 15 ms | 22 ms | 25 ms | 2,000 ms |

These are local HTTP measurements with a populated directory and no course history. Timing excludes sign-in, compilation and browser rendering. Repeat on staging with realistic academic history, attachments, network latency, simultaneous writes, reports and a hosted database. Record cold starts and tail latencies. Assess the attendance, marks and report targets separately.

## Recovery procedure

Use isolated synthetic projects only. The source must use the [linked storage adapter](data-files-jobs.md) with migration 016 and its private bucket if enabled. Supply source settings using the private operator environment described in `.env.example`. Use a separate high-entropy `SIET_BACKUP_PASSPHRASE` of at least 20 characters and keep a recoverable copy in institutional secret storage. Never print or commit secrets.

1. Run `npm run backup:database` from the project root. The command reads a consistent application revision through a new connection, retrieves referenced private files, checks directory and academic links, and writes an authenticated encrypted archive to `backups/database`. A failed operation retries up to three attempts. The final file is published only after disk readback and verification. Archive size is limited to 256 MiB. The tool processes the workspace in memory.
2. Run `npm run verify:database -- FILENAME.siet` using the printed filename. Verification needs the passphrase and a local settings file. It makes no database request. The command reports the source revision, capture time in Unix milliseconds, elapsed time and reconciliation counts. Copy verified archives to private, independent storage. Use a new capture for each scheduled run. The command does not automatically schedule or delete archives.
3. Prepare a separate empty recovery project through migration 016 with a new private bucket. Keep application traffic and job workers off this destination. Set `SIET_RESTORE_URL`, `SIET_RESTORE_SERVICE_KEY`, `SIET_RESTORE_KEY_HEX` and `SIET_RESTORE_BUCKET`. Use an independent 32-byte destination key encoded as 64 hexadecimal characters. The command rejects the original project and initialized workspaces.
4. Run `npm run restore:database -- FILENAME.siet`. The adapter encrypts files and rows for the destination. A revision guard prevents overwriting a competing write. A new connection reads back the entire restored workspace and compares records, attachments and counts. The recovered workspace begins at revision 1. If a write or readback fails, keep that target offline. Inspect any uploaded objects and database state before retrying with another empty target.
5. Check role boundaries, sample transcripts, register history, uploaded documents and scheduled jobs before switching endpoints. Record the time between the incident and the last usable capture, and the time until service validation. Confirm the 24-hour recovery point and four-hour recovery time targets through an institutional rehearsal. Roll back by retaining the original project and switching configuration back only after reconciling any writes.

The archive covers the application workspace including account hashes, MFA setup material, audit entries, saved reports, delivery history within application records, photos and attachments. Protect it like the original database. It excludes process sessions, reset challenges, the separate credential delivery queue, unreferenced objects, external identities, provider configuration, SQL schema and unrelated tables. Reissue outstanding temporary credentials as needed. Retain provider-native database backups separately. No external service is activated by this release.

## Migration checks

The existing seed and linked migration commands now check ownership, enrolments, attendance and assessment links before writing, then compare the full reloaded state and counts. The recovery tests run migrations 015 and 016 in PGlite using a simulated private object store. They exercise source loss, destination key changes, attachment recovery, damaged archives, missing objects, wrong passphrases and nonempty targets. SIET approval, hosted testing, independent review and normalized institutional import reconciliation remain outstanding.
