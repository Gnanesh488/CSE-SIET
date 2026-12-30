# Academic calculations · 2.0.0-dev.19

This CSE preview uses synthetic records. An academic scheme edition controls assessment and result calculations. The figures below verify one published illustration. SIET must still confirm applicable scheme editions, circulars, migration history, recognition of credits and exceptions before official use.

## Selecting the calculation method

In **Academic structure → VTU scheme**, select the GPA calculation method when preparing the edition for approval. Existing editions without the field retain **Subject semester**. No active scheme is changed by installing the update.

| Method | Semester result | Cumulative result |
| --- | --- | --- |
| Subject semester | Selected result counted in the original subject semester | All selected credits count, including failed credits at zero points |
| Attempt semester and earned CGPA credits | Each semester counts the selected sitting for that subject in that semester. A failed attempt contributes zero points. | Through each semester, count each subject once, using passing credits and their points. An outstanding failure stays on the backlog list. |

Use the second method only for a matching scheme. For CSE semesters 3–8, record the examination semester when entering marks or importing results under that method. Use a separate import per sitting and semester. Regular, non-backlog results use the subject semester. Revaluations keep the previous sitting's semester. Earlier records without a sitting semester fall back to the subject semester. The preview needs verified historical data before this method can be used with imported results.

- A subject is identified by scheme edition, curriculum semester and subject code. Different offerings for the same subject share one result selection. A revaluation replaces the previous attempt in its own offering. Original records remain in attempt history.
- The latest policy follows the order of recorded attempts that have been published. The best policy compares grade points, then SEE marks and then the later recorded attempt. Unpublished drafts do not replace published results.
- The calculation multiplies credit and point values using exact fixed-point units and rounds once at the end according to the scheme. A zero denominator shows **Unavailable**. An unresolved course shows **Incomplete**.
- **Academic progress** shows the semester and cumulative credits used, the missing count, active backlogs and excluded subjects. **CGPA calculation details** lists the selected result, attempted semester, included credits and credit points by subject for the current cumulative result.
- Mentors see summaries for authorized mentees. Placement checks stay pending when a required result is missing. Promotion remains advisory. A GPA cannot certify that every required course, prior semester or first-year credit has been entered.

## Requesting an exclusion

1. Use a scheme that explicitly allows **Approved exclusion**. In **Academic services → Exams & results**, an exam coordinator with `exams:manage` can request an exclusion with a reference for a missing subject. The action is unavailable for a draft or published result.
2. A different account acting as HOD reviews the request and records the reason for approval or rejection. Review reasons are restricted to exam management. A student sees only their own decision status.
3. A confirmed exclusion omits the subject from GPA arithmetic only. It earns no credits and cannot remove a failure or satisfy a missing result for placement or promotion. The HOD can revoke it with a reason. A new result entry or changed offering set invalidates the previous approval. Review the result, the exclusion history and the regenerated report after a change.

## Numerical reference

[VTU B.E./B.Tech. Regulations 2022, Appendix I(a), printed page 53](https://vtu.ac.in/wp-content/uploads/2023/02/Regulations-BE-2022-FB-Gen-V4.pdf#page=55) illustrates how two failed courses are cleared in a later semester. The [test](../../tests/unit/transcript.test.ts) uses the numeric credits and grade points from that illustration, including the later sittings. It does not infer letter-grade mappings or adopt those rules for other schemes.

| Check | Numerator | Denominator | Expected and reproduced |
| --- | ---: | ---: | ---: |
| First SGPA | 101 | 20 | 5.05 |
| Second SGPA | 178 | 26 | 6.85 |
| Cumulative GPA | 279 | 39 | 7.15 |

The numerical test exercises the calculation engine with the published semesters. First-year records still have a separate handover process. The [workflow cases](../../tests/unit/cross-phase.ts) exercise CSE semesters 3 and 4, confidential decisions, result corrections, placement checks and reports.

Run `npm run check` for the full suite. A hosted rehearsal should also cover late transfers, multiple regulations, supplementary registrations, effective dates, eligibility changes, conflicting records and reissued historical reports. Prior saved snapshots retain their original values.
