# UI/UX architecture and design

**Documentation baseline:** 1.4 | **Design status:** proposed, not an implemented frontend | **Product:** SIET Department Management System

This blueprint translates the approved SRS, role matrix, logical database and API contract into an original institutional workspace. It contains 77 route families (each may have list, detail, editor and modal states), 312 primary API action mappings, all eight role views and 69 requirement-group mappings. These counts are a design inventory, not proof that all 1,244 traceability entries are implemented. The first CSE release still requires all approved requirements, testing and institutional authorization.

## 1. Companion documents

- [Page inventory](page-inventory.csv): stable screen ID, proposed frontend route, navigation group, distinct purpose, access conditions and operation IDs.
- [Screen/action map](screen-action-map.csv): primary surface of each API operation, request type, candidate capability scope and state/purpose gate.
- [Role navigation](role-navigation.csv): candidate surfaces and per-role operation IDs; not a runtime access-control list.
- [Dashboard widget inventory](dashboard-widgets.csv): each approved role widget and common dashboard requirement linked to destination screen.
- [Requirement-group coverage](requirement-group-coverage.csv): direct screen linkage or cross-cutting control.
- [Workflow specification and annotated wireframes](workflow-specification.md).
- [Visual tokens](design-tokens.json) and [implementation gaps](implementation-gaps.md).
- Source baselines: [requirements](../../SRS.md), [permissions](../role-permissions.md), [API](../api/api-specification.md), [database](../database/database-design.md).

## 2. Product experience

Provide one calm, professional workspace, optimized for repetitive academic and departmental work. Operational data is more important than presentation effects; use compact tables, purposeful summary cards, direct labels, uncluttered surfaces, limited colour and predictable action placement. No decorative numbering, fictitious approval badges, or promotional hero section on the authenticated app. Use the SIET name; official logo, colors, Kannada translations, and institutional identity assets require authorization. Until supplied use text wordmark and neutral accessible proposed palette, not a copied institutional seal.

A person has one account and one active viewing role/context at a time. Current role is always visible. Role switching refreshes the navigation, dashboard, data, search results and applicable draft context with no capability escalation. Multiple valid roles remain independent grants; changing views must not create authority. Student and staff views show different information architecture, while shared controls behave consistently.

## 3. Navigation and route design

Proposed Next.js route families begin at /app/[departmentId] for scoped functions; [departmentId] is a navigation hint, never a trusted scope. /app chooses active role/membership only after authentication gates. /app/admin is institutional operations. Public sign-in, recovery, grievance tracking and certificate verification are intentionally separate from the authenticated shell. First-year separate management requires institutional authority; CSE staff do not receive first-year access automatically.

| Surface | Pattern |
|---|---|
| Persistent desktop header | Breadcrumb/title, scoped search, role and department selector, notifications, theme/language, profile |
| Desktop navigation | Collapsible sidebar; grouped links shown only with actual applicable grants; active route and keyboard focus clear |
| Main content | Page title and scope; query/filter controls; useful summary; actionable list, detail or workflow |
| Contextual navigation | Breadcrumb; tab/subroute for list/detail/editor; back restores verified list filters but revalidates data |
| Mobile | Compact header, role context, primary task shortcut, accessible drawer, bottom optional Dashboard / Schedule / Notifications / More only where authorized |
| Tablet | Collapsible rail and swipe-free responsive content; no hover-only interaction |
| Large tables | Sticky headers when safe, row actions accessible via menu, checkboxes with explicit selection scope, pagination and bounded server filtering |
| Calendar | Week/month/day/list; list alternative for screen readers and mobile; event status and source link |
| Editing | Dedicated full-page for complex forms; drawer for focused detail; confirm dialog for high-impact actions |

Core nav groups: Overview, Academics, People, Schedule, Attendance, Assessment, Examinations, Learning, Student support, Communication, Student development, Administration, Facilities, Quality and accreditation, Reports, Platform, Account. Each active context exposes a subset. Do not show empty groups or a long disabled menu. Visible route is not permission: server verifies tenant, active account, role grant, action, resource, field, purpose, workflow and effective time for every read and command. A hidden button is not a control boundary; blocked deep links never disclose whether unauthorized objects exist.

For actions with multiple permission IDs, the screen/action map contains candidate role scopes, never a blanket OR decision. UI enablement requires the server's exact domain authorization decision. Student participation, own data reads, and self-submissions must never reveal staff create/approve controls on a shared route. Confidential case/access and financial scopes are enforced before rendering any fields, attachments, counts or aggregates. Generic navigation to a shared file, approval, report or import screen does not confer domain access. The public flows are limited and rate-controlled.

