# Supabase attendance pilot

Version 2.0.0-dev.34 · Isolated synthetic CSE records only

The existing `supabase-dashboard` mode stays read-only. The optional `supabase-attendance` mode connects the attendance register to the linked database. It requires a verified provider identity, a pinned account and a separate pin for an active CSE grant. Account management, internal assessment editing and the other module editors remain unavailable in linked mode. Production builds disable synthetic sign-in.

## Prepare a private pilot

1. Use a dedicated synthetic project with the [linked workspace](dashboard-integration.md), migrations 015 and 016, a private bucket and an external worker. Take and verify a [backup](capacity-recovery.md) before a writing rehearsal. Use fictional records, synthetic contacts, and a loopback development origin. Keep notice credentials in the separate worker environment.
2. In the private `data/private/sandbox-bindings.json` directory file, keep the verified identifier, account ID, provider subject and email for each participant. Find the intended account and CSE grant in the private synthetic seed or verified export. Compare the immutable account ID, role and grant ID. Never put an export or this binding file in Git.
3. For each participant allowed to use attendance, add one `attendance` object to the existing row. For example, a faculty row can include the following field. Replace the placeholder with that account's existing grant ID.

```json
{"attendance":{"role":"faculty","grantId":"replace-with-existing-grant-id"}}
```

4. The supported roles are `faculty`, `student` and `hod`. Omit the field on other accounts. Switching to a different grant closes access. An HOD must complete MFA. Students need one active CSE student profile in semester three or above. A faculty account needs one active faculty profile with an unambiguous employee identifier.
5. Keep `SIET_STORAGE_MODE=supabase-preview`, `SIET_REPORT_WORKER=external` and the private project settings. Set `SIET_IDENTITY_MODE=supabase-attendance` and run `npm run check:identity-links`. Inspect the counts for attendance pins and invalid links. Resolve mismatches before starting the web process. An empty attendance mapping fails in this mode.
6. Run the [hosted check](provider-validation.md) with the appropriate student, faculty and HOD test accounts. Each must start in the pinned role and have an assigned register. The command checks read access and logout without changing attendance. Student semester access remains independently controlled by `SIET_LINKED_STUDENT_PROGRESS`.
7. Restart the development server after changing bindings or identity mode. A linked session lasts at most five minutes. Synchronize drafts before expiry, switching roles or signing out. The browser discards local copies at the session boundary. Do not rely on a disconnected device for long-term retention.

## Validate a submission

| Actor | Check |
| --- | --- |
| Faculty | Open Attendance from the workspace. Verify the roster against the assigned class. Save an entry while disconnected and reconnect within the session. Confirm one submission after a retry. |
| Student | Verify that the register includes only the student's own marks. Request a correction with a reason and verify that the original entry remains until approval. |
| Independent HOD | Review the pending request, approve or reject with a reason and check the resulting audit history. |
| Other grant or unpinned account | Confirm that the workspace hides Attendance and that direct access is denied. |

A first submission and any permitted faculty correction use the existing time and roster checks. A stale timetable or changed marks require review. The existing approval policy applies after locking. Use the original operation key when the response is lost. The submission and its receipt share a single database revision.

The automated drill uses a fixed academic clock for a scheduled synthetic class. Supabase authentication and authenticator codes use the actual service clock. The drill drops an acknowledgement after the database commits, retries the same draft, checks one persisted submission, then verifies the student request, HOD approval and audit history. It uses the queue logic directly. Run a separate real-device exercise for offline restart, browser storage eviction, accessibility and unreliable networks.

## Disable writes

Pause new entries and reconcile accepted submissions before changing modes. Save needed evidence in private storage. Switch back to `supabase-dashboard` and restart the web process. Verify that direct register access is denied. This preserves submitted records. Restore only into a separate empty recovery project if reconciliation requires it.
