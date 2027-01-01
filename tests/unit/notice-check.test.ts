import { once } from "node:events";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { expect,it,vi,afterEach } from "vitest";
import { checkNoticeRoutes } from "@/server/integration/notice-check";

const run = randomBytes(16).toString("hex");
const config = {
  SIET_NOTICE_MODE:"sandbox",SIET_NOTICE_TOKEN:randomBytes(24).toString("hex"),
  SIET_SYNTHETIC_DEV:"1",SIET_DEV_ORIGIN:"http://127.0.0.1:3000",
  SIET_REPORT_WORKER:"external",SIET_STORAGE_MODE:"supabase-preview",
  SIET_NOTICE_URL:"http://127.0.0.1:8301",
};
afterEach(()=>vi.unstubAllGlobals());

it("checks 15 distinct synthetic routes, replay and receipt status without sending recipient data",async()=>{
  const seen = new Map<string,Record<string,string>>();
  let writes = 0, reads = 0, valid = true;
  const listener = createServer(async(req,res)=>{
    const key = String(req.headers["idempotency-key"]);
    let text = "";
    for await(const chunk of req) text+=chunk;
    if (req.method==="PUT") {
      writes++;
      const data = JSON.parse(text);
      valid &&= Object.keys(data).sort().join(",")==="channel,language,sandbox,template" &&
        data.template==="siet-connection-test" && data.sandbox===true;
      if (!seen.has(key)) seen.set(key,data);
    } else {
      reads++;
      valid &&= req.method==="GET" && !text;
    }
    const channel = seen.get(key)?.channel;
    res.writeHead(200,{"Content-Type":"application/json"});
    res.end(JSON.stringify({key,sandbox:true,channel,receipt:"id_"+key,
      status:req.method==="PUT" ? "accepted" : "delivered"}));
  }).listen(0,"127.0.0.1");
  await once(listener,"listening");
  try {
    const addr = listener.address();
    if (!addr || typeof addr==="string") throw Error();
    const env={...config,SIET_NOTICE_URL:"http://127.0.0.1:"+addr.port};
    const check=await checkNoticeRoutes(env,run);
    expect(check.ok).toBe(true);
    expect(check.results).toHaveLength(15);
    expect(await checkNoticeRoutes(env,run)).toEqual(check);
    expect([seen.size,writes,reads,valid]).toEqual([15,60,30,true]);
    expect(new Set([...seen.values()].map(x=>x.channel+"-"+x.language)).size).toBe(15);
    expect(JSON.stringify(check)).not.toMatch(/id_|token|receipt/);
  } finally {listener.close();listener.closeAllConnections();}
});

it("fails closed for invalid configuration, duplicate receipts and pending checks",async()=>{
  const fetcher=vi.fn(async (url:string,init:RequestInit)=>{
    const key=url.split("/").at(-1);
    const data=init.body ? JSON.parse(String(init.body)) : {};
    return Response.json({sandbox:true,key,channel:data.channel ?? "Email",
      status:"accepted",receipt:"duplicate_1234"});
  });
  vi.stubGlobal("fetch",fetcher);
  for(const change of [{NODE_ENV:"production"},{SIET_NOTICE_MODE:"simulate"},{SIET_IDENTITY_MODE:"supabase-dashboard"},
    {SIET_DEV_ORIGIN:"https://example.org"},{SIET_NOTICE_TOKEN:""}])
    await expect(checkNoticeRoutes({...config,...change},run)).rejects.toThrow();
  await expect(checkNoticeRoutes(config,"")).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
  const check=await checkNoticeRoutes(config,run);
  expect(check.ok).toBe(false);
  expect(check.results.filter(x=>x.status==="unverified")).toHaveLength(14);
  expect(check.results.filter(x=>x.status==="accepted")).toHaveLength(1);
});
