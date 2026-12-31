# P1.7 · Attendance and offline synchronization

Use synthetic data in the local preview. Start with the [timetable walkthrough](p1-timetable.md). Publish a session for an active teaching duty with enrolled students. Set the date and time in India time. Use different browser profiles or private windows for the faculty, student and HOD accounts.

## Mark a session

1. Open **Attendance** from the workspace while online. The register lists published sessions and flags missing and overdue entries. Select the correct date, class and lab group. A current substitute gets the teaching duty on the covered date. The HOD can review departmental records. Students see their own periods. Other roles have no register access.
2. At the start of a class, select **Mark all present** and change exceptions or mark each period individually. Submit only after the selected block has been conducted. For a lab spanning two periods, a student who leaves after the first receives P and A. A blank cell prevents submission. Cancelled sessions cannot be marked.
3. For Excel entry, download the session template. Keep USN and session version intact. Enter P or A in each period column. Import one visible worksheet with up to 250 students and a file size up to 512 KiB. Review the preview before submitting. Import rejects formulas, repeated or unknown students, missing marks and old templates.
4. Submit to make the record available immediately. Other open pages refresh every minute or on **Refresh and sync**. The roster, periods and scheme are captured on first submission. A replacement timetable cannot remove or change the recorded period boundaries.

## Test offline and retry

1. Open the relevant session online in a secure browser context with Web Crypto and IndexedDB. Localhost and the loopback preview are suitable. Keep the page open. Turn off the network and mark attendance.
2. **Save local draft** preserves incomplete work for explicit review. **Queue for sync** schedules a complete register for submission. Requests and approval decisions require a live connection. A local item never counts towards a student's percentage.
3. Restore connectivity. Queued items replay on reconnection, on reopening the page online within the same session, every minute while open or on manual sync. Each item has a separate outcome. The server checks the authenticated account and grant, teaching duty, roster, publication version, existing revision and original deadline. It recognizes the same operation after a lost acknowledgement. Reusing the key with different content fails.
4. Review held changes against current marks. If the timetable, roster or marks changed, re-enter the intended values on the refreshed sheet, or discard the local copy. A locked submission needs an HOD request. An unavailable class must be resolved by the department. Discarding a local item never deletes a submitted revision.

For a submitted class, select **Include this submitted class for a correction draft** during preparation. The offline register leaves every period at **No change**. Select the affected periods and enter a reason. Choose **Transfer correction for review**. For an unsubmitted class past its deadline, choose **Transfer draft for review**. Both paths keep the official record unchanged until online review.

In Attendance choose **Review draft**. Check the class, periods and current marks. If the version is unchanged, the correction preview fills untouched periods from the current online register. If the version changed, compare and re-enter any intended changes. Submit an unlocked edit or request HOD review for a locked register. If a protected item cannot be opened, keep it until the department has reconciled the record. Other submissions can still sync.

The browser encrypts drafts with AES-GCM and a key derived from a random, rotating session secret. IndexedDB contains ciphertext, a random identifier, nonce and expiry. Faculty may also [prepare a week and reopen it offline](persistence-offline.md) using the separate bookmarked register. Only its public page assets enter the service worker cache. The preview session lasts at most eight hours or until the active grant expires. Sync before closing the page, signing out, signing in again or switching roles. These account changes clear the queue in this browser. Expired items are cleared on active-page expiry or on the next access. Closing the tab stops background retries. A compromised device or browser cannot be made safe by this feature.

## Correct actuals and review credit

The synthetic first-entry deadline is 24 hours after the scheduled end, pending institutional confirmation. Direct faculty corrections require a reason and close exactly 24 hours after first submission. Corrections never extend this window. A missed first entry needs HOD approval and stays locked. Students can request changes only to themselves. An independent HOD reviews requests under **Requests**. The record keeps prior revisions. Another revision supersedes outstanding requests for that session. Review the new record before resubmitting.

Under a scheme allowing separate adjustments, faculty can select **Request a separate attendance adjustment**. Cite the authorization reference without medical or private details. Only HOD approval changes credited periods. The actual absence and its history remain intact. A correction to the actual mark removes the adjustment for the changed period. For approved leave or OD, start the credit request from [Leave & OD](p2-academic-services.md#leave-and-od) so that the system can associate the selected periods with that application. Direct adjustments stay independent. The Requests tab can filter by status and type. For older requests without a saved baseline the register may show just the proposed marks.

## Read the reports

Choose **Reports** for day, week, month, custom range or all dates. Filter by offering and student. The summary shows conducted, present, absent, unmarked and scheduled future periods. The absence list uses actual records. Download Excel or use the browser print dialog to save PDF. A faculty report covers only sessions visible to that teacher. Use the departmental or individual view for the full subject.

Calculations use the stored scheme threshold and comparison before rounding. Only submitted periods count. No conducted periods gives no percentage. The estimate shows consecutive attended periods needed to reach the threshold and the permitted absences across future published periods in the filter. An unreachable target has no allowance. These figures depend on scheduling and complete submissions. They are not official eligibility decisions.

## Verification and boundaries

Run `npm run check` and, in a disposable checkout with Chromium installed, `npm run test:identity`. The browser scenario uses separate roles, disconnects faculty, verifies encrypted queue storage, loses a server acknowledgement, retries and tests a student discrepancy with HOD approval.

Migration 007 adds four private append-only tables with tenant references and forced row-level security. The preview uses the local synthetic store. Production database writes, institutional deadline and device-policy approval, verified guardian notifications, leave and OD integration, mentor assignments and scheduled report distribution remain separate dependencies. Do not load institutional records.
