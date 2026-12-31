import { describe, expect, it } from "vitest";
import { acknowledgement, drain, EndedSession, RetryLater, type Draft } from "@/shared/attendance-sync";

const scope = {mode:"faculty" as const, expires:500};
const view = {...scope, now:100, tickets:[], sheets:[]};
function queued(session: string): Draft {
  return { label:session, send:true, op:{session, base:"v1", action:"submit",
    marks:{p:"PA"}, key:crypto.randomUUID(), reason:""} };
}
function local() {
  const removed: string[] = [], held: Draft[] = [];
  return { removed, held, async remove(key:string) { removed.push(key); },
    async hold(d:Draft) { held.push(d); } };
}
describe("Attendance acknowledgement", () => {
  it.each(["applied","duplicate"])("accepts a complete %s receipt", async result => {
    expect(await acknowledgement(Response.json({view,result}),scope)).toEqual(view);
  });
  it("treats incomplete replies and proxy pages as unconfirmed", async () => {
    for (const r of [Response.json({result:"applied"}), Response.json({view}),
      Response.json({result:"duplicate",view:{...view,sheets:null}}), new Response("Gateway"),
      new Response(null,{status:204}), Response.json({error:"server"},{status:500})])
      await expect(acknowledgement(r,scope)).rejects.toThrow();
  });
  it("holds explicit conflicts and locked changes but stops on service throttling", async () => {
    for (const status of [400,409,422]) {
      const result = await acknowledgement(Response.json({error:"Locked"},{status}),scope);
      expect(result).toBe("Locked");
    }
    for (const status of [408,425,429,503])
      await expect(acknowledgement(new Response(null,{status}),scope)).rejects.toBeInstanceOf(RetryLater);
  });
  it("rejects a changed session, role or revocation", async () => {
    for (const r of [new Response(null,{status:403}), new Response(null,{status:401}),
      Response.json({result:"applied",view:{...view,expires:501}}),
      Response.json({result:"duplicate",view:{...view,mode:"student"}})])
      await expect(acknowledgement(r,scope)).rejects.toBeInstanceOf(EndedSession);
  });
});

describe("Independent attendance replay", () => {
  it("retains ambiguous writes, isolates conflicts and skips drafts or approval requests", async () => {
    const entries = ["lost","locked","ok","draft","approval","correction"].map(queued);
    entries[3].send = false;
    entries[4].op.action = "request";
    entries[5].correction = true;
    const pending = local();
    const keys: string[] = [];
    const outcome = await drain(entries,async op => {
      keys.push(op.key);
      if (op.session === "lost") throw Error("Acknowledgement lost");
      return op.session === "locked" ? "Locked" : "";
    },pending,()=>true);
    expect(keys).toEqual(entries.slice(0,3).map(d=>d.op.key));
    expect(outcome).toEqual({completed:1,held:1,retry:1});
    expect(pending.removed).toEqual([entries[2].op.key]);
    expect(pending.held).toEqual([{...entries[1],send:false,error:"Locked"}]);
    await drain([entries[0]], async op => { expect(op.key).toBe(keys[0]); return ""; },pending,()=>true);
    expect(pending.removed).toContain(keys[0]);
  });
  it("stops an entire batch on expiry or revocation without discarding drafts", async () => {
    for (const revoke of [true,false]) {
      const pending = local();
      let active = true, sent = 0;
      await expect(drain([queued("1"),queued("2")], async () => {
        sent++;
        if (revoke) throw new EndedSession();
        active = false;
        return "";
      }, pending, () => active)).rejects.toBeInstanceOf(EndedSession);
      expect(sent).toBe(1);
      expect(pending.removed).toHaveLength(0);
    }
  });
  it("leaves later items queued after throttling or a local persistence failure", async () => {
    const pending = local();
    let sent = 0;
    const outcome = await drain(["1","2","3"].map(queued),async op => {
      sent++;
      if (op.session === "2") throw new RetryLater();
      return "held";
    },{...pending, async hold() {throw Error("Storage unavailable");}},()=>true);
    expect(sent).toBe(2);
    expect(outcome).toEqual({completed:0,held:0,retry:3});
  });
});
