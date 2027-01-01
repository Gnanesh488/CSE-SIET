import { describe,expect,it } from "vitest";
import { ROLES, type Grant } from "@/server/auth/domain";
import { allowed } from "@/shared/campus";
import { choices } from "@/shared/responsibilities";
import { destinations } from "@/shared/navigation";
import { access } from "@/shared/records";
import { academicAccess } from "@/shared/academics";
import { timetableAccess } from "@/shared/timetable";
import { courseAccess } from "@/shared/courses";
import { attendanceAccess } from "@/shared/attendance";
import { assessmentAccess } from "@/shared/assessments";

const department={id:"synthetic-cse",code:"CSE",name:"Computer Science & Engineering"};
const caps={external:false,attendance:true,assessments:true,progress:true};
describe("shared department navbar",()=>{
  for (const role of ROLES) it("preserves permitted tools for "+role,()=>{
    for(const scope of [undefined,...choices(role).map(([id])=>id)]) {
      const grant:Grant={id:"demo",role,scope,department:role==="admin"?null:department};
      const {main,more}=destinations(grant,caps);
      const items=[...main,...more];
      const ids=items.map(i=>i.id);
      expect(main.length).toBeLessThanOrEqual(4);
      expect(new Set(items.map(i=>i.href)).size).toBe(items.length);
      expect(items.filter(d=>d.href.includes("?area=") && !d.href.includes("#"))
        .map(d=>d.id).sort()).toEqual(allowed(grant).sort());
      expect(ids.includes("accounts")).toBe(role==="hod" || role==="admin");
      expect(ids.includes("records")).toBe(!!access(grant));
      expect(ids.includes("courses")).toBe(!!courseAccess(grant));
      expect(ids.includes("academics")).toBe(!!academicAccess(grant));
      expect(ids.includes("timetable")).toBe(!!timetableAccess(grant));
      expect(ids.includes("attendance")).toBe(!!attendanceAccess(grant));
      expect(ids.includes("assessments")).toBe(!!assessmentAccess(grant));
      expect(ids.includes("progress")).toBe(role==="student");
      expect(ids).toContain("reports");
      expect(destinations(grant,{external:true,attendance:false,assessments:false,progress:false}))
        .toEqual({main:[],more:[]});
    }
  });
  it("orders the everyday faculty actions and hides disabled registers",()=>{
    const grant:Grant={id:"faculty",role:"faculty",department};
    expect(destinations(grant,caps).main.map(d=>d.label))
      .toEqual(["Attendance","Internal Marks","Assignments","Timetable"]);
    expect(destinations(grant,{...caps,external:true,assessments:false}).main.map(d=>d.id))
      .toEqual(["attendance"]);
  });
});
