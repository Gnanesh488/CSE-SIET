# Dashboard and scheduled reports

Version 2.0.0-dev.28 · Synthetic data only

## Verify the workflow

1. Sign in as a synthetic HOD. In Reports, save a named role summary. Schedule it once for today using My inbox.
2. Open the workspace. The scheduled delivery count links to History. Regenerate the result and compare its reference with the stored report. Manual exports do not increment the scheduled count.
3. Enable independent coordinator review for new HOD distributions. Create a distribution to a different eligible account. Verify that the coordinator assigned to report review gets an approval count and that the author cannot self-approve.
4. Approve the distribution. After the worker completes it, check the recipient's own role. Only that role receives the delivery count. Today's count resets at midnight in India. Historical results remain in History and regeneration checks current access.
5. Save a template with a filter that matches no records and schedule it. Confirm the owner sees the attention link. Stop the retrying schedule and refresh. A worker stop caused by loss of a recipient grant retains its error for the author to investigate.

The workspace reads committed counts. It never starts a job. Refresh after the worker commits or wait for the visible dashboard's next refresh. No report rows, titles, recipient names or job identifiers are added to the workspace. The linked read-only identity preview has no report links. Query parameters select a tab only. Every operation still requires its existing session and report permissions.

## Reproduce the calculation comparison

Run `npm run test:report-dashboard` with Node 24 in a synthetic checkout. The script compares the independently calculated home and preview with the combined result for 53 account and grant combinations across eight roles. It verifies equality first, then alternates measurement order over 200 requests per approach. Each measurement includes JSON serialization.

| Calculation | Total | Median | 95th percentile |
| --- | ---: | ---: | ---: |
| Separate home and role preview | 6,790 ms | 28.32 ms | 89.91 ms |
| One role summary and shared source indexes | 2,277 ms | 9.02 ms | 30.34 ms |

These figures are from one local run with other checks running. They exclude sign-in, persistence, worker processing, network and rendering. The three-second concurrent HTTP target still requires staging validation.

The server uses the same authorized view for the report dashboard and preview within a request. The first render supplies the preview. Editing a selection, a successful action, manual refresh, reconnect, focus or the visible online timer triggers another read. A bulk export validates all selected template identities before generating any output and keeps the selected order and versions. Failed batches discard the workspace draft.
