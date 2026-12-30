import { expect, it } from "vitest";
import { earnedGpa, example, standardGpa } from "@/shared/academics";
import { validate } from "@/server/academics/validation";
import type { Event } from "@/server/campus/core";
import { grade } from "@/server/campus/exams";
import { sample } from "@/shared/courses";
import { creditPoints, currentResult, gpa, progress, type SubjectRecord } from "@/server/campus/transcript";

const rules = { ...example.scheme, gpaPolicy:earnedGpa, round:"Half up", scale:"2" };
function mark(term:number, credits:number, points:number, attempt="Regular", ref="a", see=35): Event {
  const v = {term:String(term),credits:String(credits),points:String(points),attempt,
    outcome:points ? "Pass" : "Fail",see:String(see)};
  return {id:crypto.randomUUID(),ref,kind:"result",by:"test",person:"",at:0,files:[],v};
}
function subject(term:number, code:string, ...attempts:Event[]): SubjectRecord {
  return {term, code, attempts, student:"s",scheme:"test", label:"Demo",rules,
    offers:["a"],draft:false,excluded:false};
}

// VTU BE 2022 Appendix I(a), numeric illustration. See docs/implementation/academic-calculations.md.
it("matches both semester averages and cumulative earned credits with two later passes", () => {
  const load = [3,3,3,3,3,1,1,2,1];
  const first = [8,0,9,0,6,5,9,6,6].map((p,i)=>subject(1,"A"+i,mark(1,load[i],p)));
  const second = [7,8,6,5,9,0,8,9,8].map((p,i)=>subject(2,"B"+i,mark(2,load[i],p)));
  first[1].attempts.push(mark(2,3,6,"Supplementary"));
  first[3].attempts.push(mark(2,3,7,"Supplementary"));
  const [a,b] = progress([...first,...second]);
  expect(a).toMatchObject({sgpa:"5.05",semesterCredits:20,cumulativeCredits:14,failures:["A1","A3"]});
  expect(b).toMatchObject({sgpa:"6.85",cgpa:"7.15",semesterCredits:26,cumulativeCredits:39,failures:["B5"]});
});
it("counts a repeated subject once per term and once cumulatively",()=>{
  const r = subject(3,"C",mark(3,4,0),mark(4,4,7,"Supplementary"),mark(4,4,8,"Supplementary"));
  const [a,b] = progress([r]);
  expect(a).toMatchObject({sgpa:"0.00",cgpa:"Unavailable",failures:["C"]});
  expect(b).toMatchObject({sgpa:"8.00",cgpa:"8.00",cumulativeCredits:4,semesterCredits:4,failures:[]});
});
it("keeps old editions on the subject semester policy",()=>{
  const prior = {...example.scheme};
  delete prior.gpaPolicy;
  expect(validate("scheme",prior,[]).gpaPolicy).toBe(standardGpa);
  const first = subject(3,"A",mark(3,3,0),mark(4,3,6,"Supplementary"));
  expect(progress([{...first,rules:prior}]).map(t=>t.cgpa)).toEqual(["6.00"]);
  expect(()=>validate("scheme",{...prior,gpaPolicy:"Other"},[])).toThrow();
});
it("revalues only the related offering and uses a consistent SEE tiebreaker",()=>{
  const a = mark(3,4,9), b = mark(3,4,8,"Regular","b",41);
  const revision = mark(3,4,8,"Revaluation","a",38);
  expect(currentResult([a,b,revision],"Best verified")).toBe(b);
  expect(currentResult([a,b,revision],"Latest verified")).toBe(revision);
  expect(currentResult([a,b,revision,mark(3,4,0,"Revaluation")],"Best verified")).toBe(b);
});
it("keeps schemes separate and refuses to average an empty or missing record",()=>{
  const a = subject(3,"A",mark(3,4,9)), b = subject(3,"B");
  expect(progress([a,b])[0].cgpa).toBe("Incomplete");
  expect(progress([a,{...b,excluded:true}])[0].cgpa).toBe("9.00");
  expect(progress([{...b,excluded:true}])[0].sgpa).toBe("Unavailable");
  expect(progress([a,{...b,scheme:"second"}]).map(r=>r.cgpa)).toEqual(["9.00","Incomplete"]);
});
it.each([["Half even","8.12"],["Half up","8.13"],["Floor","8.12"],["Truncate","8.12"],["Ceiling","8.13"]])(
  "uses exact fractional credits and %s rounding", (round, expected)=>{
    expect(gpa([{points:"8",credits:"1.75"},{points:"9",credits:"0.25"}],{...rules,round})).toBe(expected);
  });

it("retains the selected failing grade, checks individual minima and rejects nonzero failing points",()=>{
  const bands = "60,A,9,pass\n40,D,0,fail\n0,F,0,fail";
  expect(grade(sample,bands,"20","25")).toEqual({grade:"D",points:"0",outcome:"Fail"});
  expect(grade(sample,bands,"19.9999","50").outcome).toBe("Fail");
  expect(grade(sample,bands,"20","40").outcome).toBe("Pass");
  expect(()=>validate("scheme",{...rules,bands:bands.replace("D,0","D,2")},[])).toThrow(/zero/);
});
it("keeps all eight decimal places in subject credit products",()=>{
  expect(creditPoints({credits:"1.0001",points:"8.0001"})).toBe("8.00090001");
  expect(creditPoints({credits:"0",points:"10"})).toBe("0");
});
