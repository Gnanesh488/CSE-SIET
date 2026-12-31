# P4 · Department administration

Version 2.0.0-dev.12 extends the synthetic CSE workspace. The [coverage register](p4-coverage.csv) maps the 123 P4 requirements to code and records limits for institutional review. This is a development build. Use sample data, sample contact information and dummy uploads only.

## Getting started

Follow [identity setup](p1-identity.md), [record linking](p1-integration.md) and the [academic services walkthrough](p2-academic-services.md). Use separate browser profiles for the HOD, student and staff accounts. From the workspace, select **Department administration**. The service navigation also includes academic and student services. The available tabs and actions depend on the active role. Switch roles in the workspace.

The HOD can assign an additional responsibility under account management. Select the role, select the corresponding activity below, specify an expiry in IST and supply a reason. A grant change ends the affected account's sessions. Sign in again and select the relevant responsibility. Multiple office or coordinator grants have different role labels when needed. Remove a single grant to withdraw that permission.

| Active role | Responsibility | Access |
| --- | --- | --- |
| CSE HOD | Department | Oversight, approvals, calendar, laboratory assignment, budget allocation, templates and revocation |
| Office | `budget:manage` | Financial records, requests, orders and invoices |
| Office | `inventory:manage` | Department inventory, transfers and stock checks |
| Office | `documents:manage` | Document preparation, office checks and permitted issued letters |
| Coordinator or office | `notices:publish` | Circular distribution |
| Coordinator or office | `meetings:manage` | Meeting scheduling |
| Coordinator or office | `calendar:manage` | Department calendar entries |
| Faculty or lab | HOD assignment in Labs & inventory | Only the assigned laboratories |
| Students | Active linked CSE profile | Addressed circulars, calendar, shared documents and personal requests |
| Super Admin alone | Institution | No access to these service records |

Working records remain in the local synthetic store. The development server checks access on each action and file request. Refresh after a concurrent edit. Report search filters visible rows. **Print / PDF** uses the browser print dialog. **Excel · all** includes all permitted rows for the service regardless of search. Keep local reports private.

## Meetings and tasks

1. Schedule a future meeting. Include the agenda, venue, invitees, minutes recorder and optional attachments. The organizer and recorder join the invitation list. Conflicting venues and invitee times block scheduling.
2. At the meeting start, the recorder or HOD can record attendance and minutes. The HOD reviews the draft. A rejection allows revision and retains the decision history. Invitees can read approved minutes.
3. From Department tasks, assign the action and link the approved meeting. Select one or more owners, priority and deadline. Weekly and monthly recurrence creates up to 52 occurrences and 250 individual tasks per submission. A month-end deadline moves to the last valid day if needed.
4. The assignee can record progress, explain a blocker and submit evidence. The HOD reviews completion or requests changes. Reassign open work before submission. Review pending and overdue counts in the workspace.

## Circulars and academic calendar

Publish immediately or choose a release time and expiry in IST. Use a reference for an institution relay. Select all recipients, a role or a student semester and section. Distribution records the matching audience at scheduling. Use a student account to acknowledge an urgent sample notice. The publisher sees the read time only after explicit acknowledgement. The archive retains expired material. Distribution is local to CSE. No email, SMS or WhatsApp message is sent.

Choose a report date to view that month's working days. Configure the week, holidays and special working days through P1 academic year approval. The calendar displays published examination dates, relevant assignment deadlines, club events, invited meetings and additional milestones. Department dates supplement the source timetable. Edit source records in their own services. Reminders are calculated when the workspace loads.

## Labs and inventory

Create a lab under the HOD role using the same room ID as the published timetable. Assign active faculty or lab accounts. Compare scheduled sessions with utilization entered by staff. Record safety documentation, consumables, equipment and license terms. Never store software keys. Quantities are whole units. The reorder alert starts at or below the threshold. Expiry reminders include the next 30 days.

Issue an available asset to a staff account with a due date. Record a fault and return it. An unresolved fault blocks another issue until service is recorded. Use physical verification to record missing or mismatched assets. The HOD or inventory office can transfer a returned item. Access follows its current location. Staff propose disposal and a different HOD account approves it. The register keeps the asset history.

## Finance

The sample financial year runs from 1 April to 31 March. The HOD sets the annual ceiling and allocates categories. An authorized office user registers the vendor, attaches the quotation and submits the request. Select Laboratory, Event or Department and include the reference. The HOD approves the request. Available funds are checked again at approval.

Record the purchase order, then submit one final invoice for independent approval. Reusing a vendor invoice number, exceeding the order value or exceeding the category balance blocks submission. All arithmetic uses integer paise. For example, reserving INR 60.05 from INR 100.10 leaves INR 40.05. Approving a final bill of INR 50.05 releases the unused INR 10.00 and leaves INR 50.05 available. The HOD can cancel an unused commitment when no bill awaits approval. No funds are transferred.

## Documents and certificates

Upload a document with its category, academic year, confidentiality level and summary. The HOD reviews each version. Readers retain access to earlier approved versions while the next version is under review. Confidential repository items stay with their authorized uploader and the HOD. Text, PNG and JPEG files support preview. Other supported files are downloads.

The HOD configures the sample letterhead, signatory label, seal reference and issuance rules. A student or linked faculty member requests a document. The HOD checks the wording and approves or rejects the request. Recommendation letters bypass routine office access. For bulk participation and achievement certificates, select verified recipients and enter the authorization reference. Automatic categories issue on subsequent P3 achievement verification or event attendance certification. Existing P3 records are not automatically reissued.

Download the certificate from Issued documents. The generated sample includes a unique number, verification ID and QR code. If a name uses characters outside the PDF font, the download is a printable UTF-8 HTML file to preserve spelling. Open it locally and choose Print to PDF. Use the same installation's `/verify` page to check the ID. A localhost QR link works on the server computer only. The lookup shows the number, type, date and status. It does not prove that the contents of a presented copy are authentic. Revocation blocks further downloads and updates the status. It cannot remove copies already saved.

## Verification and release gates

Run `npm run check` and `npm run test:identity` with Chromium in a disposable checkout. The [administration tests](../../tests/unit/administration.ts) exercise role isolation, reviews, conflict checks, financial arithmetic, stock and loan safeguards, PDF generation, revocation and P3 issuance. The [browser test](../../tests/e2e/courses.spec.ts) includes the HOD and mobile student circular workflow.

The [database migration](../../supabase/migrations/202612300012_administration.sql) prepares private append-only tables and verification history. Hosted persistence and object storage remain pending. Confirm institutional rules for approvals, retention, financial reconciliation, room transfers, record access, numbering and official signing. Live delivery, secure public verification, operational monitoring, real-data permission and user acceptance remain production gates.
