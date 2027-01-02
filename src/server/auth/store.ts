import {buildTool,changeTool} from "../tools/service";
import {familyLogin,familyView,type FamilySession} from "../tools/family";
import {toolsFor,type Tool} from "@/shared/tools";
import { studentProgress, studentRecord } from "../integration/student-progress";
import { validResponsibility } from "@/shared/responsibilities";
import { dates as reportCalendar } from "../reports/sources";
import { change as reportingChange, due, tick, workspace, generateBatch, reportTasks } from "../reports/service";
import { track } from "../campus/grievances";
import { build, update } from "../campus/service";
import { allowed, type Area, type Upload } from "@/shared/campus";
import { enqueue, processDeliveries } from "../campus/parents";
import { validateCalendar } from "../campus/staff";
import { dashboardReader, assignMentor } from "../integration/overview";
import { assessments, changeAssessment } from "../assessments/service";
import { assessmentAccess } from "@/shared/assessments";
import { attendance, record } from "../attendance/service";
import { permittedRegister, type AcademicPins } from "../integration/attendance-links";
import { attendanceAccess } from "@/shared/attendance";
import { timetableAccess, type Calendar } from "@/shared/timetable";
import {
  timetable,
  changeSchedule,
  guardWeeks,
  personalNotices,
} from "../timetable/service";
import { courseAccess, type CourseState } from "@/shared/courses";
import {
  courseView,
  changeCourses,
  protectReferences,
} from "../courses/service";
import { academicAccess, type Catalogue } from "@/shared/academics";
import {
  showCatalogue,
  changeCatalogue,
  checkPreview,
  annotate,
  checkRecordWrites,
} from "../academics/catalogue";
import {
  empty,
  kindOf,
  project,
  reviewRows,
  mutate,
  requireThat,
  type Register,
} from "../records/register";
import { access, type Fields, type Kind } from "@/shared/records";
import type { HostedLogin } from "./hosted-auth";
import type { Provider } from "./supabase";
import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { Secret, TOTP } from "otpauth";
import {
  DIRECTORY_LIMIT,
  normalizeIdentifier,
  type Account,
  type PublicSession,
  type Role,
} from "./domain";
import {
  allowedRoles,
  directoryHistory,
  CSE,
  current,
  manages,
  privileged,
  type State,
  type Directory,
  type DirectoryFilter,
  type Delivery,
  type Audit,
} from "./policy";

const SESSION_MS = 8 * 60 * 60 * 1000;
const MINUTE = 60_000;
type Session = {
  accountId: string;
  grantId: string;
  csrf: string;
  expires: number;
  mfa: boolean;
  verifiedAt: number;
};
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const opaque = () => randomBytes(32).toString("base64url");
function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 64, (err, value) =>
      err ? reject(err) : resolve(value),
    ),
  );
}
function credentials(password: string) {
  const salt = randomBytes(16).toString("hex");
  return { salt, hash: scryptSync(password, salt, 64).toString("hex") };
}
function strong(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length >= 15 &&
    value.length <= 128
  );
}
function validStep(account: Account, code: unknown, now: number) {
  if (!account.totp || typeof code !== "string" || !/^\d{6}$/.test(code))
    return null;
  const otp = new TOTP({ secret: Secret.fromBase32(account.totp) });
  const delta = otp.validate({ token: code, timestamp: now, window: 1 });
  if (delta === null) return null;
  const step = Math.floor(now / 30000) + delta;
  return step > (account.lastStep ?? -1) ? step : null;
}
export type Login =
  | { token: string; session: PublicSession }
  | "rate-limit"
  | "mfa"
  | "temporary"
  | "weak"
  | null;
