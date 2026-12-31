import { describe, expect, it } from "vitest";
import { ROLES, type Grant, type Role } from "@/server/auth/domain";
import { activeGrant, CSE, directoryHistory, type State } from "@/server/auth/policy";
import { build, update } from "@/server/campus/service";
import { authorize, sources } from "@/server/reports/sources";
import { hash } from "@/server/campus/core";
import { access } from "@/shared/records";
import { assessmentAccess } from "@/shared/assessments";
import { attendanceAccess } from "@/shared/attendance";
import { courseAccess } from "@/shared/courses";
import { academicAccess } from "@/shared/academics";
import { timetableAccess } from "@/shared/timetable";
import { allowed } from "@/shared/campus";
import { choices, expiryIST, validResponsibility } from "@/shared/responsibilities";

const now = Date.parse("2026-10-05T09:00:00+05:30");
function fixture(role: Role, scope?: string) {
  const active: Grant = {role, scope, id:"grant",department:role === "admin" ? null : CSE, expires:now+60000};
  const account = { id:"staff", identifier:"SYN-001", name:"Synthetic",
    grants:[{...active}], salt:"", hash:"" };
  const state: State = {accounts:[account],audit:[]};
  return {actor:{account,active},state};
}

// Deliberate expectations independent of the permission helpers under test.
const matrix = {
  hod: ["review","review","review","review","hod","review"],
  admin: [null,"prepare","catalogue",null,null,null],
  student: ["own","read","student","student","student","student"],
  faculty: ["own","read","faculty","faculty","faculty","faculty"],
  coordinator: [null,"read",null,null,null,null],
  mentor: [null,"read",null,null,null,null],
  office: [null,"read",null,null,null,null],
  lab: [null,"read",null,null,null,null],
};
function rights(g: Grant) {
  return [access(g),academicAccess(g),courseAccess(g),timetableAccess(g),
    attendanceAccess(g),assessmentAccess(g)];
}

describe("Role boundaries",()=>{
  it.each(ROLES)("%s keeps base rights separate from delegated activities",role=>{
    const {actor} = fixture(role);
    const g = actor.active;
    expect(rights(g)).toEqual(matrix[role]);
    expect(allowed(g).includes("budget")).toBe(role === "hod");
    expect(allowed(g).includes("mentoring")).toBe(["student","hod","mentor"].includes(role));
    expect(allowed(g).includes("grievances")).toBe(["student","hod","mentor","faculty"].includes(role));
    const foreign = {...g,department:{...CSE,id:"another"}};
    expect(rights(foreign)).toEqual([null,null,null,null,null,null]);
    expect(allowed(foreign)).toEqual([]);
    if(role === "admin") expect(sources(actor).map(s=>s.id)).toEqual(["overview","tasks"]);
  });

  it.each(ROLES)("%s loses authorization on expiry, revocation, disablement or password reset",role=>{
    const {actor} = fixture(role);
    const {active,account} = actor;
    expect(activeGrant(account,active,now)).toBe(true);
    expect(()=>authorize(actor,now)).not.toThrow();
    expect(()=>authorize(actor,now+60000)).toThrow();
    for (const flag of [{temporary:true},{disabled:true},{grants:[{...active,revoked:now}]}])
      expect(()=>authorize({...actor,account:{...account,...flag}},now)).toThrow();
  });

  it("matches the complete context before building screens or accepting operation receipts",()=>{
    const {actor,state} = fixture("coordinator","exams:manage");
    const body = {key:"abcdefghijklmnop",area:"exams",command:"review",date:"2026-10-05"};
    const receipt = hash([actor.account.id, actor.active.id, body.key]);
    state.campus = {events:[], receipts:{[receipt]:hash([body,[]])}};
    expect(()=>build(state,actor,now,"exams")).not.toThrow();
    expect(()=>update(state,actor,now,body)).not.toThrow();
    for (const change of [{role:"hod" as const},{scope:"placements:manage"},
        {department:{...CSE,id:"other"}},{expires:now+90000}]) {
      const account = {...actor.account,grants:[{...actor.active,...change}]};
      const stale = {...actor,account};
      expect(()=>build(state,stale,now,"exams")).toThrow();
      expect(()=>update(state,stale,now,body)).toThrow();
      expect(()=>authorize(stale,now)).toThrow();
    }
  });

  it("keeps specialist authority within the selected assignment",()=>{
    const as = (role:Role,scope:string)=>fixture(role,scope).actor.active;
    const reviewer = as("coordinator","assessments:review");
    expect(assessmentAccess(reviewer)).toBe("review");
    expect(allowed(reviewer)).not.toContain("exams");
    expect(assessmentAccess(as("coordinator","exams:manage"))).toBeNull();
    expect(allowed(as("coordinator","grievances:academic"))).toContain("grievances");
    expect(allowed(as("coordinator","grievances:unknown"))).not.toContain("grievances");
    expect(allowed(as("office","budget:manage"))).toContain("budget");
    expect(access(as("office","budget:manage"))).toBeNull();
    expect(access(as("office","records:prepare"))).toBe("prepare");
    expect(courseAccess(as("lab","lab:assigned"))).toBeNull();
    expect(courseAccess(as("lab","courses:prepare"))).toBe("plan");
    expect(academicAccess({...as("office","handover:send"),department:{...CSE,id:"synthetic-first-year"}})).toBe("send");
    expect(validResponsibility("office","handover:send")).toBe(false);
    for(const role of ["coordinator","lab","office"] as const) {
      expect(validResponsibility(role,"unknown")).toBe(false);
      expect(validResponsibility(role,"constructor")).toBe(false);
      for(const [scope] of choices(role)) expect(validResponsibility(role,scope)).toBe(true);
    }
  });

  it("keeps unrelated academic and financial reasons out of the access directory",()=>{
    const base = {actor:"staff",reason:"reviewed",subject:"test",at:now,department:CSE.id};
    const entries = [{...base,action:"grant"},{...base,action:"revoke",department:"other"},
      {...base,action:"budget.approve",reason:"restricted"},{...base,action:"reports.generated"}];
    const log = (role:Role)=>directoryHistory(entries,fixture(role).actor.active).map(e=>e.action);
    expect(log("hod")).toEqual(["grant"]);
    expect(log("admin")).toEqual(["revoke","grant"]);
    expect(log("faculty")).toEqual([]);
    expect(entries).toHaveLength(4);
  });

  it("uses IST for expiry independent of device timezone",()=>{
    expect(expiryIST("2026-10-05T09:00")).toBe(now);
    expect(expiryIST("2026-02-30T10:00")).toBeNaN();
    expect(expiryIST("")).toBeNaN();
  });
});
