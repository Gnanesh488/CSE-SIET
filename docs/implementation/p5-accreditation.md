# P5 · Outcomes, accreditation and academic review

Version 2.0.0-dev.13 uses synthetic CSE records. Start with the setup in the [README](../../README.md). The [coverage register](p5-coverage.csv) links all 130 P5 requirements to the implementation and records limitations. This preview has no authority to issue accreditation results or submit institutional data.

## Access

Open **Workspace → Accreditation and outcomes**. Students use **Outcomes and surveys**. Select an active role before opening a service. The API recalculates access and form availability on each request.

| Role or CSE coordinator scope | Responsibilities |
| --- | --- |
| HOD | Review methods and mappings, verify results, assign criteria, approve evidence and contributions, sign off audits and track actions |
| Faculty | Work on currently assigned courses and visible batches, supply attachments, submit professional work and respond to assigned actions |
| Student | See enrolled courses and own published CO performance, answer eligible questions |
| `obe:manage` | Prepare scheme methods and surveys, inspect aggregate attainment and assign improvements |
| `nba:coordinate`, `naac:coordinate` | Work on checklists assigned to the active grant, collect evidence and prepare contributions |
| `audit:manage` | Configure course checklists, record findings, review annual summaries and follow up on improvements |

The admin role alone provides no P5 access. Grant each responsibility separately. The HOD can reassign an open checklist when a coordinator changes. Use separate preparer and reviewer accounts during evaluation. The preview lets an HOD both prepare and approve a method, mapping or captured summary. Faculty contribution verification and report review enforce a different account.

## Worked example for outcomes

1. Approve a scheme, year, course, section and allocation. Define the program with departmental vision, mission and one numbered definition per line. Examples include `PEO1: Apply engineering knowledge`, `PO1: Apply concepts` and `PSO1: Build software`. Link `PEO1,PO1,3`. The HOD approves the method.
2. Use a threshold of 50%, a target of 60%, level cutoffs of 40, 60 and 80, a maximum mapping strength of 3 and 100% direct weight. These are example settings. SIET must approve its own rules.
3. For a two-outcome course, retain the subject's CO codes and select Bloom levels. On separate lines map `CO1,PO1,3`, `CO2,PO1,1` and `CO2,PSO1,2`. Map assessment items such as `CO1,IA question,Q1,10` and `CO2,Lab experiment,L1,20`. Have the HOD review before entering marks.
4. Give two students 8 and 4 out of 10 on Q1 and 16 and 10 out of 20 on L1. The proportions reaching the threshold are 50% and 100%. CO1 falls short by 10 percentage points. After locking, PO1 is (3 × 50 + 1 × 100) / 4 = 62.5%. PSO1 is 100%.
5. The HOD can reopen a publication with a reason. The previous result remains in use until a new verification and lock. Earlier versions remain in history. Assign an improvement for a gap, collect the faculty response and review effectiveness.

### Calculations and evidence

- Enter question, assignment, quiz or experiment scores as `USN,score`. Use `Absent` for zero credit and `Exempted` to exclude an item. Missing values block approval. A student exempt from every item is excluded from that outcome. Each CO needs an eligible student.
- For whole published components use `CO1,Component,Assignment total,1` with a one-based number. For the effective published university score use `CO2,SEE,Final,total`. Enter question breakdowns only where available. Review manual entries for overlap with totals. The software cannot infer whether manually named items represent the same work.
- Each student's direct percentage uses the sum of marks divided by the sum of included maxima. Class mean averages individual percentages. Threshold mode counts the percentage of eligible students meeting the cutoff. Calculations retain precision until display.
- Course-end and program-exit surveys run in the enrolled course. Program-exit eligibility needs coordinator review. External alumni and employer surveys use uploaded de-identified evidence and rating counts collected separately. Each question maps to one CO and flows to the mapped POs and PSOs.
- Normalize the mean rating by the scale maximum, then average the closed question percentages for each CO. A direct score of 50% and indirect score of 80% at 80% direct weight yield 56%. No automatic weight redistribution occurs when required data is missing.
- Anonymous totals require at least five responses. Participation markers prevent repeat votes. Identified responses are visible to the HOD after closing and omitted from spreadsheet and print views. The HOD can exclude incomplete questions with a reason. Review anonymity, storage, backups and access to logs before collecting real responses.
- Annual PO and PSO comparisons use locked sections within the same method version. Check section coverage before interpreting a partial year. A new method applies to new proposals. Approved plans retain their method and mapping.

## NBA and NAAC

1. Choose the approved year and enter the framework edition, criterion, metric, report type, evidence items, due date and coordinator. SIET supplies the checklist. NBA uses SAR. NAAC supports departmental AQAR and SSR contributions.
2. Capture a dated summary from the academic, staffing, placements, activity, governance or other available registers, or upload a reviewed source file. Budget summaries are restricted to the HOD. A coordinator sees the assigned checklist and relevant year summaries. Verify actual uploads for sensitive contents before attaching them.
3. Review each item independently. Return incomplete evidence for resubmission. Once all items pass, the assigned coordinator prepares the narrative and references for HOD review. Readiness is verified items divided by required items. Publication is tracked separately.
4. Compare years and review missing items in the dashboard. Reminders appear inside the app. Reconcile the local summaries against institutional definitions before using any values externally.

Teaching staff counts use allocated faculty. Continuity uses overlap with the prior teaching roster. Student counts use distinct enrolled students. Success requires passes in all enrolled courses and complete published results. Admissions use the starting calendar year and placements use recording dates. Cross-check official admission dates, cohort exclusions, faculty service periods, fiscal periods, outreach categories and university reporting templates independently.

## Faculty development and audits

Faculty choose a year and category, provide supporting details and upload evidence. A research grant requires a positive INR amount. The HOD verifies submissions and reviews annual totals. Duplicate DOI checks apply within the submitting account.

Course files consolidate syllabus, outcomes, approved topics, teaching diary and register counts. Open the original registers to verify completeness. Customize the checklist to require additional evidence, then have faculty attach it for HOD review. Open an internal or external audit, record a result for every item, assign findings to faculty and confirm the action taken before final sign-off.

Use **Excel · all** for authorized tables, including any individual marks visible to that role. **Print / PDF** uses the browser's print dialog. **Evidence ZIP** appears when verified files exist. It includes approved attachments, a manifest and selected summary tables. The limit is 48 MiB before compression. A reviewer must check uploaded file contents for personal information. There is no automatic document redaction.

## Verification and release limits

Run `npm run check` and the Chromium workflow `npm run test:identity`. See `tests/unit/quality.ts`, the linked marks and revaluation scenario in `tests/unit/courses.test.ts`, the migration tests and `tests/e2e/courses.spec.ts`. The local synthetic store is active. Migration 013 defines protected tables for future hosted storage. Production database integration, institutional validation of formulas and reports, formal privacy review, user acceptance and deployment authorization remain open.
