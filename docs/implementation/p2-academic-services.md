# P2 · Academic services

Use synthetic data only. This is an integrated development build for CSE. Follow [identity setup](p1-identity.md) and [P1 integration](p1-integration.md). Create linked, active faculty and student profiles, a scheme and a class with enrolled students. Publish its timetable. Use separate browser profiles to compare roles.

Open **Workspace → Academic services**. Choose a service, expand an action group, fill in the form and confirm. The search box filters actions and records. **Excel · all** exports every visible table in the selected service, independent of search. **Print / PDF** prints the filtered tables. All dates and deadlines use India time. Use Refresh after another user acts. If an update is rejected as stale, reload and review the changed data before submitting.

| Active role | Scope |
| --- | --- |
| CSE HOD | Department oversight, approvals, release of results, delegation and test outbox |
| Faculty | Current teaching allocation and lab groups, individual invigilation and cover duties, own leave, explicitly delegated applications |
| Student | Own progress and submissions, enrolled resources, class discussion, leave and family preferences |
| Mentor | Leave verification for assigned mentees and decisions within the configured limit |
| Coordinator | One responsibility per active grant. Use `exams:manage` for exam scheduling, `timetable:prepare` for workload planning or `parents:verify` for contact verification |
| Other contexts | No access through this service. An admin account alone has no academic privileges |

## Exams and results

1. Create a future exam for an enrolled class. Set the room, capacity, invigilator and times. Add a synthetic question paper if required. Its attachment is restricted to the HOD and exam managers. Verify the roster before publishing. The system checks room, student, invigilator, timetable and approved leave conflicts. Students see only their seat. The invigilator or manager can mark attendance from the start time. The HOD can cancel an exam before attendance is recorded.
2. Review attendance and IA eligibility. The preview flags incomplete records and shortages. The university's final eligibility decision remains external. Publish all IA components before entering SEE marks. The HOD can enter marks or load one worksheet with the exact columns `USN` and `SEE`. Review the parsed rows. A duplicate or invalid row rejects the entire batch. Provide the verification reference.
3. Inspect drafts and publish individual results. Corrections use revaluation or supplementary attempts with a source reference. A revaluation replaces the last attempt in the calculation, while the register retains earlier entries. The scheme determines the best or latest attempt. Subject minima and grade bands determine the result. A subsequently changed IA score is flagged for reconciliation.
4. Review active and cleared backlogs, batch and faculty summaries. SGPA and CGPA use unrounded credit-weighted sums over enrolled courses in the same scheme. Unresolved results block calculation unless a scheme permits an explicitly reviewed GPA exclusion. See [GPA calculations and approvals](academic-calculations.md). The preview cannot identify a missing enrolment or certify a complete transcript. It assumes zero grade points for failures. Verify institutional rules for exceptions, repeat attempts, failed credits, transfers and exclusions before any official use.

## Workload and substitution

Choose a week using the date control. Published class times determine lecture, tutorial and practical hours. A submitted attendance register counts as a taught class. Cover hours are already included in teaching hours. Invigilation uses the scheduled duration. The HOD can set workload ranges by designation and add administration, mentoring, guidance and other exam duties. Avoid entering an invigilation twice. Free periods are derived from the published grid and known blocks.

Choose a candidate from the ranked list. Expertise uses the same subject allocation or a specialization matching the title. Lower hours break ties. A regular request needs acceptance followed by HOD approval. An HOD emergency request can skip acceptance and still requires a decision. One request covers all periods of a duty on the selected day. Use separate requests for unrelated duties. Confirm the substitute sees the relevant register. The original timetable and request history remain available. P1 allocation proposals remain a separate planning workflow.

## Coursework and resources

- Publish or schedule material by class, lab and module. Revise a resource to create a new version. Previously released versions remain available until the series is archived. Share with co-teachers or reuse your own resources. Text and images support inline preview. Office documents and PDFs use authenticated download. Use HTTPS links for external media.
- Set instructions, maximum, rubric and deadline. For a group task, enter one team per line with comma-separated USNs. Include each enrolled student exactly once. Teams share submissions and receive individual grades. Digital lab records use the lab record assignment type.
- Students may submit text and up to three attachments. The server rejects online submissions at or after the deadline. Physical submissions follow the same cutoff. Faculty can record an on-time receipt later. Older receipts flagged late remain visible. Submitted versions and receipts remain visible. Compare text overlap only as a prompt for human review. No external plagiarism service or automated misconduct decision is used.
- To update IA during marking, create an open Assignment or Lab record component first. Select it when creating the task. The type, roster, maximum and deadline must fit. Use individual or group work for Assignment and lab work for Lab record. Individual or bulk grading follows P1 locks and validation. Drafts and pending disputes must be resolved in the IA register before grading. Feedback appears immediately after saving.
- Practice questions use `Question | First choice | Second choice | A` or the same format ending in B. Solutions stay server-side. Students can ask class or private questions and give feedback. Only class discussions can become FAQs.

### Review submissions and corrected marks

