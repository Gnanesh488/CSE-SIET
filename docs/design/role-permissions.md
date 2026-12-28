# Role and permission matrix

**Design version:** 0.1 | **Baseline:** SRS 1.0 | **Status:** Proposed detailed authorization design; not implemented or institution-verified.

This matrix expands the eight approved roles into action-level authorization rules. It is deny-by-default: roles are not blanket grants. The CSV companion has stable permission IDs and linked requirement groups. Permissions are scoped capabilities, not unrestricted API access.

## Scope legend

| Code | Meaning |
|---|---|
| — | Denied by default; no grant from this role |
| S | Self-owned record or account |
| I | Authorized institution operations only; does not confer access to academic or confidential content |
| D | Department membership and responsibility within own department; sensitive fields still require explicit grant |
| C | Assigned teaching/course/section/session scope |
| E | Enrolled or otherwise eligible student/participant scope |
| M | Current assigned mentee relationship; confidential note access also requires authorized case and purpose |
| G | Explicit action-specific grant with target scope, effective interval and purpose |
| A | Published authorized audience, not public by default |
| L | Assigned lab, facility or lab batch only |
| P | Assigned project/team/meeting participant, action limited by membership and task |

A cell permits consideration of an operation only with all listed conditions. Identity, active account, department, role capability, resource, time window, MFA, workflow state, data sensitivity and field scope are evaluated for every operation. Roles combine only through independently valid grants. A coordinator has no implied access to all activities; faculty acting as mentor or guide needs the corresponding grant. Staff switch views under one identity; switching views cannot create authorization. Cross-department courses require explicit bounded assignments. Institution operations do not imply confidential record access. Backend queries, database policies, storage, search, exports, aggregates, background workers and offline synchronization enforce the same checks. Client-supplied IDs and department parameters are untrusted.

## Action matrix

SA = Super Admin; H = HOD; F = Faculty; S = Student; M = Mentor; C = Coordinator; O = Office staff; L = Lab staff.

