# P1.8 · Internal assessments

This is a synthetic preview for CSE. Follow the [subjects and teaching walkthrough](p1-courses.md) to approve a course offering, assign teaching duties and enrol students. The register uses that offering's approved scheme edition and subject IA maximum and minimum. University exams, grade points, external messaging, assignment synchronization and verified mentor access are separate dependencies.

## Set up a class

1. Sign in as the CSE HOD or as a CSE coordinator granted the exact scope `assessments:review`. Open **Internal assessments**. Choose the academic year, subject, semester and section using the class selector.
2. Check the scheme method, count and rounding. Give each component a unique name, type, maximum and first submission deadline within the teaching term. Use L for lecture, T for tutorial or P for practical as available. The teaching duty determines whose register receives the marks. Choose P for a lab group assessment.
3. Check the order against the scheme weights, then save. The plan is fixed for this offering. A locked or published component closes further enrolment into the offering to protect the final register.
4. Access follows the selected grant. A coordinator for scheduling or course planning does not receive assessment review access. A reviewer who entered marks as faculty cannot finalize their own work.

## Enter marks

1. Use the assigned faculty account in the active teaching term. Select **Marks register** and the assessment. The current teaching duty, including any active cover, determines the accessible students. A lab instructor sees only assigned lab groups.
2. Enter scores or select Absent, Pending or Exempted. Zero is a score. A blank is unmarked. Save a partial draft to resume later. Discarding a draft leaves submitted history intact. Drafts are visible to authorized evaluators only.
3. Alternatively, download the component Excel template. Use literal values, one visible worksheet, unique USNs, up to 250 rows and 512 KiB. Leave the version column unchanged. Use Regular, Makeup or Improvement for the attempt. A makeup replaces an absence. An improvement must exceed the preceding numeric mark. Review imported values in the grid before submission.
4. Enter a reason and verify changed entries. **Submit marks** makes submitted marks immediately available to each student on their own page. Refresh an already open page using **Reload**. Reloading or changing selection discards unsaved input.
5. Check **Deadlines and pending entries**. Deadlines use India time through the selected date. Each submitted entry has its own 48-hour editing period beginning with the first submission. An edit does not reset it. An early lock closes the window. A first entry approved after its deadline has no new direct-edit period.

## Verify and correct

The HOD or designated reviewer checks the component. Resolve missing, pending and draft entries and outstanding requests. Enter a reason and choose **Approve and lock**. A separate decision publishes the locked component. The total remains provisional until all components are locked. Publication of the total requires all components to be published.

A student can request a correction to their own submitted entry. Assigned faculty can request corrections or late first entry. Select the student, specify the proposed value and give a reason. An independent reviewer approves or rejects the request with a decision reason. A direct correction supersedes a pending request for that entry. Approval appends a revision, preserves the lock or publication stage and recalculates the current total. Earlier values remain in the history. A changed register invalidates stale forms and Excel templates.

## Check the calculation

Each score is divided by its own maximum. Average and weighted rules combine those normalized scores. Best-of-N ranks normalized scores before taking the required number. The subject maximum rescales the result. The calculator uses integer fractions and applies the selected rounding rule only at the end. The rounded result is capped at the subject maximum and compared against the IA minimum.

For the synthetic integrated subject, marks 40, 30 and 20 out of 50 with weights 40%, 30% and 30% give 31 out of 50. Changing the first score to 45 gives 33. Zero and absence both contribute zero, with separate recorded statuses. Pending and unmarked values block the total. The preview excludes exemptions and rescales remaining weights. An all-exempt register or insufficient best-of-N count has no total. These examples and attempt policies require institutional validation before real use.

## Reports and checks

**Results and reports** shows visible students, component marks, changes between adjacent numeric percentages, totals and IA eligibility. Filter absent, incomplete or below-minimum students. Staff statistics use only complete results within the active role's scope. An instructor assigned only one part of a course may see incomplete totals. The departmental reviewer and enrolled student can see all applicable parts. Excel exports cover the selected class or all accessible subjects. The on-screen filter applies to the printable view. Use the browser print dialog for PDF. The Excel export is a departmental preview, pending an approved university submission template.

Migration 008 defines private component, revision and review tables. The local application still uses the single-process synthetic store. Only authorized institutional data may be used after production approval. Parent notifications, mentor reports, official university formats and verified scheme rules remain outside this preview.

Run `npm run check` and run `npm run test:identity` in a clean disposable checkout with Chromium. The integrated browser test exercises configuration, private drafts, submission, student visibility, locking, publication, discrepancy review, corrected totals and export.