1. From **Assignment overview**, students can filter by submission status, submit work and use **Show records** to find instructions, receipts and feedback. A group shares the submitted version. Scores and feedback stay individual.
2. Faculty use **To evaluate** to see assignments with outstanding evaluations. Counts represent students. A group of three with one evaluated member has two evaluations left. Use the individual action or enter only changed marks in bulk. Resolve IA drafts and disputes first.
3. If an independent reviewer changes a linked score, the latest submitted IA entry becomes the current coursework mark. **Review IA feedback** lets the assigned teacher return comments or an evaluated file against that mark. It preserves the IA revision and publication stage. Use the IA register to request any further change.
4. **Reports → Submission register** lists receipts, evaluation status and current marks for the active role. **Assignment performance** counts submissions and missing work and shows the mean of current numeric scores for submitted work. Zero counts. Absent, exempted and pending entries stay out of the mean. The display rounds once to two decimals, half up. Review counts may include already scored work awaiting feedback.
5. New evaluations retain the submission receipt and IA revision number. For older feedback without a revision, the application compares numeric values. It cannot distinguish two historical revisions with the same score or reconstruct an unrecorded receipt link.

## Syllabus and teaching diary

Faculty propose topics with module, outcome code, teaching part, planned hours and deadline. A different HOD approves the plan. A revision takes effect after approval. Choose a conducted class with submitted attendance to log topics and time spent. Total recorded hours for that class cannot exceed its scheduled duration. Completion uses hours taught up to each approved topic's planned hours divided by total approved hours. Delayed topics stay visible.

## Leave and OD

Set annual faculty categories and balances as HOD. The preview counts inclusive calendar days within one year. Split a cross-year request. Arrange cover or reschedule duties before approving faculty leave. Review approved absences by month. Cancellation requires HOD review and preserves the prior decision.

Mentors verify student requests. The HOD sets a per-application day limit or delegates a particular roster to its teacher with an expiry date. Zero disables delegation. A delegated teacher sees the minimum details for verified pending requests. The HOD retains a direct decision path. Approved absence does not rewrite actual attendance. Use the following process for schemes that allow separate attendance adjustments.

1. The teacher records actual marks in **Attendance**. Open **Leave & OD** to compare actual and adjusted periods. The assigned teacher sees class details without the student's reason or attachments.
2. Select **Request attendance credit**, choose one or more absent periods and enter a verification reference without personal information. The credit stays pending until an independent HOD approves it.
3. Open **Pending attendance requests** and filter by **Leave / OD**. Review the student, class, changes and reference. Before applying the credit, the server checks the current register and the approved application again.
4. The applicant may request cancellation. Until approval the application remains in force. The HOD sees the number of linked periods and pending credits. Rejection leaves them intact. Approval closes pending linked requests and withdraws linked credits in a new revision. Any other open requests for a revised register must be resubmitted. Refresh after a conflict.

For example, if one absence has a separate manual credit and a second has a linked OD credit, cancellation restores the second absence to the adjusted total. Actual attendance remains zero out of two. Adjusted attendance falls from two out of two to one out of two.

**Older records** have no reliable application link. Review those credits manually, including pending requests from before dev.21. Direct adjustments made in Attendance are also independent. Confirm the cancellation policy with the institution before use with official records.

## Parent communication

Use a fictitious guardian name and number in the protected student profile. Verify the number independently, document the consent reference, select topics, language preference and channels. Test email addresses must end in `@example.invalid`. Preferences govern absence and shortage messages, published IA and university results, leave decisions and announcements. A progress summary adds authorized attendance and published IA information for the selected student.

The outbox creates at most one absence alert per student, day and channel. It records the first absence as data arrives. Use the HOD delivery simulator to record failures and retry up to three attempts. A changed number or withdrawn consent suppresses pending deliveries. No external email, SMS, WhatsApp or push is sent. Provider verification, translations, real delivery receipts, autonomous retries and production consent policies require institutional setup.

## Testing and operations

Run `npm run check` and then `npm run test:identity` in a clean disposable checkout with Chromium installed. The browser scenario uses generated identities to verify material publication, mobile download, OD approval and Excel export. Tests in `tests/unit/campus.ts` run with the shared course fixtures in `tests/unit/courses.test.ts`. They exercise role boundaries, quarantine of drafts, attempt calculations, grade integration, consent, delegation, schedule conflicts and duplicate requests. Review [the P2 requirements crosswalk](p2-coverage.csv) alongside the original requirements register.

The server reconstructs authorized actions for every write. It rejects stale submissions and changed replays of an existing operation key. A single-process synthetic state snapshot stores the service history and private attachments. The [P1 encrypted backup procedure](p1-integration.md) includes this state. Uploads are limited to 512 KiB each. Migration 010 defines private event and receipt tables with forced row-level security and append-only triggers. Hosted persistence and private object storage remain pending. Production requires malware scanning, retention policies, approved report formats, provider contracts, security and accessibility review, performance validation and SIET acceptance.
