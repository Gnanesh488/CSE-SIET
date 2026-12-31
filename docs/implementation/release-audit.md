# P1–P6 release audit

**31 December 2026 · Production release blocked · Synthetic CSE data only**

## Dashboard performance and identity integration · 2.0.0-dev.27

The [dashboard measurements](dashboard-integration.md) separate synthetic application processing from concurrent HTTP refreshes. The identity test uses a simulated provider and linked PGlite database. Complete live verification, supported-device checks, hosted capacity testing and institutional acceptance before opening production access.

## Integration and release checks · 2.0.0-dev.26

[Repeat the integration checks](integration-validation.md) to exercise HTTP acknowledgement recovery, SQL restart, linked workspace restoration, exported reports and the disabled production login. Tests use synthetic records, local HTTP and isolated PostgreSQL. No live delivery, hosted migration or production authorization was exercised. All 16 gates remain open or blocked.

## Offline attendance recovery · 2.0.0-dev.25

The [offline register](persistence-offline.md) supports weekly preparation, draft recovery, correction review and independent submission retries. The browser tests use synthetic data and simulated disconnections. Gate 08 remains blocked until faculty rehearse device restarts, expiry, storage eviction and conflict resolution on supported devices.

## Capacity and recovery · 2.0.0-dev.24

The [local capacity check and recovery procedure](capacity-recovery.md) cover 200 active sessions, a 1,100-profile directory and application-level restoration including private files. The timing run used a directory-only workload. Recovery used PGlite and simulated object storage. Hosted load, fault and restore rehearsals are still required. No institutional release gate has been signed off.

## Interactive demo · 2.0.0-dev.23

The [demonstration](demo.md) exercises connected records across all eight roles. [Synthetic tests](../../tests/unit/demo.test.ts) check account parsing, role-specific views, incomplete work, a full transcript, attendance, submission visibility and confidential survey summaries. [The browser scenario](../../tests/e2e/demo.spec.ts) uses a narrow viewport and an isolated account. These checks do not establish official calculation correctness, real-device reliability, institutional acceptance or production capacity. The 16 review gates remain open or blocked.

## Coursework and IA · 2.0.0-dev.22

[Coursework checks](../../tests/unit/courses.test.ts) cover corrections after publication, draft and dispute protection, independent feedback, missing work, team privacy, physical deadlines, summary rounding and stale submissions. Confirm local policy for recording physical receipts and reviewing historical feedback before institutional use.

## Leave and attendance · 2.0.0-dev.21