Route families are stable conceptual identifiers. Child paths, modal/drawer query conventions, ETags and data shapes need physical contract refinement; opaque IDs are not confidential access keys. Do not place confidential content, credentials, grievance tokens or filter values that expose personal information in URLs. Use navigation history without storing sensitive bodies.

## 4. Default dashboards by role

The primary overview first shows urgent actionable items and today's work, then useful summaries and trends, then upcoming deadlines. Dashboard dates follow institution-configured Asia/Kolkata display, while timestamps are stored/transported consistently and include a timezone when relevant. A widget has independently checked scoped source, explicit data freshness, data completeness, applicable filters, accessible summary and authorized destination. Numbers are not hardcoded or replaced with zero when unavailable. The [widget inventory](dashboard-widgets.csv) describes all approved widget requirements; the UI may group related widgets to prevent clutter.

| Role | First row | Main section | Lower section |
|---|---|---|---|
| HOD | Department students/faculty, today's attendance, shortage alerts, pending approvals | Attendance/result trends; workload and syllabus; pending tasks and mentorship summaries | Placements, budget only with permission, accreditation readiness, events and deadlines |
| Faculty | Today's timetable and pending attendance/marks | Assigned courses, assignment grading, lesson progress, workload | Tasks, substitution and exam duties, deadlines |
| Student | Today's timetable, own attendance eligibility, pending assignments | Subject attendance and provisional/published IA; results, CGPA, resources | Exams, leave/OD, project, opportunities, portfolio, mentor, notices |
| Mentor | Assigned mentees, shortage/backlog, pending meetings | Scoped academic performance and at-risk students, shared plans | Follow-up due dates and authorized parent communication history; no confidential notes widget |
| Coordinator | Assigned responsibility, deadline and pending verification | Scoped activity statistics and progress, specific queues | Activity reports; never universal coordination access |
| Office staff | Authorized record workload, document requests, certificates | Admission/academic record queue and administrative tasks | Financial widget only with specific finance permission |
| Lab staff | Today's lab schedule, equipment availability, low stock | Inventory, issue/return and maintenance | Assigned maintenance and lab tasks; no blanket marks authority |
| Super Admin | Authorized departments/accounts and operational alerts | Roles, system activity, health and storage metadata | Backup status, security/audit (redacted), integrations; no confidential departmental/student data by virtue of role |

Common dashboard: personalizable permitted layout, reset defaults, role switch, filters for year/semester/department/section/date only where applicable, accessible charts with exact data table, quick actions, deadline calendar and recent authorized activity, unified notifications/approvals/tasks, live scoped updates and light/dark mobile support. System default layout cannot expose another role's widgets; user preference saves only widget position/visibility, not scope or permission. Do not claim live updates when disconnected: show cached time or unavailable state, retry after reconnect and reauthorize. Aggregate drilldown recomputes authorization.

## 5. Visual design system

Proposed base values in [design-tokens.json](design-tokens.json). Neutral ink, restrained blue accent and semantic status colors, consistent rounded surfaces and 4px spacing rhythm. Typography uses a locally served approved readable Latin/Kannada font or system fallbacks; no text in raster assets. Use normal sentence-case labels and clear page headings. Numeric marks, percentages, dates and amounts use aligned tabular numerals; do not format absent/pending as 0.

