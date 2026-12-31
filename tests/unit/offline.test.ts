import { expect, it } from "vitest";
import type { AttendanceView, Sheet } from "@/shared/attendance";
import { correctionPreview, offlineWeek } from "@/shared/offline";

function sheet(id: string, options: Partial<Sheet> = {}): Sheet {
  return { id, duty:"d", date:"2026-10-05", title:"Theory", section:"A", room:"R1",
    lab:"", kind:"Regular", part:"Theory", start:"08:00", end:"09:00", teacher:"faculty",
    offer:"o", threshold:"85", comparison:"", adjustment:"", substitute:false,
    base:"v1", history:[], locked:false, available:true, periods:["p1"],
    roster:[{id:"s",name:"Synthetic pupil",usn:"T01",backlog:true}], opens:10,due:60,...options };
}
const sheets = [sheet("later",{opens:20}),sheet("now"),sheet("submitted",{
  history:[{at:5, by:"F", reason:"private",marks:{s:"A"}}]}),
  sheet("cancelled",{kind:"Cancelled"}),sheet("pending"),sheet("expired",{due:11}),
  sheet("outside",{opens:40}),sheet("future",{date:"2026-10-12"}),sheet("locked",{locked:true})];
function prepare(mode:AttendanceView["mode"], expires=40) {
  return offlineWeek({mode,sheets,now:12,tickets:[]},sheets[1],expires,12,new Set(["pending"]),s=>s.title);
}
it("groups scoped classes by week and creates independent operation keys only for eligible classes",()=>{
  const group = prepare("faculty");
  expect(group.week).toBe("2026-10-05");
  expect(group.selected).toBe("now");
  expect(group.lessons).toHaveLength(8);
  const ready = group.lessons.filter(l => "key" in l);
  expect(ready.map(l=>l.session)).toEqual(["now","later"]);
  expect(new Set(ready.map(l=>"key" in l && l.key)).size).toBe(2);
  expect(JSON.stringify(group)).not.toMatch(/private|backlog|history|future/);
});
it("projects a read-only timetable for students without identity, grades or roster fields",()=>{
  const data = prepare("student");
  expect(data.lessons).toHaveLength(8);
  expect(JSON.stringify(data)).not.toMatch(/roster|T01|base|Synthetic pupil|private|history/);
});
it("does not prepare departmental or expired views",()=>{
  expect(()=>prepare("hod")).toThrow();
  expect(()=>prepare("faculty",12)).toThrow();
});

it("prepares only an opted-in correction and merges it against the exact online revision",()=>{
  const s=sheet("prior",{locked:true,due:11,periods:["p1","p2"],
    history:[{at:5,by:"F",reason:"private",marks:{s:"PA"}}]});
  const prepare=(mode:AttendanceView["mode"], include:boolean, pending=new Set<string>())=>
    offlineWeek({mode,sheets:[s],now:12,tickets:[]},s,40,12,pending,z=>z.title,include).lessons[0];
  expect(prepare("faculty",true)).toMatchObject({correction:true,roster:[{id:"s"}]});
  expect(JSON.stringify(prepare("faculty",true))).not.toMatch(/private|history|marks|backlog/);
  expect(prepare("student",true)).not.toHaveProperty("roster");
  expect(prepare("faculty",false)).not.toHaveProperty("roster");
  expect(prepare("faculty",true,new Set(["prior"]))).not.toHaveProperty("roster");
  expect(correctionPreview(s,"v1",{s:"-P"})).toEqual({s:"PP"});
  expect(correctionPreview(s,"other",{s:"-P"})).toBeUndefined();
});
