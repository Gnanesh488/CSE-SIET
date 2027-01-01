import { describe, expect, it } from "vitest";
import { families } from "./notice-fixture";
import { deliveryGrace, deliverySummary, enqueue, processDeliveries } from "@/server/campus/parents";
import { deliverSandbox } from "@/server/integration/notice-gateway";
import { jobHealth } from "@/server/reports/monitor";
import { preview, sources } from "@/server/reports/sources";
import { blank } from "@/shared/reports";
import { CSE } from "@/server/auth/policy";
import type { Role } from "@/server/auth/domain";
import type { Actor } from "@/server/records/register";
import { overview } from "@/server/integration/overview";
import { build } from "@/server/campus/service";

function actor(role:Role): Actor {
  const active = {id:role, role, department:CSE};
  return {active,account:{id:role,identifier:role,name:role,salt:"",hash:"",grants:[active]}};
}
const hod = actor("hod");
const now = Date.parse("2027-01-01T00:10:00+05:30");
const report = blank("delivery-summary");

describe("Notice monitoring and reports",()=>{
  it("restricts grouped counts to the department HOD, including exports and date filters",()=>{
    const state = families(12,"Email,SMS");
    enqueue(state,now);
    processDeliveries(state,now,"SMS");
    const expected = [
      ["2027-01-01","Email","Simulation","Announcements","Simulated sent","12","0"],
      ["2027-01-01","SMS","Simulation","Announcements","Retry scheduled","12","0"],
    ];
    const summary = preview(state,hod,now,{...report,period:"Today"}).report;
    expect(summary.rows).toEqual(expected);
    expect(JSON.stringify(summary)).not.toMatch(/child-|guardian|0000000000|Private synthetic|consent-/);
    const screen = build(state,hod,now,"parents").screen;
    expect(screen.tables.find(t=>t.title==="Delivery summary")?.rows).toEqual(expected);
    expect(preview(state,hod,now+86400000,{...report,period:"Today"}).report.rows).toEqual([]);
    for (const role of ["faculty","student","admin","coordinator","mentor","office","lab"] as const) {
      const who = actor(role);
      expect(sources(who).some(s=>s.id===report.source)).toBe(false);
      expect(()=>preview(state,who,now,report)).toThrow();
    }
    const other=actor("hod");
    other.active.department={id:"other",name:"Other",code:"OT"};
    expect(()=>preview(state,other,now,report)).toThrow();
  });

  it("measures lateness from the retry deadline and excludes suppressed notices",()=>{
    const state = families();
    enqueue(state,now);
    processDeliveries(state,now,"SMS");
    state.register!.people[0].contact!.guardianPhone="changed";
    const late = now+60000+deliveryGrace;
    expect(jobHealth(state,late-1,false).attention).toBe(false);
    expect(jobHealth(state,late,false).notices).toMatchObject({retries:11,overdue:11});
    expect(overview(state,hod,late).tasks).toContainEqual({
      label:"Overdue delivery checks", count:11, path:"/app/campus?area=parents"
    });
    processDeliveries(state,late,"");
    expect(jobHealth(state,late,false).attention).toBe(false);
    expect(deliverySummary(state,late).rows.some(row=>row[4]==="Suppressed" && row[5]==="1")).toBe(true);
  });

  it("keeps old failures visible and starts a new wait after a manual restart",async()=>{
    const state = families(1);
    enqueue(state,now,"sandbox");
    expect(jobHealth(state,now,false).transportMismatch).toBe(true);
    await deliverSandbox(state,now,async()=>({status:"failed",receipt:"private_receipt"}));
    expect(jobHealth(state,now+86400000,true)).toMatchObject({attention:true,notices:{review:1,overdue:0}});
    const events=state.campus!.events;
    const ref=events.find(e=>e.kind==="message")!.id;
    const restart=now+86400000;
    events.push({kind:"retryDelivery",ref,at:restart,id:"restart",by:"hod",person:"",files:[],v:{reason:"Checked"}});
    expect(jobHealth(state,restart,true).attention).toBe(false);
    expect(jobHealth(state,restart+deliveryGrace,true).notices.overdue).toBe(1);
    await deliverSandbox(state,restart+deliveryGrace,async(_,receipt)=>{
      expect(receipt).toBe("private_receipt");
      return {status:"delivered",receipt};
    });
    const result=jobHealth(state,restart+deliveryGrace,true);
    expect(result.attention).toBe(false);
    expect(JSON.stringify([result,deliverySummary(state,restart+deliveryGrace)])).not.toContain("private_receipt");
  });
});