import { verification } from "../campus/documents";
export class SyntheticStore {
  verifyDocument(id: string) {
    return this.provider ? null : verification(this.state, id);
  }
  private families=new Map<string,FamilySession>();
  family(body:Record<string,unknown>){
    if(this.provider)return null;
    const now=this.clock();
    for(const [key,s] of this.families)if(s.until<=now)this.families.delete(key);
    if(typeof body.token==="string"){
      const key=digest(body.token);
      const session=this.families.get(key);
      if(body.logout===true){this.families.delete(key);return {signedOut:true};}
      const page=session&&familyView(this.state,now,session);
      if(!page)this.families.delete(key);
      return page??null;
    }
    if(this.limited("family")||this.families.size>=200||typeof body.identifier!=="string"||typeof body.code!=="string")return null;
    const s=familyLogin(this.state,now,body.identifier,body.code);
    if(!s)return null;
    const token=opaque();
    this.families.set(digest(token),s);
    return {token,page:familyView(this.state,now,s)};
  }
  tool(token:string|undefined,csrf:string,tool:Tool){
    const a=this.find(token);
    if(!a||this.provider||csrf!==a.session.csrf||!toolsFor(a.active).includes(tool))return null;
    return buildTool(this.state,a,this.clock(),tool).page;
  }
  updateTool(token:string|undefined,csrf:string,b:Record<string,unknown>){
    const a=this.find(token);
    requireThat(a&&!this.provider&&csrf===a.session.csrf);
    const next=structuredClone(this.state);
    const page=changeTool(next,a,this.clock(),b);
    this.commit(next);
    return page;
  }
  private sessions = new Map<string, Session>();
  private resets = new Map<string, { hash: string; expires: number }>();
  private limits = new Map<string, { count: number; until: number }>();
  private state: State;
  private index?: { source: Account[]; ids: Map<string, Account>; identifiers: Map<string, Account> };
  private accounts() {
    // The store replaces its account array on commit, rollback or external reload.
    const source = this.state.accounts;
    if (this.index?.source !== source) this.index = {
      source,
      ids: new Map(source.map((a) => [a.id, a])),
      identifiers: new Map(source.map((a) => [a.identifier, a])),
    };
    return this.index;
  }
  constructor(
    accounts: Account[],
    private clock = () => Date.now(),
    private persist: (next: State, messages: Delivery[]) => void = () => {},
    audit: Audit[] = [],
    private provider?: Provider,
    register?: Register,
    academics?: Catalogue,
    courses?: CourseState,
    calendar?: Calendar,
    attendanceData?: State["attendance"],
    gradebook?: State["assessments"],
    campus?: State["campus"],
    reporting?: State["reporting"],
    private linkedOverview = false,
    private linkedStudentProgress = false,
    private linkedAttendance?: AcademicPins,
    private linkedAssessment?: AcademicPins,
    private hostedLogin?: HostedLogin,
  ) {
    this.state = {
      accounts: structuredClone(accounts),
      audit,
      register,
      academics,
      courses,
      calendar,
      attendance: attendanceData,
      assessments: gradebook,
      campus,
      reporting,
    };
  }
  // Keep sessions only across a single known background tick with unchanged
  // credentials and grants. A skipped revision requires a fresh login.
  adoptWorkerRevision(state: State, previous: number) {
    const entry = state.audit.at(-1);
    if (entry?.action !== "reports.worker" || entry.actor !== "system" ||
        entry.subject !== String(previous) || state.audit.length <= this.state.audit.length ||
        JSON.stringify(state.accounts) !== JSON.stringify(this.state.accounts)) return false;
    this.state = state;
    return true;
  }

