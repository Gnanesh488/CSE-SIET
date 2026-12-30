# P6 · Reports and automation

Version 2.0.0-dev.14 is a development preview for synthetic records. The [P6 coverage register](p6-coverage.csv) lists 83 requirements, their review locations and the remaining dependencies. The report centre has no production connection.

## Find a report

Use **Workspace → Reports and automation** with a local test account. Switch roles in Workspace. The active grant determines the available reports and the underlying registers determine which rows are visible. The administrator role alone exposes account statistics and reminders only. Students see their own academic rows, mentors see their assigned group and faculty use their assigned registers. The CSE department is fixed for this preview.

- **Dashboard** shows role metrics, a searchable report library, required actions, the daily timetable, upcoming dates and the latest reports. Select a metric to inspect its value. Pin up to eight reports per grant. Theme, pins and reminder preferences are stored per grant.
- **Build report** starts with a role summary. Choose a source, add filters, select columns and review the data. A source without visible rows cannot generate a report. Tables include only available fields. Attendance by class supports dates, year, batch, semester, section, subject, faculty and student. Eligibility uses the existing full-course attendance calculation.
- **Schedules** handles personal and authorized in-app distribution. **History** lists generated snapshots, source references, versions, row counts and warnings. Saving a template alone creates no snapshot.

## Example using the test attendance register

1. Publish a timetable, submit an attendance register and sign in as the HOD. Choose **Attendance by class** and set the range to the class date.
2. Select Section and enter the section code. A leading equals sign requests an exact match, such as `=A`. Other filters match substrings. The report search considers all visible fields, even when a column is omitted from the output.
3. Group the chart by status or section and select a bar for an exact filter. The chart shows up to eight categories. Numeric summaries include their sample counts. Percentage averages are unweighted. Use the eligibility report for regulation-specific percentages.
4. Select the columns and name the template. Choose **Save version**. Change a setting and save with the same title to preserve both versions. Existing jobs stay bound to their selected version.
5. Preview the report and generate a file. If source rows changed, review the updated preview first. Missing or provisional values produce warnings. Check those warnings before sharing a report.
6. For a daily report, use the rolling **Today** range and select **Daily** in Schedules. Fixed custom dates remain unchanged across runs. Use a seven-day window and weekly runs or a 30-day window and monthly runs as needed. For an exact semester end, use **Once** on the approved date. The six-month option is a calendar interval.
7. Open **History** to regenerate a snapshot or select up to ten saved versions for bulk generation from current sources. Bulk downloads include an index. Each template needs visible data.

## Controls and output

| Capability | Behavior |
| --- | --- |
| Preview and generation | The server rebuilds the source with the active grant, checks selected fields and verifies the preview reference. The reference identifies the report selection and projected values. It is not an official signature. |
| File formats | Excel includes a source worksheet. CSV exports data with spreadsheet formula protection. Word and PDF split wide tables into column groups and repeat the first column. The all-formats ZIP contains the four files and source metadata. |
| Branding | SIET is a sample wordmark. The HOD can configure the departmental letterhead and signatory label through Documents. Only the HOD can add a signatory field. There is no official seal or digital signing. |
| Text support | Use Word, Excel or browser Print to PDF for names and scripts outside the built-in PDF font. The all-formats archive also requires compatible PDF text. |
| Scope and history | Snapshots belong to a specific account and grant. HOD history remains available to the originating HOD grant. Other roles must still have access to the original projected rows. If the underlying rows changed, generate a current report. |
| Privacy | The report library uses an explicit list of sources. Private counselling notes, case submissions and identified survey responses have no report source. Authorized academic reports can contain names and marks. Use approved storage for downloads. |
| Capacity | Each snapshot is limited to 10,000 rows and 3 MB. Report storage is limited to about 48 MB within the existing local store. Split large exports by date or section. There is no automated deletion. |
| Promotion | The advisory report uses approved scheme targets, minimum credits, active backlog limits and published attempts. It flags absent results. Verify missing enrollments, prior credits, transfers and first-year records independently. Only the existing authorized records workflow changes semester. |

## Scheduling and distribution

The single-process synthetic server checks jobs every minute after initialization. Opening the report centre also checks for due jobs. Daily runs begin at the first check on or after the chosen IST date. An immediate schedule may run as soon as it is saved. Missed runs coalesce into one current snapshot. Month-end recurrence preserves the original anchor date where possible.

A scheduled run creates a private snapshot in the recipient's report history. The requested file format is recorded as a preference. Actual file rendering happens at download time. History records snapshot creation even if the subsequent file download fails. Missing data or an invalid template triggers two automatic retries after one and two minutes. After three failures, review the source and use **Retry** or **Stop**. An expired or revoked grant stops the job. The application must be running for unattended checks.

- Personal schedules use the active grant. An HOD can distribute an unsigned report to a selected CSE grant. The recipient gets their own visible data. Shared schedules exclude free-text filters, custom notes and signature fields. Use a non-sensitive template title.
- An HOD can require independent review of new departmental distributions by a coordinator with `reports:review`. Coordinator-initiated distributions require HOD review. A preparer cannot approve their own request. Existing jobs retain their original review path.
- The report centre refreshes about every 30 seconds while visible. Required actions remain on the dashboard. Optional browser notifications require permission and an open page. The calendar export provides an ICS file for user-controlled import. Re-export after timetable or calendar changes.

## Validation and deployment boundary

Run `npm run check` and `npm run test:identity` in a disposable clean checkout as described in the README. The reporting tests exercise permissions, filtering, snapshot history, exports, attempts, date anchoring, scheduling, recipient isolation and revocation. The browser workflow covers the desktop report builder, scheduled delivery, Word download, bulk generation and a mobile dashboard.

The active storage is local synthetic JSON. Migration 014 defines protected hosted event and snapshot tables for future deployment. SIET must still authorize data processing, branding, regulations, hosting, retention and live providers. Email, SMS and WhatsApp use existing test delivery records. Browser notifications are foreground only. Calendar files, authorized HTTPS links and spreadsheet import provide manual integration paths. No Drive synchronization, background push subscription, institutional mail connection, official university API or external similarity service is activated by this release.
