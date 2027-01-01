import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { describe,expect,it,vi,afterEach } from "vitest";
import { enqueue,deliveryIndex,processDeliveries } from "@/server/campus/parents";
import { deliverSandbox,noticeGateway } from "@/server/integration/notice-gateway";
import { families } from "./notice-fixture";

const token = randomUUID();
const config = {
  SIET_NOTICE_MODE:"sandbox",SIET_NOTICE_TOKEN:token,SIET_SYNTHETIC_DEV:"1",
  SIET_REPORT_WORKER:"external",SIET_STORAGE_MODE:"supabase-preview",
  SIET_NOTICE_URL:"http://127.0.0.1:8301",
};
const pending = {status:"accepted" as const,receipt:"test_12345678"};
afterEach(()=>vi.unstubAllGlobals());

describe("isolated notification gateway",()=>{
  it("refuses unsafe configuration and cannot enable a production sender",()=>{
    expect(noticeGateway({})).toBeUndefined();
    for(const change of [{NODE_ENV:"production"},{SIET_NOTICE_TOKEN:""},{SIET_NOTICE_MODE:"unknown"},
      {SIET_SYNTHETIC_DEV:"0"},{SIET_STORAGE_MODE:"local"},{SIET_REPORT_WORKER:"embedded"},
      ...["http://invalid.example","https://a:b@example.test","http://127.0.0.1:99999",
        "https://example.test/extra","https://example.test?query"].map(SIET_NOTICE_URL=>({SIET_NOTICE_URL}))])
      expect(()=>noticeGateway({...config,...change})).toThrow();
  });

  it("checks five channels over loopback HTTP and recovers lost acknowledgements without duplicating delivery",async()=>{
    const state = families(1,"Email,SMS,WhatsApp,In-app,Push");
    enqueue(state,10,"sandbox");
    const received = new Map<string,string>();
    const requests: {key:string;method:string;body:string;auth:boolean}[]=[];
    const server = createServer(async(req,res)=>{
      const key = String(req.headers["idempotency-key"]);
      let body = "";
      for await (const part of req) body+=part;
      requests.push({key,method:req.method!,body,auth:req.headers.authorization==="Bearer "+token &&
        req.url==="/v1/test-notices/"+key});
      const first = !received.has(key);
      if (first && req.method==="PUT") received.set(key,JSON.parse(body).channel);
      const channel = received.get(key);
      if(first && channel==="SMS") return res.destroy();
      const accepted = req.method==="PUT";
      res.writeHead(accepted ? 202 : 200,{"Content-Type":"application/json"});
      res.end(JSON.stringify({sandbox:true,key,channel,receipt:"task_"+key,status:accepted?"accepted":"delivered"}));
    }).listen(0,"127.0.0.1");
    await once(server,"listening");
    try {
      const address = server.address();
      if(!address || typeof address==="string") throw Error("Test listener unavailable");
      const gateway = noticeGateway({...config,SIET_NOTICE_URL:"http://127.0.0.1:"+address.port});
      expect(processDeliveries(state,10).simulated).toBe(0);
      expect(await deliverSandbox(state,10,gateway)).toMatchObject({awaiting:4,retryingNotices:1});
      await deliverSandbox(state,60009,gateway);
      expect(requests).toHaveLength(5);
      expect(await deliverSandbox(state,60010,gateway)).toMatchObject({confirmed:4,awaiting:1});
      expect((await deliverSandbox(state,180010,gateway)).confirmed).toBe(1);
      await deliverSandbox(state,500000,gateway);
      expect(received.size).toBe(5);
      expect(requests.filter(r=>r.method==="PUT")).toHaveLength(6);
      expect(requests.filter(r=>r.method==="GET")).toHaveLength(5);
      expect(requests.every(r=>r.auth)).toBe(true);
      expect(JSON.stringify(requests)).not.toMatch(/child-|0000000000|summary|family|guardian/);
      for(const row of state.campus!.events.filter(e=>e.kind==="message"))
        expect(deliveryIndex(state)(row).status).toBe("Sandbox confirmed");
    } finally {server.close();server.closeAllConnections();}
  });

  it("bounds batches and suppresses withdrawn contacts before checking receipts",async()=>{
    const state=families();
    enqueue(state,10,"sandbox");
    const gateway=vi.fn(async(message:{id:string})=>({...pending,receipt:"test_"+message.id}));
    expect((await deliverSandbox(state,10,gateway)).awaiting).toBe(10);
    expect((await deliverSandbox(state,11,gateway)).awaiting).toBe(2);
    state.register!.people[0].contact!.guardianPhone="1111111111";
    state.campus!.events[2].v.consent="Revoked";
    expect((await deliverSandbox(state,60011,gateway)).awaiting).toBe(10);
    expect(gateway).toHaveBeenCalledTimes(22);
    await expect(deliverSandbox(state,500000)).rejects.toThrow(/worker/);
  });

  it("quarantines shared receipts within a batch and across worker restarts",async()=>{
    const state=families(12);
    enqueue(state,10,"sandbox");
    const shared=async()=>({status:"delivered" as const,receipt:"shared_receipt"});
    expect(await deliverSandbox(state,10,shared)).toMatchObject({review:10,confirmed:0});
    expect(state.campus!.events.filter(e=>e.kind==="delivery").every(e=>
      e.v.status==="Needs review" && !e.v.receipt)).toBe(true);
    const second=families(12);
    enqueue(second,10,"sandbox");
    let id=0;
    const batch=async()=>({status:"delivered" as const,receipt:"receipt_"+(++id)});
    expect((await deliverSandbox(second,10,batch)).confirmed).toBe(10);
    id=0;
    const restarted=structuredClone(second);
    expect(await deliverSandbox(restarted,11,batch)).toMatchObject({confirmed:0,review:2});
  });

  it("does not promote bad, mismatched, redirected or oversized replies to success",async()=>{
    const state=families(1);
    enqueue(state,10,"sandbox");
    const provider=noticeGateway(config)!;
    const message=state.campus!.events.at(-1)!;
    for (const change of [{key:"other"},{channel:"Email"},{sandbox:false},{receipt:"other_id"},
      {status:"unknown"},{extra:"x".repeat(4097)},{status:"delivered",http:202},{http:302},{http:503}]) {
      vi.stubGlobal("fetch",vi.fn(async (url:string,init:RequestInit)=>{
        expect(init.redirect).toBe("error");
        return Response.json({key:url.split("/").at(-1),sandbox:true,channel:"SMS",...pending,...change},
          {status:change.http ?? 200});
      }));
      await expect(provider(message,pending.receipt)).rejects.toThrow();
    }
  });

  it("keeps polling after a receipt outage, including across HOD review",async()=>{
    const state=families(1);
    enqueue(state,10,"sandbox");
    const message=state.campus!.events.at(-1)!;
    await deliverSandbox(state,10,async()=>pending);
    const calls:string[]=[];
    const outage=async (_:unknown,prior:string)=>{calls.push(prior);throw Error("Offline");};
    for(let i=1;i<6;i++) await deliverSandbox(state,i*2000000,outage);
    expect(deliveryIndex(state)(message).status).toBe("Needs review");
    await deliverSandbox(state,14000000,outage);
    expect(calls).toEqual(Array(5).fill(pending.receipt));
    state.campus!.events.push({...message,kind:"retryDelivery",id:"restart",ref:message.id,at:15000000,v:{reason:"Recheck"}});
    const totals=await deliverSandbox(state,16000000,async(_,prior)=>{
      expect(prior).toBe(pending.receipt);
      return {...pending,status:"delivered"};
    });
    expect(totals.confirmed).toBe(1);
  });
});