  // Stage writes on a private copy. Readers see the last acknowledged revision
  // while the database is committing. Session tokens never leave this process.
  async staged<T>(
    work: (draft: SyntheticStore) => T,
    save: (state: State, messages: Delivery[]) => Promise<void>,
  ): Promise<T> {
    const draft = new SyntheticStore([], this.clock);
    // A staged login must use the same provider as the owning store.
    draft.provider = this.provider;
    draft.hostedLogin = this.hostedLogin;
    draft.linkedOverview = this.linkedOverview;
    draft.linkedStudentProgress = this.linkedStudentProgress;
    draft.linkedAttendance = this.linkedAttendance;
    draft.linkedAssessment = this.linkedAssessment;
    draft.index = this.index;
    draft.state = this.state; // Domain writes clone state before mutations.
    draft.sessions = structuredClone(this.sessions);
    draft.resets = structuredClone(this.resets);
    draft.previews = structuredClone(this.previews);
    draft.limits = this.limits;
    let pending: { state: State; messages: Delivery[] } | undefined;
    draft.persist = (state, messages) => { pending = { state, messages }; };
    const output = await work(draft);
    if (pending) await save(pending.state, pending.messages);
    this.state = draft.state;
    this.index = draft.index;
    this.sessions = draft.sessions;
    this.resets = draft.resets;
    this.previews = draft.previews;
    return output;
  }
  get external() {
    return !!this.provider;
  }
  private commit(next: State, messages: Delivery[] = []) {
    if (next.campus) enqueue(next, this.clock());
    this.persist(next, messages);
    this.state = next;
  }
  private limited(bucket: string, max = 12) {
    const now = this.clock();
    let use = this.limits.get(bucket);
    if (!use || use.until <= now) {
      use = { count: 0, until: now + MINUTE };
      this.limits.set(bucket, use);
    }
    return ++use.count > max;
  }
  private invalidate(id: string) {
    this.resets.delete(id);
    for (const [key, s] of this.sessions)
      if (s.accountId === id) this.sessions.delete(key);
  }
  async login(
    identifier: unknown,
    password: unknown,
    code?: unknown,
    replacement?: unknown,
  ): Promise<Login> {
    // Reserve a slot before any asynchronous verification. Failed, incomplete
    // and in-flight attempts share the original one-minute budget.
    if (this.limited("login")) return "rate-limit";
    const reservation = this.limits.get("login")!;
    const result = await this.authenticate(identifier, password, code, replacement);
    if (result && typeof result !== "string") reservation.count--;
    return result;
  }
  private async authenticate(
    identifier: unknown, password: unknown, code?: unknown, replacement?: unknown,
  ): Promise<Login> {
    const normalized = normalizeIdentifier(identifier);
    if (
      !normalized ||
      typeof password !== "string" ||
      !password ||
      password.length > 128
    )
      return null;
    const candidate = this.accounts().identifiers.get(normalized);
    if (candidate && this.limited("user/" + candidate.id)) return "rate-limit";
    if (this.provider) {
      if (!candidate || candidate.temporary) return null;
      const grants = current(candidate, this.clock());
      if (!grants.length) return null;
      const needsMfa = grants.some((g) => privileged(g.role));
      const verdict = await this.provider(normalized, password, needsMfa, code);
      if (verdict !== "verified") return verdict;
      return this.issue(candidate, grants[0].id, needsMfa, 5 * MINUTE);
    }
    const computed = await derive(password, candidate?.salt ?? "0".repeat(32));
    // Recheck current state after asynchronous password verification.
    const account = candidate && this.accounts().ids.get(candidate.id);
    const now = this.clock();
    if (
      !account ||
      !timingSafeEqual(computed, Buffer.from(account.hash, "hex"))
    )
      return null;
    const grants = current(account, now);
    if (!grants.length) return null;
    const mfa = grants.some((g) => privileged(g.role));
    if (account.temporary && !replacement) return "temporary";
    if (account.temporary && (!strong(replacement) || replacement === password))
      return "weak";
    const step = mfa ? validStep(account, code, now) : null;
    if (mfa && step === null) return "mfa";
    for (const [key, s] of this.sessions)
      if (s.expires <= now) this.sessions.delete(key);
    if (this.sessions.size >= 200) return "rate-limit";
    let subject: string | null = null;
    if (this.hostedLogin) {
      const secret = account.temporary && strong(replacement) ? replacement : password;
      subject = await this.hostedLogin(account, secret, !!account.temporary);
      if (!subject || (account.hosted && account.hosted.subject !== subject)) return null;
    }
    if (account.temporary || mfa || (subject && account.hosted?.salt !== account.salt)) {
      const next = structuredClone(this.state);
      const target = next.accounts.find((a) => a.id === account.id)!;
      if (step !== null) target.lastStep = step;
      if (account.temporary && strong(replacement)) {
        Object.assign(target, credentials(replacement), {
          temporary: false,
          revision: (account.revision ?? 0) + 1,
        });
        next.audit.push({
          at: now,
          actor: account.identifier,
          subject: account.identifier,
          action: "first-login",
          reason: "Temporary password replaced",
        });
      }
      if (subject) target.hosted = {subject, salt: target.salt};
      this.commit(next);
      if (account.temporary) this.invalidate(account.id);
    }
    return this.issue(account, grants[0].id, mfa, SESSION_MS);
  }
  private issue(
    account: Account,
    grantId: string,
    mfa: boolean,
    duration: number,
  ): Login {
    const now = this.clock();
    for (const [key, s] of this.sessions)
      if (s.expires <= now) this.sessions.delete(key);
    if (this.sessions.size >= 200) return "rate-limit";
    const token = opaque();
    this.sessions.set(digest(token), {
      accountId: account.id,
      grantId,
      csrf: opaque(),
      expires: now + duration,
      verifiedAt: now,
      mfa,
    });
    const session = this.read(token);
    return session ? { token, session } : null;
  }
  private find(token: string | undefined) {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const key = digest(token),
      session = this.sessions.get(key);
    if (!session) return null;
    const account = this.accounts().ids.get(session.accountId);
    const grants = account ? current(account, this.clock()) : [];
    const active = grants.find((g) => g.id === session.grantId);
    if (
      !account ||
      !active ||
      account.temporary ||
      session.expires <= this.clock() ||
      (!session.mfa && grants.some((g) => privileged(g.role)))
    ) {
      this.sessions.delete(key);
      return null;
    }
    return { key, session, account, active, grants };
  }
  read(token: string | undefined): PublicSession | null {
    const auth = this.find(token);
    if (!auth) return null;
    return {
      expires: Math.min(auth.session.expires, auth.active.expires ?? Infinity),
      name: auth.account.name,
      identifier: auth.account.identifier,
      active: auth.active,
      grants: auth.grants,
      csrf: auth.session.csrf,
    };
  }
  private previews = new Map<
    string,
    { key: string; csrf: string; kind: Kind; expires: number; rows: Fields[] }
  >();
  campus(token: string | undefined, csrf: string, area: Area, date?: string) {
    const a = this.find(token);
    if (
      this.provider ||
      !a ||
      a.session.csrf !== csrf ||
      !allowed(a.active).includes(area)
    )
      return null;
    const { screen, downloads } = build(
      this.state,
      a,
      this.clock(),
      area,
      date,
    );
    return { screen, downloads };
  }
  changeCampus(
    token: string | undefined,
    csrf: string,
    b: Record<string, unknown>,
    files: Upload[],
  ) {
    const a = this.find(token);
    requireThat(!this.provider && a && a.session.csrf === csrf);
    const next = structuredClone(this.state);
    if (b.area === "grievances" && b.command === "track") {
      const ctx = build(next, a, this.clock(), "grievances");
      const token = (b.values as Record<string, unknown>)?.token;
      requireThat(typeof token === "string" && ctx.commands.has("track"));
      track(ctx, token);
      return ctx.screen;
    }
    update(next, a, this.clock(), b, files);
    const { screen } = build(
      next,
      a,
      this.clock(),
      b.area as Area,
      b.date as string,
    );
    this.commit(next);
    return screen;
  }
  runDueReports() {
    const now = this.clock();
    if (this.provider) return;
    const scheduled = due(this.state, now).length;
    if (!scheduled && !this.state.campus?.events.some(e => e.kind === "message")) return;
    const next = structuredClone(this.state);
    const result = processDeliveries(next, now);
    if (!scheduled && !Object.values(result).some(Boolean)) return;
    if (scheduled) tick(next, now);
    if (Object.values(result).some(Boolean))
      next.audit.push({ at:now, actor:"system", action:"parents.worker", subject:"simulated",
        reason:result.simulated + " simulated, " + result.deferred + " deferred, " + result.exhausted + " need review" });
    this.commit(next);
  }
  reportDates(token: string | undefined, csrf: string) {
    const a = this.find(token);
    requireThat(!this.provider && a && a.session.csrf === csrf);
    return reportCalendar(this.state, a, this.clock());
  }
  reportCentre(token: string | undefined, csrf: string, spec?: unknown) {
    const a = this.find(token);
    requireThat(!this.provider && a && a.session.csrf === csrf);
    this.runDueReports();
    return workspace(this.state, a, this.clock(), spec, this.dashboard);
  }
  reportBatch(token: string | undefined, csrf: string, body: Record<string, unknown>) {
    const a = this.find(token);
    requireThat(!this.provider && a && a.session.csrf === csrf);
    const next = structuredClone(this.state);
    const n = this.clock();
    const reports = generateBatch(next, a, n, body);
    requireThat(Buffer.byteLength(JSON.stringify(next)) < 200 * 1024 * 1024, "Storage limit reached.");
    this.commit(next);
    return reports;
  }
  reportAction(token: string | undefined, csrf: string, body: Record<string, unknown>) {
    const a = this.find(token);
    requireThat(!this.provider && a && a.session.csrf === csrf);
    const next = structuredClone(this.state);
    const output = reportingChange(next, a, this.clock(), body);
    requireThat(Buffer.byteLength(JSON.stringify(next)) < 200 * 1024 * 1024, "Storage limit reached.");
    this.commit(next);
    return output;
  }
  private progressActor(token: string | undefined, csrf: string) {
    const actor = this.find(token);
    if (!actor || actor.session.csrf !== csrf || actor.active.role !== "student" ||
        actor.active.department?.id !== CSE.id ||
        (this.provider && !(this.linkedOverview && this.linkedStudentProgress))) return null;
    return actor;
  }
  hasStudentProgress(token: string | undefined, csrf: string) {
    const actor = this.progressActor(token, csrf);
    return !!actor && !!studentRecord(this.state, actor.account.id);
  }
  studentStatement(token: string | undefined, csrf: string) {
    const actor = this.progressActor(token, csrf);
    return actor ? studentProgress(this.state, actor, this.clock()) : null;
  }
  private dashboard = dashboardReader();
  overview(token: string | undefined, csrf: string) {
    const actor = this.find(token);
    if (!actor || (this.provider && !this.linkedOverview) || actor.session.csrf !== csrf) return null;
    if (this.provider && actor.active.role === "student" &&
        !studentRecord(this.state, actor.account.id)) return null;
    const now = this.clock();
    const result = this.dashboard(this.state, actor, now);
    if (!this.provider) {
      result.tasks.push(...reportTasks(this.state, actor, now));
      return result;
    }
    // Linked dashboards omit personal directory data. Academic registers
    // require independent bindings and permission checks. Directory
    // rows, mentor lists, account provisioning, and module links stay local.
    return {...result, metrics:result.metrics.filter(m=>m.label!=="My mentees"), students:[], mentors:[], unlinked:[], mentees:[], tasks:[], circulars:[],
      progress:actor.active.role === "student" ? result.progress : []};
  }
  updateOverview(
    token: string | undefined,
    csrf: string,
    body: Record<string, unknown>,
  ) {
    const actor = this.find(token);
    requireThat(
      actor &&
        !this.provider &&
        actor.session.csrf === csrf &&
        actor.session.mfa &&
        access(actor.active) === "review",
    );
    const next = structuredClone(this.state),
      now = this.clock(),
      messages: Delivery[] = [];
    requireThat(next.register);
    if (body.action === "mentor") assignMentor(next, actor, body, now);
    else {
      const { records, reason } = body;
      requireThat(
        body.action === "provision" &&
          Array.isArray(records) &&
          records.length &&
          records.length <= 25,
        "Choose 1–25 records at a time.",
      );
      requireThat(
        typeof reason === "string" &&
          reason.trim().length >= 3 &&
          reason.length <= 200,
        "Give the verification reason.",
      );
      requireThat(
        next.accounts.length + records.length <= DIRECTORY_LIMIT,
        "This operation would exceed the directory limit of " + DIRECTORY_LIMIT + " accounts.",
      );
      for (const r of records) {
        requireThat(r && typeof r === "object");
        const p = next.register.people.find((x) => x.id === r.id);
        requireThat(
          p &&
            !p.archived &&
            !p.pending &&
            !p.owner &&
            p.data.status === "active" &&
            p.revision === r.revision &&
            (p.kind === "faculty" || +p.data.semester >= 3),
          "The roster changed. Review your selection.",
        );
        const identifier = normalizeIdentifier(p.data.identifier);
        requireThat(
          identifier &&
            identifier === p.data.identifier &&
            !next.accounts.some((a) => a.identifier === identifier),
          "Account exists or identifier is invalid. Use the records directory to link existing accounts.",
        );
        const value = opaque();
        next.accounts.push({
          id: randomUUID(),
          identifier,
          name: p.data.name,
          temporary: true,
          ...credentials(value),
          grants: [{ id: randomUUID(), role: p.kind, department: CSE }],
        });
        messages.push({ identifier, kind: "temporary", value });
        mutate(
          next.register,
          next.accounts,
          actor,
          { action: "link", id: p.id, revision: p.revision, reason },
          now,
        );
        next.audit.push({
          at: now,
          action: "bulk-provision",
          actor: actor.account.identifier,
          subject: identifier,
          department: CSE.id,
          role: "hod",
          reason,
        });
      }
    }
    this.commit(next, messages);
    return this.overview(token, csrf);
  }
  private assessmentActor(token: string | undefined) {
    const actor = this.find(token);
    if (!actor || !assessmentAccess(actor.active)) return null;
    if (this.provider && (!this.linkedOverview || !this.linkedAssessment ||
        !permittedRegister("assessment",this.state,this.linkedAssessment,actor.account,actor.active,this.clock())))
      return null;
    return actor;
  }
  hasAssessments(token: string | undefined) {
    return !!this.assessmentActor(token);
  }
  assessments(token: string | undefined) {
    const actor = this.assessmentActor(token);
    return actor ? assessments(this.state, actor, this.clock()) : null;
  }
  updateAssessments(
    token: string | undefined,
    csrf: string,
    body: Record<string, unknown>,
  ) {
    const actor = this.assessmentActor(token);
    requireThat(actor && actor.session.csrf === csrf);
    const next = structuredClone(this.state);
    changeAssessment(next, actor, body, this.clock());
    this.commit(next);
    return this.assessments(token);
  }
  private attendanceActor(token: string | undefined) {
    const actor = this.find(token);
    if (!actor || !attendanceAccess(actor.active)) return null;
    if (this.provider && (!this.linkedOverview || !this.linkedAttendance ||
        !permittedRegister("attendance",this.state,this.linkedAttendance,actor.account,actor.active,this.clock())))
      return null;
    return actor;
  }
  hasAttendance(token: string | undefined) {
    return !!this.attendanceActor(token);
  }
  attendance(token: string | undefined) {
    const actor = this.attendanceActor(token);
    if (!actor) return null;
    return {
      ...attendance(this.state, actor, this.clock()),
      expires: Math.min(
        actor.active.expires ?? Infinity,
        actor.session.expires,
      ),
    };
  }
  updateAttendance(
    token: string | undefined,
    csrf: string,
    body: Record<string, unknown>,
  ) {
    const actor = this.attendanceActor(token);
    requireThat(actor && actor.session.csrf === csrf);
    const next = structuredClone(this.state);
    const result = record(next, actor, body, this.clock());
    if (result === "applied") this.commit(next);
    return { result, view: this.attendance(token) };
  }
  weekUpdates(token: string | undefined) {
    const actor = this.find(token);
    return !actor || this.provider ? null : personalNotices(this.state, actor);
  }
  schedule(token: string | undefined, day?: unknown) {
    const actor = this.find(token);
    if (!actor || this.provider || !timetableAccess(actor.active)) return null;
    return timetable(this.state, actor, day, this.clock());
  }
  updateSchedule(
    token: string | undefined,
    csrf: string,
    body: Record<string, unknown>,
  ) {
    const actor = this.find(token);
    requireThat(!this.provider && actor && actor.session.csrf === csrf);
    const next = structuredClone(this.state);
    const preview = changeSchedule(next, actor, body, this.clock());
    if (preview) return preview;
    validateCalendar(next);
    this.commit(next);
    return this.schedule(token, body.week);
  }
  courses(token: string | undefined) {
    const actor = this.find(token);
    if (!actor || this.provider || !courseAccess(actor.active)) return null;
    return courseView(this.state, actor, this.clock());
  }
  updateCourses(
    token: string | undefined,
    csrf: string,
    body: Record<string, unknown>,
  ) {
    const actor = this.find(token);
    requireThat(!this.provider && actor && actor.session.csrf === csrf);
    const next = structuredClone(this.state);
    changeCourses(next, actor, body, this.clock());
    if (body.action === "approve") {
      guardWeeks(next, this.clock());
      validateCalendar(next);
    }
    this.commit(next);
    return this.courses(token);
  }
  academicView(token: string | undefined) {
    const actor = this.find(token);
    if (!actor || this.provider || !academicAccess(actor.active)) return null;
    return showCatalogue(this.state, actor, this.clock());
  }
  changeAcademics(
    token: string | undefined,
    csrf: string,
    body: Record<string, unknown>,
  ) {
    const actor = this.find(token);
    requireThat(!this.provider && actor && actor.session.csrf === csrf);
    const next = structuredClone(this.state);
    changeCatalogue(next, actor, body, this.clock());
    this.commit(next);
    return this.academicView(token);
  }
  records(token: string | undefined) {
    const actor = this.find(token);
    if (!actor || this.provider || !access(actor.active)) return null;
    return annotate(
      project(this.state.register ?? empty(), actor),
      this.state,
      this.clock(),
    );
  }
  preview(token: string | undefined, csrf: string, kind: Kind, raw: unknown) {
    const actor = this.find(token);
    requireThat(
      !this.provider &&
        actor &&
        actor.session.csrf === csrf &&
        access(actor.active) === "review",
    );
    const report = reviewRows(this.state.register ?? empty(), kind, raw);
    if (kind === "student") checkPreview(report, this.state, this.clock());
    const now = this.clock();
    for (const [ticket, preview] of this.previews)
      if (preview.key === actor.key || preview.expires <= now)
        this.previews.delete(ticket);
    if (!report.errors.length) {
      requireThat(this.previews.size < 20, "Too many previews. Retry later.");
      report.ticket = opaque();
      this.previews.set(report.ticket, {
        key: actor.key,
        csrf,
        kind,
        expires: now + 10 * MINUTE,
        rows: structuredClone(report.rows),
      });
    }
    return report;
  }
  changeRecords(
    token: string | undefined,
    csrf: string,
    body: Record<string, unknown>,
  ) {
    const actor = this.find(token);
    requireThat(
      !this.provider &&
        actor &&
        actor.session.csrf === csrf &&
        access(actor.active),
    );
    const next = structuredClone(this.state),
      now = this.clock();
    next.register ??= empty();
    const ticket = typeof body.ticket === "string" ? body.ticket : "";
    const preview = this.previews.get(ticket);
    if (body.action === "import") {
      requireThat(
        preview &&
          preview.key === actor.key &&
          preview.csrf === csrf &&
          preview.kind === kindOf(body.kind) &&
          preview.expires > now,
        "Preview this file again before importing.",
      );
    }
    mutate(next.register, next.accounts, actor, body, now, preview?.rows);
    if (body.action === "approve") {
      const prior = this.state.register?.people.find((p) => p.id === body.id);
      const after = next.register.people.find((p) => p.id === body.id);
      if (prior && after && prior.data.mentor !== after.data.mentor)
        (next.register.mentoring ??= []).push({
          student: after.id,
          grant: null,
          by: actor.account.id,
          at: now,
          reason: "Mentor reference changed",
        });
    }
    checkRecordWrites(this.state, next, now);
    protectReferences(this.state, next);
    const disabled = next.accounts.filter(
      (a, i) => a.disabled && !this.state.accounts[i].disabled,
    );
    this.commit(next);
    if (ticket && body.action === "import") this.previews.delete(ticket);
    for (const a of disabled) this.invalidate(a.id);
    return this.records(token);
  }
  switch(token: string | undefined, csrf: string, grantId: string) {
    const auth = this.find(token);
    if (
      !auth ||
      auth.session.csrf !== csrf ||
      !auth.grants.some((g) => g.id === grantId)
    )
      return null;
    auth.session.grantId = grantId;
    auth.session.csrf = opaque();
    return this.read(token);
  }
  logout(token: string | undefined, csrf: string) {
    const auth = this.find(token);
    return (
      !!auth && auth.session.csrf === csrf && this.sessions.delete(auth.key)
    );
  }
  requestRecovery(identifier: unknown) {
    if (this.provider || this.limited("recovery", 6)) return;
    const account = this.accounts().identifiers.get(normalizeIdentifier(identifier) ?? "");
    const now = this.clock();
    if (!account || !current(account, now).length) return;
    const value = opaque();
    this.persist(this.state, [
      { identifier: account.identifier, kind: "recovery", value },
    ]);
    this.resets.set(account.id, {
      hash: digest(value),
      expires: now + 15 * MINUTE,
    });
  }
  recover(
    identifier: unknown,
    token: unknown,
    password: unknown,
    code?: unknown,
  ) {
    if (
      this.provider ||
      this.limited("complete") ||
      !strong(password) ||
      typeof token !== "string"
    )
      return false;
    const next = structuredClone(this.state);
    const account = next.accounts.find(
      (a) => a.identifier === normalizeIdentifier(identifier),
    );
    const now = this.clock();
    if (!account || !current(account, now).length) return false;
    const reset = this.resets.get(account.id);
    if (
      !reset ||
      reset.expires <= now ||
      !timingSafeEqual(Buffer.from(reset.hash), Buffer.from(digest(token)))
    )
      return false;
    if (current(account, now).some((g) => privileged(g.role))) {
      const step = validStep(account, code, now);
      if (step === null) return false;
      account.lastStep = step;
    }
    Object.assign(account, credentials(password), {
      temporary: false,
      revision: (account.revision ?? 0) + 1,
    });
    next.audit.push({
      at: now,
      actor: account.identifier,
      subject: account.identifier,
      action: "recovery",
      reason: "Single-use recovery completed",
    });
    this.commit(next);
    this.invalidate(account.id);
    return true;
  }
  directory(token: string | undefined, filter?: DirectoryFilter): Directory | null {
    const auth = this.find(token);
    if (
      this.provider ||
      !auth ||
      !auth.session.mfa ||
      !privileged(auth.active.role)
    )
      return null;
    const now = this.clock();
    const query = filter?.query.trim() ?? "";
    const needle = query.toLowerCase();
    const ending = filter?.ending ?? false;
    const matches = this.state.accounts.filter((a) =>
      manages(auth.active, a, now) &&
      (!needle || a.identifier.toLowerCase().includes(needle) || a.name.toLowerCase().includes(needle)) &&
      (!ending || current(a, now).some(g => g.expires !== undefined && g.expires <= now + 7 * 86400000))
    );
    const size = 50, total = matches.length, pages = Math.max(1, Math.ceil(total / size));
    const page = Math.min(pages, Math.max(1, filter?.page ?? 1));
    const accounts = matches.slice((page - 1) * size, page * size)
      .map((a) => {
        const editable = a.id !== auth.account.id && !a.disabled;
        return {
          identifier: a.identifier,
          name: a.name,
          disabled: !!a.disabled,
          revision: a.revision ?? 0,
          roles: current(a, now),
          options: editable ? allowedRoles(auth.active, a, now) : [],
          editable,
        };
      });
    const audit = directoryHistory(this.state.audit, auth.active);
    return { asOf: now, accounts, audit, total, page, pages, query, ending };
  }
  manage(
    token: string | undefined,
    csrf: string,
    input: Record<string, unknown>,
  ) {
    const auth = this.find(token);
    if (
      this.provider ||
      !auth ||
      auth.session.csrf !== csrf ||
      !auth.session.mfa ||
      !privileged(auth.active.role)
    )
      return false;
    const identifier = normalizeIdentifier(input.identifier);
    const { action, reason } = input;
    if (
      !identifier ||
      identifier === auth.account.identifier ||
      typeof reason !== "string" ||
      reason.trim().length < 3 ||
      reason.length > 200 ||
      typeof action !== "string"
    )
      return false;
    if (auth.active.role === "hod" && auth.active.department?.id !== CSE.id)
      return false;
    const now = this.clock(),
      next = structuredClone(this.state),
      messages: Delivery[] = [];
    let target = next.accounts.find((a) => a.identifier === identifier);
    let role: Role | undefined;
    let assignment: Pick<Audit,"scope" | "expires"> = {};
    const actor = auth.account.identifier;
    if (action === "provision") {
      if (
        target ||
        next.accounts.length >= DIRECTORY_LIMIT ||
        typeof input.name !== "string" ||
        !input.name.trim() ||
        input.name.length > 80 ||
        (input.role !== "student" && input.role !== "faculty")
      )
        return false;
      role = input.role;
      const value = opaque();
      target = {
        id: randomUUID(),
        identifier,
        name: input.name.trim(),
        temporary: true,
        ...credentials(value),
        grants: [{ id: randomUUID(), role, department: CSE }],
      };
      next.accounts.push(target);
      messages.push({ identifier, kind: "temporary", value });
    } else {
      if (
        !target ||
        target.disabled ||
        input.revision !== (target.revision ?? 0) ||
        !manages(auth.active, target, now)
      )
        return false;
      if (action === "deactivate") target.disabled = true;
      else if (action === "reset") {
        const value = opaque();
        Object.assign(target, credentials(value), { temporary: true });
        messages.push({ identifier, kind: "temporary", value });
      } else if (action === "grant") {
        role = allowedRoles(auth.active, target, now).find(
          (r) => r === input.role,
        );
        if (
          !role ||
          (role !== "admin" &&
            !current(target, now).some((g) => g.department?.id === CSE.id)) ||
          typeof input.expires !== "number" ||
          !Number.isSafeInteger(input.expires) ||
          input.expires <= now ||
          input.expires > 8640000000000000 ||
          typeof input.scope !== "string" ||
          !input.scope.trim() ||
          input.scope.length > 100
        )
          return false;
        const scope = input.scope.trim();
        if (!validResponsibility(role, scope)) return false;
        assignment = { scope, expires:input.expires };
        if (
          current(target, now).some(
            (g) =>
              g.role === role &&
              g.department?.id === CSE.id &&
              g.scope === scope,
          )
        )
          return false;
        if (
          privileged(role) &&
          !current(target, now).some((g) => privileged(g.role))
        ) {
          target.totp = new Secret({ size: 20 }).base32;
          delete target.lastStep;
          messages.push({ identifier, kind: "enrollment", value: target.totp });
        }
        target.grants.push({
          id: randomUUID(),
          role,
          scope,
          expires: input.expires,
          department: role === "admin" ? null : CSE,
        });
      } else if (action === "revoke") {
        const grant = current(target, now).find((g) => g.id === input.grantId);
        if (
          !grant ||
          (privileged(grant.role) && auth.active.role !== "admin") ||
          ["student", "faculty"].includes(grant.role) ||
          current(target, now).length <= 1
        )
          return false;
        role = grant.role;
        assignment = { scope:grant.scope, expires:grant.expires };
        grant.revoked = now;
      } else return false;
    }
    if (
      (role && privileged(role)) ||
      current(
        this.state.accounts.find((a) => a.id === target.id) ?? target,
        now,
      ).some((g) => privileged(g.role))
    ) {
      if (now - auth.session.verifiedAt >= 5 * MINUTE) return false;
    }
    target.revision = (target.revision ?? 0) + 1;
    next.audit.push({
      at: now,
      actor,
      action,
      subject: identifier,
      reason: reason.trim(),
      ...assignment,
      role,
      department: auth.active.department?.id,
    });
    this.commit(next, messages);
    this.invalidate(target.id);
    return true;
  }
}
