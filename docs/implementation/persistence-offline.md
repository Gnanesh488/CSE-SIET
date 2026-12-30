# Database and offline preview · 2.0.0-dev.16

Use synthetic CSE records only. The local preview still defaults to its private JSON file. An optional server adapter now persists all current application domains in a dedicated Supabase PostgreSQL sandbox. This work does not authorize real records or enable authentication in a production build.

## Try offline attendance

1. Sign in as faculty on a private device. Open Attendance while online. Select a published class with no previous submission. It must start before the current session expires.
2. Open **Prepare for offline use**. Choose a unique passphrase of at least 12 characters. Save the roster and wait for confirmation. Only one class can be prepared at once. Replacing it leaves existing queued submissions intact.
3. Bookmark **Open offline register** in this browser profile. The path is `/offline-attendance/index.html`. Reopen that bookmark without a connection. Enter the passphrase after class starts, mark every period, then choose **Queue attendance**. Locking or leaving before queuing discards unsaved marks.
4. Reconnect before the earlier of the session expiry or attendance deadline. The queued page returns to Attendance on reconnect. If closed, reopen Attendance online using the original session. Check that the register shows a revision. A local queue confirmation alone does not establish submission.
5. If the timetable, roster, lock or assignment changed, follow the [review procedure](p1-attendance.md). Do not sign out or change roles before synchronization. Sign-in, role change, logout and session expiry can remove local work.

The service worker is scoped to the offline directory. Only the public HTML, script and stylesheet are cached. IndexedDB stores the selected roster and class timing encrypted with a passphrase-derived key. The offline page receives a non-extractable, encryption-only handle for queuing. It never receives the session token, CSRF secret, private reports, marks history or a list of all students. Queuing and consuming the prepared roster share an IndexedDB transaction. Server-side checks still apply on replay.

The original open-page workflow supports regular drafts and corrections. Cold start is limited to first entry for one prepared class. There is no background synchronization when all pages are closed. Browser data eviction, a lost passphrase or a terminated server session can prevent recovery. Offline revocation cannot be instantaneous on a disconnected device. Prepare only on a trusted device. Full-week timetable access, offline teaching diaries and institution-approved shared-device controls remain open.

## Optional Supabase sandbox

For dev.17, read the [linked storage and worker guide](data-files-jobs.md) before configuring a bucket or migrating an existing sandbox.

Use a **dedicated empty test project** controlled by the institution. The service credential is privileged. Keep it in the development server environment and out of source control. This adapter uses the existing synthetic login flow. Do not combine it with Supabase sandbox identity verification.

1. Use Node 24, run `npm ci` and `npm run setup:synthetic` in a clean checkout. Keep the generated credentials private. Stop the app before importing. Inspect the source data to ensure that it contains only synthetic records.
2. Apply the SQL files in `supabase/migrations` in numeric order, including [015](../../supabase/migrations/202612300015_preview_storage.sql) and [016](../../supabase/migrations/202612300016_linked_storage.sql). Use the database owner in the dedicated sandbox. The migration creates private tables and grants execution of the three preview functions only to the server service role and owner.
3. Set the values below in the untracked `.env.local`. Keep the generated loopback origin and development switch unchanged.

| Name | Value |
| --- | --- |
| SIET_STORAGE_MODE | supabase-preview |
| SIET_IDENTITY_MODE | local |
| SIET_SUPABASE_URL | HTTPS project origin ending in .supabase.co with no trailing slash |
| SIET_STORAGE_SERVICE_KEY | Server-side secret or service-role credential for this dedicated project |
| SIET_STORAGE_KEY_HEX | 32 random bytes encoded as 64 hexadecimal characters. Store an independent protected recovery copy. |

4. Run the following in the checkout. Status should initially report revision zero. Seeding refuses to overwrite a populated database. The seed command checks the readback before reporting success.

```sh
node --env-file=.env.local scripts/preview-storage.mjs status
node --env-file=.env.local scripts/preview-storage.mjs seed --synthetic-only
npm run dev
```

5. Confirm that `/api/v1/health` shows `supabase-preview`. Record a synthetic change, restart the server, sign in again and reconcile the change. Sessions, reset tokens, rate-limit counters and unconfirmed import tickets remain process-local. Keep one app instance running.
6. The status command shows the latest revision. To inspect a simulated delivery, use the revision at which it was created. Exports and deliveries are decrypted private files under `data/private/exports`. The commands refuse to overwrite earlier exports. Protect these files and remove them under the approved retention process.

```sh
node --env-file=.env.local scripts/preview-storage.mjs export
node --env-file=.env.local scripts/preview-storage.mjs delivery REVISION
```

## Storage guarantees and recovery

The linked layout writes only changed entity rows, an authenticated manifest and optional delivery data in one transaction. The server serializes mutations, checks the database revision and publishes a staged change after acknowledgement. If the acknowledgement is lost it checks for the exact committed manifest. A competing revision requires a refresh. Server restarts require a new login. Storage failures never switch to the local file automatically.

The standalone JSON backup script reads the local file only. It does not back up the remote database. To return to local preview, stop the app, export the latest remote state, preserve the original private folder, and place the verified export at `data/private/identity-v2.json` in a separate clean local checkout. Configure local mode and reconcile counts, receipts, attachments and totals. The state export excludes the separate delivery log. A complete hosted recovery needs a database backup plus the separately protected encryption key. Rehearse that procedure on an isolated copy.

### Remaining deployment work

Migration 016 adds encrypted entity rows and optional private file references. Migrations 001–014 define the normalized destination. Verified normalized imports, live provider identity, distributed sessions, capacity tests and hosted recovery are outstanding. The current 100-account synthetic limit still applies. Test the provider request size and timeout with representative approved synthetic volumes before any wider use.

[Database tests](../../tests/unit/persistence.test.ts) exercise the SQL functions in isolated PGlite, including stale writers, rollback, encrypted readback, restart, role restrictions, failed credentials updates and lost responses. The HTTP gateway and live provider configuration require a separately provisioned sandbox. [Browser coverage](../../tests/e2e/courses.spec.ts) exercises offline opening, unlock, marking, queue encryption and replay.