| ID | Operation | SA | H | F | S | M | C | O | L | Conditions |
|---|---|---|---|---|---|---|---|---|---|---|
| PERM-001 | Authenticate and manage own session | S | S | S | S | S | S | S | S | Account active; initial password change and privileged MFA gates apply |
| PERM-002 | Provision/deactivate account and reset credential | I | D | — | — | — | G | G | — | Verified identity; delegated account-management grant; no password display or privilege escalation |
| PERM-003 | Manage institution configuration and departments | I | — | — | — | — | — | — | — | Institution scope; audit configuration changes |
| PERM-004 | Assign HOD/institution role or privileged operator | I | — | — | — | — | — | — | — | Separate authority; no self-elevation; MFA reauthentication and audit |
| PERM-005 | Assign/revoke scoped departmental responsibilities | I | D | — | — | — | — | — | — | Within delegable scope; include purpose, dates and limits; never grant higher authority than caller |
| PERM-006 | View own roles and assignments | S | S | S | S | S | S | S | S | Current user only |
| PERM-007 | Review department roles and grants | I | D | — | — | — | G | — | — | Only membership metadata; no confidential record access implied |
| PERM-008 | Configure academic years, schemes, effective rules | G | D | — | — | — | G | G | — | Draft and review official source; HOD approval; do not edit effective historical versions |
| PERM-009 | Approve academic rules and semester transition | — | D | — | — | — | G | — | — | Authorized rule version and eligibility; coordinator grant only if explicitly delegated |
| PERM-010 | View published regulations/course catalog | A | D | C | E | M | G | D | L | Only published scope and non-confidential metadata |
| PERM-011 | Read student roster and core academic identity | — | D | C | S | M | G | G | L | Roster uses necessary identifiers only; no address, DOB, blood group or parent contact by default |
| PERM-012 | Read restricted student personal/contact fields | — | G | G | S | G | G | G | — | Explicit field and purpose grant; student own information; parent contact and emergency contact restricted |
| PERM-013 | Create/import student record and enrollment draft | — | D | — | — | — | G | G | — | Validate unique identifiers, preview import, detect duplicate identity and rollback |
| PERM-014 | Approve official student data change/promotion/transfer | — | D | — | — | — | G | — | — | Authorized written basis; source/destination handover; preserve identity and history |
| PERM-015 | Edit own permitted contact fields | — | — | — | S | — | — | — | — | Verified contact change; official academic fields immutable by student |
| PERM-016 | Read faculty directory and assignment info | A | D | D | A | D | G | G | L | Limit public/directory fields; no personal HR data |
| PERM-017 | Read restricted faculty personal fields | — | G | S | — | — | G | G | — | Explicit grant outside self; no salary/bank records in scope |
| PERM-018 | Create or import faculty record | — | D | — | — | — | G | G | — | Validate employee ID; linked account provision requires separate permission |
| PERM-019 | Edit permitted own faculty profile | — | — | S | — | S | S | S | S | Official identity/designation changes require approved workflow |
| PERM-020 | Approve official faculty master changes | — | D | — | — | — | G | — | — | Retain effective dates and before/after audit |
| PERM-021 | Draft courses/enrollments and faculty allocations | — | D | — | — | — | G | G | G | Scoped lab assignment only; validation of scheme, hours and conflicts |
| PERM-022 | Approve/publish subject and faculty allocations | — | D | — | — | — | — | — | — | HOD approval; detect overlapping allocations; preserve prior semester |
| PERM-023 | View allocated courses, sections and enrollments | — | D | C | E | M | G | G | L | Student sees own enrollment; no other student marks |
| PERM-024 | Manage room resources and availability | — | D | — | — | — | G | G | L | Staff manage assigned facility; avoid capacity/conflict violations |
| PERM-025 | View published timetable and calendar | A | D | C | E | M | G | G | L | Faculty own schedule includes assigned duties; notifications audience-specific |
| PERM-026 | Draft/import/edit/generate timetable | — | D | — | — | — | G | — | — | Timetable coordinator grant; generated candidates optional; manual operating mode |
| PERM-027 | Approve/publish timetable version and changes | — | D | — | — | — | — | — | — | Conflict validation and effective date; publish only approved version |
| PERM-028 | Request room booking and check availability | — | D | C | G | G | G | G | L | Requests do not grant authority; only affected rooms and eligible requester |
| PERM-029 | Approve room booking/maintenance block | — | D | — | — | — | G | G | G | Room authority grant; detect overlaps |
| PERM-030 | View own workload and availability | — | D | S | — | S | G | G | — | Department aggregate separately authorized; no private leave documents |
| PERM-031 | Draft/assign/approve substitute | — | D | — | — | — | G | — | — | Manual assignment, recommendations; grant exact sessions with expiration; authorized approval |
| PERM-032 | Accept/reject own substitution | — | — | S | — | S | S | — | — | Target assigned staff only; substitution not effective until confirmation and required approval |
| PERM-033 | View roster/session for marking | — | D | C | — | — | G | — | G | Lab staff require distinct attendance-marking grant; active assignment including approved substitute |
| PERM-034 | Draft/submit attendance or import Excel | — | G | C | — | — | G | — | G | One session/student record; valid active faculty or explicit lab grant; no admin access by role alone |
| PERM-035 | View submitted attendance and eligibility | — | D | C | S | M | G | G | G | Student own; authorized academic records only; notifications and report permissions separate |
| PERM-036 | Edit submitted attendance within 24 hours | — | G | C | — | — | G | — | G | Only original authorized recorder or approved scoped successor; lock/deadline still apply |
| PERM-037 | Request attendance discrepancy/correction | — | D | C | S | M | G | G | G | Own or scoped records; reason and evidence; no direct locked overwrite |
| PERM-038 | Approve locked attendance correction or adjustment | — | D | — | — | — | G | — | — | Authorized approver; no self approval by default; separate actual attendance from adjustment |
| PERM-039 | Record/resolve offline synchronization conflict | — | G | C | — | — | G | — | G | Reauthorize online; scope, versions, expiry and locks enforced; unauthorized edits quarantined |
| PERM-040 | Configure assessment components and mapping | — | D | C | — | — | G | — | — | Scheme-bound, versioned config; approval for final rules |
| PERM-041 | Draft/import/submit marks | — | G | C | — | — | G | — | G | Assigned evaluator; zero, absent, pending, exempted distinct; valid maximum and rubric |
| PERM-042 | Read provisional or published assessment marks | — | D | C | S | M | G | G | G | Student only own submitted marks; mentor only assigned; no confidential cross-scope export |
| PERM-043 | Edit submission within 48 hours | — | G | C | — | — | G | — | G | Before final locking; authorized evaluator; audit prior values |
| PERM-044 | Submit marks discrepancy/correction request | — | D | C | S | M | G | G | — | Reason; student own records; no direct alteration by requester |
| PERM-045 | Verify, approve and lock final marks | — | D | — | — | — | G | — | — | HOD or authorized exam coordinator; final lock blocks ordinary edits; separation of duties |
| PERM-046 | Approve post-lock marks correction | — | D | — | — | — | G | — | — | Document reason, prior version, new approved calculation; no self-approval by default |
| PERM-047 | Draft exam schedule/seating/invigilation | — | D | — | — | — | G | G | — | Exam-specific permissions; enforce schedule conflicts |
| PERM-048 | Publish approved examination schedule | — | D | — | — | — | G | — | — | Authorized publication; student sees relevant schedule |
| PERM-049 | Record exam attendance and duties | — | G | G | — | — | G | G | — | Assigned invigilator/exam scope only |
| PERM-050 | Create/read restricted question paper or key | — | G | G | — | — | G | — | — | Explicit paper-level permission, release window, audit downloads; not ordinary study materials |
| PERM-051 | Enter/import university results and revisions | — | D | — | — | — | G | G | — | Validated authoritative result source; preserve grade/revaluation history |
| PERM-052 | Approve result verification and derived grades | — | D | — | — | — | G | — | — | Official rule version and evidence required; no invented marks |
| PERM-053 | View grades, credits, backlogs and eligibility | — | D | C | S | M | G | G | — | Scoped academic data; eligibility is advisory until official validation |
| PERM-054 | Create, schedule and publish assignment | — | G | C | — | — | G | — | — | Assigned subject faculty; deadline and marks configuration |
| PERM-055 | Submit individual/group work or resubmission | — | — | — | E | — | — | — | — | Enrolled student/team member; current deadline; receipts and history |
| PERM-056 | Record physical submission, late status and evaluation | — | G | C | — | — | G | — | G | Assigned evaluator; late physical evidence distinct from authorized acceptance |
| PERM-057 | View submission, feedback and published evaluation | — | G | C | S | M | G | — | G | Student own/team authorized result; mentor sees academic summary only by default |
| PERM-058 | Run similarity screening and review flags | — | G | C | — | — | G | — | — | Human review; provider authorization; do not expose other students' submissions |
| PERM-059 | Create and publish notes, quizzes, answer doubts | — | G | C | — | — | G | — | G | Subject-assigned staff; restricted question papers separate |
| PERM-060 | Read/download assigned materials and take quizzes | — | D | C | E | M | G | — | L | Published access only; no draft answer key; copyright permissions |
| PERM-061 | Post subject discussion or submit doubts | — | G | C | E | — | G | — | G | Enrolled/assigned participants; moderation; no confidential records in public forum |
| PERM-062 | Create lesson plan and update daily diary | — | G | C | — | — | G | — | G | Assigned subject/teaching session; source links to timetable/attendance |
| PERM-063 | Review and approve/revise teaching plan | — | D | — | — | — | G | — | — | Authorized reviewer; history retained |
| PERM-064 | View approved syllabus and teaching progress | — | D | C | E | M | G | — | L | Student published syllabus/progress, not faculty private remarks |
| PERM-065 | Allocate/reassign mentors | — | D | — | — | — | G | G | — | Manual or balanced recommendations; HOD/authorized coordinator confirmation |
| PERM-066 | View assigned student progress and risk flags | — | D | — | S | M | G | — | — | HOD aggregate or departmental academic scope; confidential counselling excluded |
| PERM-067 | Schedule meetings and request appointment | — | G | — | S | M | G | — | — | Mentee/mentor pair; authorized scheduling staff see appointment metadata only |
| PERM-068 | Create/update confidential counselling notes | — | G | — | — | M | G | — | — | Case-specific grant for non-mentor; reason and audit; not sent to parents |
| PERM-069 | Read confidential counselling notes | — | G | — | — | M | G | — | — | Only assigned mentor for authorized case or explicitly authorized personnel; stewarded exceptional access |
| PERM-070 | Manage improvement plans and follow-up | — | G | — | S | M | G | — | — | Student sees own shared plan; internal confidential notes excluded |
| PERM-071 | Submit identified or anonymous grievance/feedback | — | S | S | S | S | S | S | S | Anonymous route isolates identity; tracking token; no deanonymization in routine logs |
| PERM-072 | View own grievance and updates | — | S | S | S | S | S | S | S | For anonymous submission use confidential tracking token; no lists of other cases |
| PERM-073 | Triage/respond/resolve/escalate grievance | — | G | — | — | — | G | — | — | Assigned case only; conflicted party cannot handle own complaint; confidential attachments |
| PERM-074 | Design surveys and view feedback analysis | — | G | G | — | G | G | — | — | Survey scope and anonymity rules; aggregate low-count privacy controls |
| PERM-075 | Verify parent contact and communication consent | — | G | — | S | G | G | G | — | Student contact update with verification; no parent role/account assumed; record consent |
| PERM-076 | Send authorized academic notification or parent summary | — | G | G | — | M | G | G | — | Verified recipient, consent, limited information, no counselling/medical disclosure; audience checks |
| PERM-077 | Read delivery state/history | — | G | G | S | M | G | G | — | Assigned recipient/scope; sensitive message bodies access-controlled |
| PERM-078 | Create team/register project/proposal | — | — | — | E | — | G | — | — | Enrolled student team; team roster validation |
| PERM-079 | Approve team/proposal and allocate guide/panel | — | D | G | — | — | G | — | — | Guide and coordinator grant; authorized approval; reject conflict of interest |
| PERM-080 | Update milestones, submit reports and links | — | — | G | P | — | G | — | — | Project team/assigned guide; private repository links access-controlled |
| PERM-081 | Review project, evaluation, rubric and feedback | — | G | G | P | — | G | — | — | Guide/panel grant for evaluation; student own team sees published feedback only |
| PERM-082 | Approve final project marks/repository entry | — | D | G | — | — | G | — | — | Authorized evaluator/approver; integrate finalized project marks with IA |
| PERM-083 | Maintain own placement profile/resume | — | — | — | S | — | G | — | — | Student controls own profile; reviewer access limited to placement task |
| PERM-084 | Create company/opportunity and eligibility rules | — | D | — | — | — | G | G | — | Placement grant; apply verified criteria and human review |
| PERM-085 | View eligible openings and register | — | — | — | S | — | G | — | — | Offer only eligible audience; student registration own |
| PERM-086 | Track placement rounds/offers and intern progress | — | G | G | S | G | G | G | — | Student owns updates; designated reviewer verifies; offer/resume restricted |
| PERM-087 | Approve internship and publish placement statistics | — | D | G | — | — | G | — | — | Authorized internship guide/coordinator; aggregate statistics, no unapproved disclosure |
| PERM-088 | Submit own achievement/certificate evidence | — | — | — | S | — | G | — | — | Student submit; coordinator may record on behalf with provenance |
| PERM-089 | Verify achievement and activity points | — | D | G | — | — | G | — | — | Authorized faculty/coordinator verification; immutable history |
| PERM-090 | Manage clubs/workshops/events and registration | — | D | G | E | — | G | G | — | Club coordinator creates; student eligible registration and own participation; not cross-section private access |
| PERM-091 | Record event attendance/feedback and verify certificates | — | G | G | S | — | G | G | — | Event staff record; student own feedback; certificate issuance separate |
| PERM-092 | Submit/cancel own leave or OD request | — | S | S | S | S | S | S | S | Applicant owns request; category/attachments; cancellation after approval reviewed |
| PERM-093 | Verify/approve student leave within delegation | — | D | G | — | M | G | — | — | Mentor/class teacher explicit delegation and limits; outside limits escalated; no attendance conversion |
| PERM-094 | Approve faculty leave | — | D | — | — | — | — | — | — | HOD approval; no approval of own request; HOD own leave exceptional institutional authority pending |
| PERM-095 | Read leave status and scheduling impact | — | D | S | S | M | G | G | L | Only needed leave category/status or availability; medical files separate |
| PERM-096 | Read protected medical leave attachment | — | G | S | S | G | G | G | — | Owner or explicit case/purpose grant; no sharing with routine substitution staff |
| PERM-097 | Draft meeting agenda, attendance and minutes | — | D | P | — | P | G | G | P | Participants may contribute as assigned; meeting secretary grant |
| PERM-098 | Approve and publish official meeting minutes | — | D | — | — | — | G | — | — | Authorized chair/approver and audience; audit |
| PERM-099 | Draft/publish circular and maintain calendar | — | D | G | — | G | G | G | G | Explicit publishing grant; authorized audience and institution-level approval if cross-department |
| PERM-100 | Read audience notices/minutes/calendar and acknowledge | A | A | A | A | A | A | A | A | Only authorized published audience; acknowledge as self |
| PERM-101 | Maintain inventory, issue/return and stock | — | D | G | — | — | G | G | L | Assigned lab/office inventory authority; transactional stock quantities |
| PERM-102 | Report equipment fault and view own request | — | D | C | E | — | G | G | L | Assigned facility or own report; no procurement docs |
| PERM-103 | Approve disposal/transfer/stock verification | — | D | — | — | — | G | G | G | Delegated approval and separation of duties; physical verification evidence |
| PERM-104 | View authorized budget and expenditure | — | D | — | — | — | — | G | — | Only HOD and specifically authorized office staff; no admin default |
| PERM-105 | Create purchase/expense request and supporting evidence | — | D | — | — | — | — | G | — | Restricted finance scope; supplier, quotation, invoice; no payment execution |
| PERM-106 | Approve budget, purchase or expense | — | D | — | — | — | — | G | — | Authorized institutional limit; office grant only where institution allows; no self-approval |
| PERM-107 | Upload/read departmental document | — | G | G | G | G | G | G | G | Folder/object classification and explicit access; publicly published documents audience only |
| PERM-108 | Request/download own permitted certificate or letter | — | S | S | S | S | S | S | S | Eligible category; own request and document |
| PERM-109 | Manage templates and verify certificate requests | — | D | — | — | — | G | G | — | Authorized document staff; verify source details and template version |
| PERM-110 | Approve and issue/revoke certificate | — | D | — | — | — | G | G | — | Delegated authority, explicit category, authorized signature; auto only preapproved eligible category |
| PERM-111 | Assign/reassign tasks and set recurring schedule | — | D | — | — | — | G | — | — | HOD or delegated responsible coordinator; target authorized personnel |
| PERM-112 | Update own tasks and submit evidence | — | S | S | — | S | S | S | S | Assigned task; evidence permission; student task not in current administrative scope |
| PERM-113 | Review/approve tasks and report progress | — | D | — | — | — | G | — | — | Assigned approver; review evidence; audit |
| PERM-114 | Create scheme/program outcomes and mapping draft | — | D | C | — | — | G | — | — | Authorized course/program owner; versioned definitions |
| PERM-115 | Approve CO/PO/PSO mapping and attainment config | — | D | — | — | — | G | — | — | Approved institutional methodology; authorized reviewer |
| PERM-116 | Record assessment-level outcome evidence and surveys | — | G | C | E | — | G | — | G | Faculty source evidence; student survey participation only; anonymous answers protected |
| PERM-117 | Calculate/view attainment and corrective actions | — | D | C | — | — | G | — | — | Versioned formulas and evidence; no fabricated question-level marks |
| PERM-118 | Verify/approve/lock or correct attainment | — | D | — | — | — | G | — | — | Authorized approver, correction reason and audit |
| PERM-119 | Collect and prepare criterion/metric evidence | — | D | G | — | — | G | G | G | Criterion-specific evidence grant; automatic source authorization; redact sensitive data |
| PERM-120 | Review/approve evidence, report or corrective action | — | D | — | — | — | G | — | — | HOD approval for accreditation packet, delegated reviewer can verify |
| PERM-121 | Create/update own professional development evidence | — | D | S | — | S | S | G | S | Own staff evidence; coordinator or office may capture authorized records |
| PERM-122 | Verify faculty achievements and report contribution | — | D | — | — | — | G | G | — | Reviewer grant; verified versus unverified records distinguished |
| PERM-123 | Build course file and export approved audit records | — | D | C | — | — | G | G | G | Course/criterion assigned scope; restricted artifacts excluded unless separately authorized |
| PERM-124 | Open/customize own dashboard | S | S | S | S | S | S | S | S | Widgets use current role/scope; customization cannot grant data access |
| PERM-125 | Generate scoped report or authorized detail drilldown | G | D | C | S | M | G | G | L | Requires source read AND report permission, column and recipient restriction; sensitive data filtered |
| PERM-126 | Manage report templates, scheduling and distribution | G | D | — | — | — | G | G | — | Template/report-specific grants; reauthorize scheduled recipient and data at execution |
| PERM-127 | Read historical reports and export | G | D | C | S | M | G | G | L | Versioned source + entitlement checks at download; signed URL expires |
| PERM-128 | Configure approved automation rules | G | D | — | — | — | G | — | — | Domain-specific grants and reviewed settings; no arbitrary scripts or privileged bypass |
| PERM-129 | Review automation failures/corrections | G | D | G | — | G | G | G | G | Metadata only for system admin; record correction requires underlying permission and approval |
| PERM-130 | Review security/audit events and export authorized logs | I | D | — | — | — | G | — | — | Sensitive payloads masked; separate confidential read permission; append-only history |
| PERM-131 | Operate platform health/backups/restore/migrations | I | — | — | — | — | — | — | — | Operational permission separate from academic data reading; controlled recovery, audited dual control proposed |
| PERM-132 | Cache allowed timetable, roster and own pending drafts | — | G | C | E | — | G | — | G | Minimal scoped cache after enrollment/assignment check; no sensitive finalized grades/counselling/finance |
| PERM-133 | Manage own language/theme/accessibility preferences | S | S | S | S | S | S | S | S | Personal preferences only |
| PERM-134 | Configure institutional external integration settings | I | G | — | — | — | G | — | — | Authorized connector owner; secret references only, never return credentials |

