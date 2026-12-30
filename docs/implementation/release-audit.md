# P1–P6 release audit

**30 December 2026 · Production release blocked · Synthetic CSE data only**

The [development preview](https://github.com/Gnanesh488/CSE-SIET/tree/8c75f2f2d4971b78a1b3ee602afde3f451dac379) remains at 2.0.0-dev.14. This audit adds tests and review evidence. It changes no application behavior. All 228 standard tests passed locally, including 27 added checks. Three additional release checks failed. None of the [16 release gates](audit/gates.csv) has institutional sign-off in this audit.

## Fix first

| Check | Reproduction and observed result | Recommended fix and retest |
| --- | --- | --- |
| R01 · Course file | Approve a two-hour topic, then approve a revision to four hours. The lesson plan shows **4**. The compiled course file still shows **2**. | Share the latest approved revision lookup between [learning](../../src/server/campus/learning.ts) and [audits](../../src/server/campus/audits.ts). Test pending, rejected and multiple approved revisions. Retain earlier issued snapshots. |
| R02 · Historical results | Start with two published results. Set one learner to a simulated graduated, disabled state. The batch report drops from **2 to 1**. The annual comparison still shows one pass out of two. The stored results remain present. | [Exam analysis](../../src/server/campus/exams.ts) uses the [current roster](../../src/server/campus/core.ts). Select the historical enrollment cohort for that offering and period, then enforce current viewer permissions. Retest transfers, withdrawals and revaluations. |
| R03 · Participation certificates | Issue and revoke an event document. [Document verification](../../src/server/campus/documents.ts) shows revoked and removes its download. [Activities](../../src/server/campus/activities.ts) still offers **one separate printable HTML sample** for that event. | Link both views to the same issuance record. Suppress the stale sample on revocation. Retest download, QR status and reissue. The QR check itself passed. |

Run the three checks below before promoting a build. A standard CI pass alone leaves all three unresolved. Once fixed, include the assertions in the standard suite.

## Coverage register

The [approved register](../requirements-register.csv) contains 1,244 distinct IDs. Each row below maps to its original wording, a [planned test scenario](../design/testing/scenario-catalog.csv) and an existing review location. P1 identifies candidate code or design targets. P2–P6 retain the earlier coverage labels. The finding column links directly affected and related rows. A blank means no specific finding was assigned. **Mapping does not establish acceptance.** Per-requirement verdicts still need evidence and reviewer approval under [SRS section 9](../SRS.md).

| Phase | Rows | Remaining work identified in the preview |
| --- | ---: | --- |
| [P1 · Core records and academics](audit/p1.csv) | 599 | The [local directory](../../src/server/auth/store.ts) caps accounts at 100. Transition academic data from single-process JSON to hosted relational storage and private file storage. Rehearse load with 1,000 students, 100 staff and 200 concurrent users. [Offline marking](p1-attendance.md) depends on the open page and session. Add cold start, persistent roster and timetable access, diary drafts and tested recovery across restarts. |
| [P2 · Academic services](audit/p2.csv) | 186 | Obtain the official university workbook and rule examples. Reconcile the configured approved-exclusion option with the GPA path that returns Incomplete for missing attempts. Verify first-year transfers and transcript completeness. Prove consent and delivery with actual approved providers. |
| [P3 · Student services](audit/p3.csv) | 123 | Validate counselling confidentiality and anonymous feedback in the hosted environment. Review the single-question survey limits and local vocabulary-based project comparison. Resolve R03. |
| [P4 · Administration](audit/p4.csv) | 123 | Confirm signature and seal authority, event issuance policy, staff-only loans, financial year, and one-final-invoice-per-purchase handling. Verify institution-approved formats and revocation across modules. |
| [P5 · Accreditation](audit/p5.csv) | 130 | Reconcile course files and historical counts. Confirm outcome weights, evidence definitions and accreditation editions. Review summary-based and manually supplied metrics before institutional submission. |
| [P6 · Reporting and automation](audit/p6.csv) | 83 | Move scheduled processing to a durable worker. Exercise provider outages, retries and background delivery. Check localized UI and PDF font coverage, large reports and completeness warnings. The preview caps snapshots at 10,000 rows and 3 MB each. |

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

Use Node 24 in a clean synthetic checkout. The first command group runs lint, type checks, standard tests and a production build. The second runs only the three failing acceptance checks. The optional browser run uses Chromium and the repository's synthetic identity setup.

```sh
npm ci
npm run check
```

```sh
SIET_RELEASE_PROBES=1 npm test -- tests/unit/courses.test.ts -t 'Release probes'
```

```sh
npx playwright install --with-deps chromium
npm run test:identity
```

## Order of work

1. Fix R01–R03 together and move the checks into regular regression testing.
2. Complete hosted persistence, offline recovery and durable jobs. Repeat cross-role, restore, load and integration tests on staging.
3. Reconcile official rules and formats, live services or authorized alternatives, and data handling policy with SIET. Obtain authorization before any real-data migration.
4. Record migration reconciliations, independent security review, accessibility checks, role-based UAT, training, rollback rehearsal and institutional release approval.