The [period credit workflow](p2-academic-services.md#leave-and-od) links new requests to approved applications. The tests cover a stale cancellation review, a changed application, a pending request, an offline conflict and a mix of linked and independent credits. Older adjustments need manual reconciliation. Institutional policy confirmation remains open.

## Role verification · 2.0.0-dev.20

The [access review](access-review.md) covers base roles, temporary responsibilities, directory history, session changes and scheduled report authorization in the synthetic workspace. Institutional acceptance and independent security review remain open.

## Regression results · 2.0.0-dev.15

**R01, R02 and R03 are fixed in the synthetic preview.** The six checks in [cross-phase.ts](../../tests/unit/cross-phase.ts) now run with every standard suite. Running the same tests against the [dev.14 audit checkout](https://github.com/Gnanesh488/CSE-SIET/tree/a98641a1b46f7d28fc4f40e8ffde46c04bbb7b67) reproduced six failures. All six pass on dev.15. The [16 release gates](audit/gates.csv) still need review.

| Finding | Verified behavior |
| --- | --- |
| R01 | The diary and course file share the latest approved plan. Pending and rejected changes leave approved hours intact. A later approval updates both views and preserves the diary history. |
| R02 | Historical batch and faculty totals count students in the authorized offering and lab. Published revaluations count once. Inactive students stay outside the active entry roster. Department totals remain available when the whole roster has left. |
| R03 | Both certificate views use the event registration to locate the same revocation. A previously issued activity link disappears from the server download map for the participant and staff. The other participant retains access. Attendance and activity points remain. Existing files saved outside the system cannot be recalled. |

No schema migration is required. Regenerate current reports for corrected values. Existing saved report snapshots retain their original values.

## Original findings · 2.0.0-dev.14

The [original audit](https://github.com/Gnanesh488/CSE-SIET/blob/a98641a1b46f7d28fc4f40e8ffde46c04bbb7b67/docs/implementation/release-audit.md) recorded 228 passing standard tests and three failing separate checks. This table preserves the initial observations.

| Check | Reproduction and observed result | Recommended fix and retest |
| --- | --- | --- |
| R01 · Course file | Approve a two-hour topic, then approve a revision to four hours. The lesson plan shows **4**. The compiled course file still shows **2**. | Share the latest approved revision lookup between [learning](../../src/server/campus/learning.ts) and [audits](../../src/server/campus/audits.ts). Test pending, rejected and multiple approved revisions. Retain earlier issued snapshots. |
| R02 · Historical results | Start with two published results. Set one learner to a simulated graduated, disabled state. The batch report drops from **2 to 1**. The annual comparison still shows one pass out of two. The stored results remain present. | [Exam analysis](../../src/server/campus/exams.ts) uses the [current roster](../../src/server/campus/core.ts). Select the historical enrollment cohort for that offering and period, then enforce current viewer permissions. Retest transfers, withdrawals and revaluations. |
| R03 · Participation certificates | Issue and revoke an event document. [Document verification](../../src/server/campus/documents.ts) shows revoked and removes its download. [Activities](../../src/server/campus/activities.ts) still offers **one separate printable HTML sample** for that event. | Link both views to the same issuance record. Suppress the stale sample on revocation. Retest download, QR status and reissue. The QR check itself passed. |

The findings below identify the original regression cases. Recheck them on hosted staging with institution-approved scenarios.

## Coverage register

The [approved register](../requirements-register.csv) contains 1,244 distinct IDs. Each row below maps to its original wording, a [planned test scenario](../design/testing/scenario-catalog.csv) and an existing review location. P1 identifies candidate code or design targets. P2–P6 retain the earlier coverage labels. The finding column links directly affected and related rows. A blank means no specific finding was assigned. **Mapping does not establish acceptance.** Per-requirement verdicts still need evidence and reviewer approval under [SRS section 9](../SRS.md).

| Phase | Rows | Remaining work identified in the preview |
| --- | ---: | --- |
| [P1 · Core records and academics](audit/p1.csv) | 599 | The [local directory](../../src/server/auth/store.ts) accepts up to 12,000 entries. The local directory workload covered 200 signed-in sessions. Transition academic data from single-process JSON to hosted relational storage and private file storage. Rehearse load with 1,000 students, 100 staff and 200 concurrent users. [The dev.18 preview](persistence-offline.md) supports weekly timetable snapshots, encrypted attendance drafts and review of offline diary notes. Verify institutional device policy and recovery across browsers. |
| [P2 · Academic services](audit/p2.csv) | 186 | Obtain the official university workbook and rule examples. Verify the [dev.19 GPA policies and exclusion workflow](academic-calculations.md) against applicable schemes and approved SIET examples. Verify first-year transfers and transcript completeness. Prove consent and delivery with actual approved providers. |
| [P3 · Student services](audit/p3.csv) | 123 | Validate counselling confidentiality and anonymous feedback in the hosted environment. Review multi-question survey privacy and local vocabulary-based project comparison. Recheck R03 on hosted storage. |
| [P4 · Administration](audit/p4.csv) | 123 | Confirm signature and seal authority, event issuance policy, staff-only loans, financial year, and one-final-invoice-per-purchase handling. Verify institution-approved formats and revocation across modules. |
| [P5 · Accreditation](audit/p5.csv) | 130 | Reconcile course files and historical counts. Confirm outcome weights, evidence definitions and accreditation editions. Review summary-based and manually supplied metrics before institutional submission. |
| [P6 · Reporting and automation](audit/p6.csv) | 83 | Verify [the independent worker](data-files-jobs.md) against the hosted sandbox. Rehearse provider outages and background delivery with authorized providers. The current retries are simulated. Check localized UI and PDF font coverage, large reports and completeness warnings. The preview caps snapshots at 10,000 rows and 3 MB each. |

The [16-gate review](audit/gates.csv) names missing evidence and proposed reviewers. Blocked means an observed failure or known preview boundary prevents acceptance. Open means required evidence remains outstanding. The [original release plan](../design/testing/release-gates.csv) is unchanged.

## What ran

The [cross-module tests](../../tests/unit/cross-phase.ts) use synthetic service fixtures registered in [courses.test.ts](../../tests/unit/courses.test.ts). They exercise local application logic. Live messages, hosted permissions and real academic records were outside the run.

| Check | Passing observation |
| --- | --- |
| X01 | Retrying an attendance submission with guardian consent creates one local absence message. Mentor and student reports reflect the register. |
| X02 | Publishing a revaluation clears the backlog and changes annual passes from one to two. An unpublished change leaves totals unchanged. |
| X03 | Event attendance creates one verifiable sample. Revocation updates document verification and removes the document download. R03 checks the separate activities view. |
| X04 | Two approved invoices total 4,000 against 10,000. The ledger and annual utilization reconcile. |
| X05 | Consumable movements leave nine units. A request for ten is rejected. Receipt and consumption model the movements. |
| X06 | A seeded 12-hour diary against 20 planned hours produces 60% progress. R01 covers the revision edge case. |
| X07 | Approved leave stays separate from actual attendance. A cancelled session is excluded. |
| X08 | Sampled all eight active role catalogues, row widths, excluded sources and selected student and admin boundaries. Full permission matrix review remains open. |
| X09 | A disposable local backup restored byte-for-byte. Two scheduler checks produced one due snapshot. Hosted attachments, nested reference integrity and recovery timing still need a drill. |
| X10 | A conducted lab enabled diary entry. Recording 1.2 of two planned hours produced 60% progress and 1.20 hours in the course file. |

The [17 arithmetic checks](../../tests/unit/release-calculations.test.ts) plus X04–X07 exercise selected assertions for all [21 synthetic calculation case IDs](../design/testing/synthetic-calculation-cases.json). Some cover only a subset. For example, workload checks a 14-hour subtotal for distinct assignments. Missing grades, ties and pending marks need official worked examples before academic use.

## Reproduce

Use Node 24 in a clean synthetic checkout. The first command group runs lint, type checks, standard tests and a production build. The second runs just the six regression checks. The optional browser run uses Chromium and the repository's synthetic identity setup.

```sh
npm ci
npm run check
```

```sh
npm test -- tests/unit/courses.test.ts -t 'Release regressions'
```

```sh
npx playwright install --with-deps chromium
npm run test:identity
```

## Order of work

1. Keep R01–R03 in regular regression testing and verify equivalent staging behavior.
2. Complete hosted persistence, offline recovery and durable jobs. Repeat cross-role, restore, load and integration tests on staging.
3. Reconcile official rules and formats, live services or authorized alternatives, and data handling policy with SIET. Obtain authorization before any real-data migration.
4. Record migration reconciliations, independent security review, accessibility checks, role-based UAT, training, rollback rehearsal and institutional release approval.