## Exceptions and decision rules

- Account provisioning, approval and role assignment are separate. Never expose passwords or permit self-elevation. Mandatory MFA for HOD and Super Admin is enforced even through another role view.
- Delegated leave authority and limits, faculty leave exceptions, exam marks reviewers, certificate categories, cross-department transfers, finance limits and confidential-access conditions require SIET confirmation before production. Unknown authority never results in automatic approval.
- Evaluate department membership plus action-specific target: semester/course offering/section/lab batch/session or case. Do not derive authorization from client filters. Restrict file access according to purpose.
- For post-lock changes, high-sensitivity approvals and attendance/marks/attainment correction, require distinct requester and reviewer by default. Record official exception authority if institution confirms it. Never overwrite finalized history.
- Anonymous grievances use opaque tracking tokens with protected representations; routine audit payloads and reports must not identify anonymous submitters. Validate privacy and avoid claiming anonymity against all infrastructure-level inference.
- Public QR certificate verification is a separate rate-limited endpoint exposing only the approved minimum status, not the certificate file nor full record.
- Automation workers are service actors rather than ninth human role; use narrowly scoped capabilities, re-evaluate recipients/consent/data access at execution, and never inherit unrestricted admin rights.
- Sensitive operational recovery, key rotation, backup access and restore use controlled credentials, approval, auditing and separate operator authority. Do not export raw confidential contents through admin dashboards.
- No real data before institutional authorization. Apply retention and privacy policy to historical records; exclude unnecessary sensitive fields.

