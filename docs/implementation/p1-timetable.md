# P1.6 · Timetable and scheduling

This preview runs locally with synthetic records. A week begins on Monday. Times and date boundaries use India time. Each week has an independent history of drafts, submitted plans, HOD decisions and publications.

## Set up a practice week

Follow the [course walkthrough](p1-courses.md) first. Approve a calendar and batch assignment, register and link active teachers and students, then publish teaching duties and enrolments. Select a week inside the offering's teaching term. The timetable uses the specific calendar version selected for that offering.

New local installations include DEMO-SCHEDULER with the CSE coordinator scope timetable:prepare. Existing synthetic credentials and grants are retained. The HOD can grant the coordinator role with that scope to an eligible faculty account that does not already hold a coordinator role. Sign in again to use the new role. The course planner and timetable coordinator have separate scopes.

1. Open **Timetable** as the scheduler. Navigate to the week and select **Planning**. Review the room list, teaching periods, daily faculty limit and unavailable time ranges. The initial fixture provides a classroom, lab and example hours. A new week copies room definitions, periods and the daily limit from the preceding published week where available. Blocks and sessions are week-specific.
2. Use **Add a session** to select a duty, day, start, end and room. One session can span several consecutive periods. The term calendar and configured periods must both allow the day. Use **Edit** to change any field. Drag a session to another time to preserve its duration. On small screens scroll the period grid horizontally or use the form.
3. Use **Check plan** for validation. **Suggest remaining sessions** is optional. It keeps manual placements, tries practical blocks first and reports hours it cannot place. It does not prove that no other solution exists. Suggestions, imports and form edits affect the current working copy until saved. Apply any open session edit before saving.
4. Select **Save draft** or add a proposal note and **Submit for review**. A pending plan is read-only. If replacing a published plan, the previous version remains visible until a new decision publishes the replacement.
5. As DEMO-HOD, open the same week and review **Planning**. Check names, rooms, changes, cancellations and any missing hours. Give a reason to publish or return. Only an independent HOD can decide. A shortfall requires explicit acknowledgement and a documented reason. Collision, capacity and availability violations cannot be waived. Returned plans can be revised. Completed weeks cannot be edited.
6. Check **Published** with linked faculty and student accounts. The filters cover day, semester and section, faculty, room and lab group. **Week in Excel** exports the full visible week for the signed-in role. **Print / PDF** prints the filtered view or saves it through the browser's PDF printer. Personal views exclude drafts, review reasons and other groups.
7. For a temporary revision, edit the published week, use Rescheduled or Cancelled with a reason, or add Extra or Remedial sessions. Submit for another decision. The history retains earlier placements. A cancellation releases the room and teacher and does not count toward the planned weekly hours. Extra and remedial meetings count toward daily limits but do not increase ordinary subject hours.

## Settings and Excel

- Enter one room per line, for example `LAB1 lab 30`. Use unique uppercase identifiers and a type of classroom, lab or hall. Practical periods require a lab with sufficient capacity for the enrolled group.
- Enter one schedule per line, for example `Mon,Tue,Wed 09:00-10:00 10:00-11:00 11:15-12:15`. Gaps represent breaks. A weekday can appear on only one line. Saturday or makeup days may have their own hours.
- Enter a block such as `Mon 09:00-11:00 room LAB1` or `Tue 13:00-14:00 faculty DEMO-FACULTY`. Use these for maintenance, external classes and other known commitments. Inspect **Duty codes for Excel** for active assignments and possible dates.
- Download **Saved plan in Excel**. The Duty header note lists identifiers. Keep the seven columns in their original order. Use literal duty IDs, ISO dates, HH:MM text in 24-hour time, room codes and the exact session type. Include a reason for non-regular rows. Use one visible worksheet, up to 250 rows and 512 KiB. Importing replaces working rows after confirmation. The coordinator can inspect them before saving. Invalid workbooks, hidden data, formulas and merged cells are rejected. Changes to rooms, periods and availability use the settings form.

## Technical boundaries

The session endpoints are /api/v1/timetable and the workspace page /app/timetable. The server rechecks role, department, CSRF token, origin, version and live assignments before accepting edits. A new publication stores an in-app notice for changed student and faculty schedules, retaining the latest five affected weeks per record. Open personal timetables and the workspace refresh on a 15-second interval. This preview does not send SMS, WhatsApp, push or email alerts.

Approved substitute assignments apply on the covered dates. New course approvals are checked against active published sessions. Weekly contact hours are measured in minutes. The suggested plan is a bounded search with one contiguous practical block per outstanding lab assignment. Separate day-specific manual blocks are possible. Parallel electives are checked against enrolled students. Shared bookings from outside CSE require manual availability blocks. The full institution-wide room directory, equipment, bookings and external calendars remain separate work.

Migration 006 adds private versions, room snapshots and dated sessions, with database constraints against overlapping active faculty or room slots within each version. Local synthetic state is still file-backed. Room capacity, current assignments, holiday and roster constraints are also checked in the application. No real deployment, attendance submission or official reporting is enabled here.

Run `npm run check`. In a clean disposable checkout with Chromium installed, run `npm run test:identity` to exercise the course-to-timetable workflow with separate accounts.