- Desktop content grid: 12 columns; dashboard cards typically 3 or 4 per row, 2 on tablet, 1 on phone. Layout adapts to content rather than fixed viewport height. Suggested breakpoints 640, 768, 1024, 1280px. Collapsed rail ~72px, expanded sidebar ~248px, header ~64px; use flexible CSS layout, not fixed device assumptions.
- Use consistent 16px base text and 14px for table labels; text zoom 200%, reflow at 320 CSS px; preserve legibility for Kannada glyphs. Minimum suggested touch target 44x44 CSS px for common actions. Avoid unnecessary decorative icon-only controls; label icons and controls.
- Primary button for main task, secondary for save draft/preview/export, tertiary for navigation; destructive actions use distinct confirmation and explicit reason where required. Approve, reject, lock and publish remain separate commands.
- Status chips use icon/text and high contrast: Draft, Submitted, Provisional, Published, Approved, Rejected, Locked, Correction requested, Sync pending, Conflict, Expired, Unavailable. A status is backed by server state, not inferred from color alone.
- Charts show units, denominator, date range, source completeness, an accessible table/list and keyboard operability. Show empty/no-conducted/unverified state instead of zero or fabricated charts.
- Field label, required indication, help and validation are programmatically associated. Searchable selects support typing and keyboard; date inputs allow typed equivalent and visible format; file picker shows accepted size/type, scan status and cancel/retry.
- Data table density can be adjusted. On narrow screens prioritize essential columns and permit explicit detail view; bounded horizontal scrolling only when intrinsically needed (e.g. timetable matrix, marks grid). No loss of student identity, status or action context.
- Skeletons reflect actual layout without mock values; loading buttons prevent duplicate click while retaining accessible label. Empty state indicates whether no authorized records, no matching filter, or unavailable data without revealing protected information. Errors include actionable safe wording and optional safe request ID.
- All notifications include durable accessible feedback; toast alone cannot carry required approval or sync outcomes. Inline errors, auto focus to problem summary, and non-blocking status updates as appropriate.

## 6. Accessibility and localization

Proposed acceptance baseline: WCAG 2.2 AA appropriate to web/PWA, plus actual institution user acceptance. This is a target, not certification. Validate text contrast (normal 4.5:1, large 3:1), interactive non-text contrast (3:1), visible unobscured focus, semantic landmarks and headings, visible labels, programmatic names, reduced motion, keyboard-only operation, text resize/reflow, accessible dialogs/focus restoration and status announcements. Provide skip-to-content; do not use color alone to communicate status. Drag-and-drop timetable and dashboard reorder have buttons/dialog keyboard alternatives. Marks grid includes headers and row/column context; calendar and chart have readable alternatives. Screen readers must hear relevant errors and submission confirmation without disruptive repeated announcements. Test in actual browsers with assistive technology.

Language switch English/Kannada is a user preference; translate navigation, instructions, validation, status, notifications (per approved language preferences), dates and labels. Preserve source identifiers, official subject codes, user-provided names and authoritative records exactly; no automatic translation of official source documents or confidential user data. Proper Kannada font fallback; validate text expansion, wrapping and date/number formatting. Review translations with SIET; no silent fallback for critical actions. Locale selection must not change academic arithmetic or source records.

## 7. Connectivity, performance and data protection

- Render scoped shell and lightweight first content; progressively load authorized widget data, bounded pagination, minimal payloads, lazy chart/file preview, request deduplication and non-sensitive static asset caching. Measure approved SRS targets under representative workload, not visual estimates. Do not preload unrelated role/department routes or protected content.
- Sensitive pages are online only and no-store; no confidential counselling/finance/finalized marks in browser offline cache, logs, analytics, browser history, link-preview or third-party services. Avoid rendering stale sensitive content during role/account switch. No real student records or secrets in screenshots/examples.
- PWA may display minimally cached allowed timetable/roster and permitted attendance/teaching diary/correction drafts within expiry and relevant grant. On reconnection reauthorize; sync attendance with exact base version and idempotency. Teaching diary and correction draft posting endpoints need explicit online resubmission semantics (see gaps).
- Offline banner and last sync time persist; users can manually sync. Show pending, uploading, applied, duplicate-resolved, rejected, conflict and expired per item. Never promise success until server confirms. Do not auto-mark a rejected record present or last-write-wins. Wipe account-partitioned data on logout/expiry/account switch per policy.
- High-impact actions (deactivate, delete/archive nonfinal material, lock, publish, revoke certificate, import rollback, approvals, backup test) show affected scope and consequences, verify current version and confirmation. Never hard-delete finalized academic record. No client-only authority. Ensure credentials, answer keys, sensitive signed URLs and anonymous grievance tokens are not in client logging.
- Render only working commands at release: unsupported operations must be implemented and tested or follow explicitly approved alternative, never inert UI or simulated success.

## 8. Internal delivery sequence

P1 shell/access, people, schemes/courses, timetable, attendance, IA and core queue/report; P2 exams, workload, assignments/resources, syllabus, leave and parent communication; P3 support, project, opportunities and activities; P4 administrative, calendar, facilities, finance, documents, tasks; P5 OBE, accreditation, course files and faculty development; P6 advanced reports/automation and approved integrations. Shared design, accessibility, security and tests start in P1. This is an architecture design, not an app or deployment. Actual screen implementation awaits explicit development instruction and the technical contract/test baselines.