## Required verification scenarios

| Scenario | Expected result |
|---|---|
| Student modifies another student's attendance or guesses marks record ID | Denied, without existence or identifying leakage |
| Faculty attempts another course/section or expired substitute session | Denied; only active scoped assignment permits writes |
| Faculty edits attendance within 24h and again after lock/window | Valid edit audited; later request requires authorized correction |
| Faculty submits marks, student sees provisional result, reviewer locks before 48h | Provisional marked clearly; lock overrides editing window |
| Mentor reassigned or loses grant | Revoked access; no confidential note cache or historical blanket access |
| HOD attempts another department export or ungranted counselling access | Denied |
| Super Admin runs health check and requests confidential raw record | Operation allowed, academic content denied |
| Office user with student import grant attempts role elevation or marks lock | Denied |
| Lab staff marks attendance without specific session grant | Denied; grant enables only exact session |
| Complaint reviewer is subject of grievance | Refuse conflicted handling; route to independent authorized reviewer |
| Scheduled parent notification receives revoked consent or stale contact | Suppress; audit safe metadata |
| User changes dashboard/search/export filter to another department | No out-of-scope records or aggregate/filename leakage |
| Report recipient loses grant before execution/download | Reauthorize, deny distribution/download |
| Offline sync arrives after assignment expiration, conflicting edit, or lock | Reject or route to reviewer; no silent overwrite |
| User with two roles has one bounded grant | Grant union permits independently authorized actions only |
| Temporary role expires while logged in | New privileged operations denied through current authorization |
| Forged certificate ID | Generic verification result, rate limited; no personal details |
| Unsafe upload or cross-department object path | Reject or quarantine; signed links require current authorization |

Use PERM IDs in API contracts, RLS policies and test cases. Add object-level, field-level, concurrency and revocation tests before marking any permission implemented.
