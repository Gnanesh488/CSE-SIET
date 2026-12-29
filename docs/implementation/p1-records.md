# P1.3 · Student and faculty records

This release adds a CSE records directory and private profile views to the single-process synthetic preview. No institutional data, real profile photographs or verified contact details should be entered. All examples and records must be synthetic.

## Start and sign in

Use Node 24 and npm 11. Run these commands from the project root.

```sh
npm ci
npm run setup:synthetic
npm run dev
```

Open http://127.0.0.1:3000. Use the generated credentials. Keep the HOD setup key and password private. The [identity guide](p1-identity.md) describes authenticator setup and recovery. Create the first records as DEMO-HOD. Student and faculty accounts do not receive access until the HOD explicitly links a matching record.

For a dev.2 upgrade, preserve the private identity file. The records register initializes on the first write. The setup script never replaces an existing file. New disposable installations give DEMO-OFFICE an explicit records:prepare assignment. An existing unscoped office grant stays unprivileged. An HOD can grant an eligible faculty member an expiring office role with the exact scope records:prepare for the same workflow. Switch to that role after signing in again.

## Walkthrough

1. Open **Records directory** as the HOD. Choose Students or Faculty. Use Add for one record, or Import to download a blank workbook and preview a data file. Search by ID, name or other official details. Filter by status or pending review.
2. To test a linked profile on a fresh installation, create a student named Synthetic student with identifier DEMO-STUDENT and a unique admission number. Use a synthetic batch and scheme. Alternatively create a faculty profile named Synthetic faculty with employee ID DEMO-FACULTY. Verify the credentials belong to the intended test person and use Link verified account. Enter a reason. A matching active account, CSE role, identifier and name are required. Creation or import by itself never grants login access.
3. Open **My record** in the matching student or faculty context. Review official history and update self-declared contact information. The owner can upload a synthetic PNG or JPEG. The server accepts at most 512 KiB and 4,096,000 pixels, then saves only a 192-pixel JPEG thumbnail. Self-declared fields do not modify login, recovery or verified parent contacts. The HOD and office projections omit personal fields and photos. Clinical or emergency use is outside this preview.
4. Use the assigned office role to propose an official change. State the basis. For a semester promotion, verify eligibility separately and advance one semester. The HOD reviews the differences and either approves or rejects with a reason. A requester cannot approve their own changes. A second HOD is needed if the first HOD submitted the proposal. History preserves prior values, decision and time. Rejected proposals leave the current academic data unchanged.
5. Approved graduation, discontinuation, transfer out or departure disables the linked synthetic account and invalidates its sessions. Existing records stay in the register. Test only with disposable users.

## File rules and rollback

- Use one visible worksheet or a UTF-8 CSV with exactly the published header names in order. Use literal values and keep identifier columns as text. Do not include formulas, rich text, links, merged cells, hidden data or gaps. Date format is YYYY-MM-DD. A final optional mentor ID column can be left blank. No private contact fields belong in import files.
- Local limits are 250 rows and 512 KiB per file. The XLSX reader limits archive expansion to 4 MiB and 100 entries. A malformed workbook, structural mismatch or invalid field blocks the import. Row errors use template row numbering with the header in row 1. Use a fresh preview after correcting errors. Blank CSV lines are ignored.
- A valid preview is tied to the current session, active context and record type. It expires after ten minutes, replacement by another preview or a restart. Review all rows. Confirmation revalidates uniqueness against current records, then writes the full batch in one state replacement. A confirmed ticket cannot be used again.
- Open Import history to reverse a batch with a reason. Only an untouched, unlinked batch can be rolled back. The operation archives its entries and retains the batch history. A modified or linked batch requires supervised record correction.
- Preview rules such as the admission year range, lateral entry from semester 3 and graduation at semester 8 are local test assumptions. They are not verified SIET or VTU regulations.

## Implementation and remaining work

The preview exposes /app/records and /api/v1/records. The active session determines department and operation. Record writes require the expected origin and CSRF token. Updates check revision and decisions check request ID. The local register shares the private identity state file so approved departures and account state are saved together. Sessions and preview tickets live in memory. Run only one local development process. Both production and Supabase sandbox modes keep this directory disabled. Private state files and delivery samples must stay outside commits and ZIPs.

Migration 003 adds students, faculty, private profiles, change requests, append-only record revisions and import batches. It keeps application roles denied by default. The local application does not write to hosted PostgreSQL yet. Database-backed authorization, verified private-field access, approved file storage, formal transfer handovers, authenticated interim-ID replacement, full faculty qualifications and academic module histories remain to be integrated. Mentor ID alone grants no access. See the [integration guide](p1-integration.md) for confirmed mentor summaries and bulk account creation. Faculty templates now include an optional employment type column. Use a trailing comma for an empty final CSV field or use the original eight-column template throughout. The Super Admin role alone has no academic directory access.

Use npm run check for lint, types, unit tests and build. For browser and HTTP checks, use a disposable checkout without private state or .env.local, install Chromium with npx playwright install chromium, then run npm run test:identity. The runner generates its own synthetic credentials and removes its test data afterward. No deployments or outbound notifications run on push.
