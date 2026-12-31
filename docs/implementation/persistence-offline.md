# Database and offline preview · 2.0.0-dev.25

Use synthetic CSE records only. The local preview still defaults to its private JSON file. An optional server adapter now persists all current application domains in a dedicated Supabase PostgreSQL sandbox. This work does not authorize real records or enable authentication in a production build.

## Try offline attendance

1. On a private device, sign in online as faculty or a student. In **Attendance → Register** select a published class in the week you want. Student accounts start on the Reports tab.
2. Open **Prepare for offline use**, enter a unique passphrase of at least 12 characters, and save. Bookmark **Open offline register** in the same browser profile. The snapshot covers that Monday through Sunday for the signed-in account. A student receives a read-only schedule. Faculty can mark only available, unsubmitted classes that start before session expiry and have no pending submission. Replacing the week discards unqueued drafts after confirmation. Queued submissions and transferred diary drafts remain.
3. Offline, open `/offline-attendance/index.html` and unlock. Check the snapshot time and select the class. Marking opens at the scheduled start. Mark each period and optionally enter hours and topics. Wait for **Draft saved** after edits or use **Save draft** before switching classes, locking or closing. This keeps partial marks and notes on the device. Unsaved changes can be lost. If another tab saves first, unlock again to review its changes.
4. Choose **Queue attendance** once all periods are marked. Unlock again to work on another class. Reconnect before the earlier of the session expiry or attendance deadline. The locked page returns to Attendance on reconnect after queuing. Otherwise reopen Attendance using the original session and choose **Refresh and sync**. Verify a server revision for each class. A local confirmation only means that the queue was saved.
5. If the timetable, roster, lock or assignment changed, follow the [review procedure](p1-attendance.md). Never sign out or switch roles while work is pending.
6. For transferred notes, open **Lesson plans & diary** before the session ends. Choose an approved topic for the matching conducted class, review the text and hours, and confirm. The server validates the class and remaining hours. Notes stay local until confirmation. If no topic appears, verify attendance and lesson approval, then refresh. Use **Discard diary draft** to remove obsolete notes.

Only public HTML, JavaScript and CSS are cached under the offline directory. IndexedDB holds the encrypted week with passphrase protection and a separate session-bound encryption handle. Every save uses a fresh IV and checks the current revision. Queueing atomically removes roster and partial marks for that class from the snapshot, writes a sealed attendance operation and optionally writes a sealed diary draft. The offline page never gets the session token, CSRF secret or marks history. A queued status on the snapshot is historical. Check the online register for the final outcome.

Faculty can opt in to prepare a correction for the selected submitted class. Only proposed changes are entered offline. Transfer them to the connected register for review before the session expires. Reopening the locked offline page shows the local count. Reconnecting while locked returns to Attendance when items are pending. There is no sync with all pages closed. Snapshots do not update in flight. Sign-in, role changes, logout, timeouts, storage eviction or a lost passphrase may prevent recovery. Offline revocation cannot be instantaneous. Device policy, cross-browser testing and recovery rehearsals remain open.

## Optional Supabase sandbox

For dev.17, read the [linked storage and worker guide](data-files-jobs.md) before configuring a bucket or migrating an existing sandbox.

Use a **dedicated empty test project** controlled by the institution. The service credential is privileged. Keep it in the development server environment and out of source control. This adapter uses the existing synthetic login flow. Keep local identity during initialization. For the optional read-only mode after migration see [linked dashboard setup](dashboard-integration.md#connect-sandbox-identity-to-the-linked-workspace).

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

Migration 016 adds encrypted entity rows and optional private file references. Migrations 001–014 define the normalized destination. Verified normalized imports, live provider identity, distributed sessions, capacity tests and hosted recovery are outstanding. The [capacity and recovery guide](capacity-recovery.md) records local measurements and the 12,000-account input ceiling. Test the provider request size and timeout with representative approved synthetic volumes before any wider use.

[Database tests](../../tests/unit/persistence.test.ts) exercise the SQL functions in isolated PGlite, including stale writers, rollback, encrypted readback, restart, role restrictions, failed credentials updates and lost responses. The HTTP gateway and live provider configuration require a separately provisioned sandbox. [Browser coverage](../../tests/e2e/courses.spec.ts) exercises offline opening, unlock, marking, queue encryption and replay.
