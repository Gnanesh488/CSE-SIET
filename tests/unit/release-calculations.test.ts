import { describe, it, expect } from "vitest";
import { forecast } from "@/shared/attendance";
import { calculate, statistics, type Course } from "@/shared/assessments";
import { weighted, combine } from "@/server/campus/attainment";
import { gpa } from "@/server/campus/exams";
import { workload } from "@/shared/courses";
import cases from "../../docs/design/testing/synthetic-calculation-cases.json";

// Match the invented arithmetic in the test design. These are not official rules.
const expected = (id: string) => {
  const row = cases.cases.find(t => t.id === "CALC-" + id);
  if (!row) throw Error("Missing test design case " + id);
  return row.expected;
};
const basis = {
  threshold: "85",
  comparison: "At least",
  adjustment: "Separate"
};
const rule = {
  scheme: "test",
  method: "Average",
  count: 1,
  pattern: "",
  minimum: "0",
  maximum: "100",
  round: "Half up",
  scale: 2
};
const score = (values: string[], method = "Average", pattern = "", maximum = "20", max = "20", scale = 2) => calculate({
  ...rule,
  maximum,
  method,
  pattern,
  count: values.length,
  scale
}, values.map(value => ({
  max,
  value
})))?.score;
const gradeRule = {
  scale: "2",
  round: "Half up"
};
const row = (credits: number, points: number) => ({
  credits: String(credits),
  points: String(points)
});
describe("Design arithmetic samples", () => {
  it("CALC-ATT-01 actual ratio", () => {
    expect(forecast(basis, 8, 10, 0).percent).toBe(expected("ATT-01").actual_percent + ".00%");
  });
  it("CALC-ATT-02 empty denominator", () => {
    expect(forecast(basis, 0, 0, 0)).toMatchObject({
      percent: "—",
      status: "No classes"
    });
  });
  it("CALC-ATT-03 credit and actual ratios remain separate", () => {
    expect(forecast(basis, 8, 10, 0)).toMatchObject({
      percent: "80.00%",
      status: "Shortage"
    });
    expect(forecast(basis, 9, 10, 0)).toMatchObject({
      percent: "90.00%",
      status: "Meets threshold"
    });
  });
  it("CALC-ATT-04 checks both sides of the projection", () => {
    const target = expected("ATT-04");
    expect(forecast(basis, 8, 10, 10)).toMatchObject({
      needed: target.minimum_future_present_classes,
      allowable: target.maximum_future_absences
    });
    expect(forecast(basis, 11, 13, 0).status).toBe("Shortage");
    expect(forecast(basis, 12, 14, 0).status).toBe("Meets threshold");
  });
  it("CALC-ATT-06 rejects impossible attendance", () => {
    const run = (n: number) => forecast({
      ...basis,
      threshold: "80"
    }, n, 10, 0);
    expect([8, 7, 9].map(n => run(n).status === "Meets threshold")).toEqual([true, false, true]);
    expect(() => run(11)).toThrow();
  });
  it("CALC-IA-01 scales groups before rounding", () => {
    expect(score(["16", "18", "10", "15"], "Grouped best of N", "2/3@60,1/1@40", "50", "20", 0)).toBe(String(expected("IA-01").rounded_total));
  });
  it("CALC-IA-02 weights normalized scores", () => {
    expect(score(["85", "75"], "Weighted", "60,40", "100", "100")).toBe(expected("IA-02").weighted_percent + ".00");
  });
  it("CALC-IA-03 preserves the distinction between missing and zero", () => {
    expect(score(["0"])).toBe("0.00");
    expect(score(["Absent"])).toBe("0.00");
    expect(score(["Exempted", "10"])).toBe("10.00");
    expect(score(["Pending"])).toBeUndefined();
    expect(score(["21"])).toBeUndefined();
  });
  it("CALC-IA-04 handles ties and rejects invalid weights", () => {
    expect(score(["18", "18", "12"], "Best of N", "2")).toBe("18.00");
    expect(score(["18", "12"], "Weighted", "80,30")).toBeUndefined();
  });
  it("CALC-IA-05 excludes pending results from statistics", () => {
    const students = ["A", "B", "C"].map(id => ({
      id,
      name: id,
      usn: id,
      lab: ""
    }));
    const rows = Object.fromEntries(students.map(({
      id
    }, i) => [id, {
      editable: false,
      history: [{
        value: ["40", "60", "Pending"][i]
      }]
    }]));
    const c = {
      students,
      rules: rule,
      components: [{
        max: "100",
        rows,
        stage: "Open"
      }]
    } as Course;
    const report = statistics(c);
    expect(report).toMatchObject({
      count: 2,
      average: "50.00",
      highest: "60"
    });
    expect(report.rows.filter(r => !r.result)).toHaveLength(1);
  });
  const term = [row(3, 8), row(4, 9), row(2, 7)];
  it("CALC-GRADE-01 weights semester credits", () => {
    expect(Number(gpa(term, gradeRule))).toBe(expected("GRADE-01").rounded);
  });
  it("CALC-GRADE-02 weights cumulative credits", () => {
    expect(Number(gpa([...term, row(5, 9), row(3, 8)], gradeRule))).toBe(expected("GRADE-02").rounded);
  });
  it("CALC-GRADE-03 does not grade missing attempts", () => {
    expect(gpa([undefined, row(2, 7)], gradeRule)).toBe("Incomplete");
  });
  it("CALC-WORK-01 totals distinct assigned hours", () => {
    const duties = ([{
      part: "L",
      hours: 8
    }, {
      part: "T",
      hours: 2
    }, {
      part: "P",
      hours: 4
    }] as const).map(t => ({
      ...t,
      faculty: "F1",
      lab: ""
    }));
    const data = {
      offers: [{
        id: "C1",
        start: "2026-10-01",
        end: "2026-12-30",
        duties,
        year: "y",
        batch: "b",
        batchLabel: "B",
        yearLabel: "Y",
        section: "A",
        seats: [],
        subject: "S"
      }],
      covers: [],
      subjects: [],
      revision: 1,
      requests: []
    };
    expect(workload(data, "2026-10-02")[0]).toMatchObject({
      L: 8,
      T: 2,
      P: 4,
      total: 14
    });
  });
  const direct = () => weighted([{
    value: 80,
    weight: 2
  }, {
    value: 60,
    weight: 1
  }]);
  it("CALC-OBE-01 weights mappings", () => {
    expect(direct()?.toFixed(2)).toBe("73.33");
  });
  it("CALC-OBE-02 retains intermediate precision", () => {
    expect(combine(direct(), 70, 80)?.toFixed(2)).toBe("72.67");
  });
  it("CALC-OBE-03 treats missing evidence as unavailable", () => {
    expect(weighted([{
      value: null,
      weight: 1
    }])).toBeNull();
    expect(combine(null, 70, 80)).toBeNull();
  });
});
