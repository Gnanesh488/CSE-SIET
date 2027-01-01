# Internal marks with Supabase identities

Version 2.0.0-dev.35 · Synthetic CSE data only

Use `supabase-academics` for a private rehearsal of internal assessment entry and approval. The default linked dashboard stays read-only. The older `supabase-attendance` mode ignores assessment permissions. Production sign-in remains disabled.

## Set up access

1. Follow the [linked attendance setup](linked-attendance.md) for a dedicated synthetic workspace with an external worker, private bucket, verified backup and loopback development server. Keep all real records and notice credentials out of the web process.
2. In the private `data/private/sandbox-bindings.json` file, match each provider subject and email to its existing synthetic identifier and immutable account ID. Add an `assessment` field only to authorized rows. The following example shows the field for a faculty member.

```json
{"assessment":{"role":"faculty","grantId":"replace-with-existing-cse-grant-id"}}
```

3. Use the applicable active grant. Faculty need one unambiguous active faculty record. Students need one active student record in semester three or later. An HOD needs MFA. A coordinator needs the exact `assessments:review` responsibility. A different active role or expired grant cannot open the gradebook.
4. For attendance access in the same session, explicitly include the separate `attendance` field on that row. Review existing attendance fields before enabling this mode. Omit them for a marks-only rehearsal. The semester statement has its own `SIET_LINKED_STUDENT_PROGRESS` flag.
5. Set `SIET_IDENTITY_MODE=supabase-academics` and run `npm run check:identity-links`. Confirm at least one assessment grant, zero invalid links and the expected number of attendance grants. Stop on any mismatch. Restart the web process when private bindings change.
6. Run the [hosted identity check](provider-validation.md) with a test account starting in the intended grant and a populated course. Confirm `assessmentRead` and, where applicable, `attendanceRead`. The command checks access and logout without changing the gradebook. For a coordinator whose review grant is secondary, switch responsibilities in the web app and verify access there.

## Rehearse the workflow

| Actor | Expected result |
| --- | --- |
| Assigned faculty | Save a draft in an open component. Check the assigned roster, verify the scores and submit. A stale form must require a refresh. |
| Student | See personal submitted marks immediately, with provisional status until publication. Faculty drafts, staff identities and internal reasons stay hidden. Request a correction with a reason. |
| Independent reviewer | Resolve the request. Resolve missing or pending marks and remaining drafts before locking. Publish the locked component. |
| Student and reviewer | Compare the final calculated score with the semester record and approved scheme example. Check that an authorized reviewer can trace the original entry and decision. |
| Unassigned or unpinned user | Confirm that direct access, imports and downloads respect course and role limits. Check again after switching roles and after session expiry. |

The disposable service test completes four missing entries in a class of twelve, resolves a student request, locks and publishes the component, compares the student's total and verifies persisted audit actions. It uses a fixed teaching date and real service time for authentication. This rehearsal does not validate official VTU formulas or send external marks notifications.

## Stop writes

Pause entry and reconcile saved revisions before reverting to `supabase-dashboard`. Restart, sign in again and verify both registers are inaccessible. Keep submitted records and audit history. Use the [recovery guide](capacity-recovery.md) for a separate empty restore target if necessary.
