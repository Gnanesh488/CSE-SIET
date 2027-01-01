// Test-only bridge to the disposable stack's built-in Mailpit capture service.
// Fixed loopback destination, fixed synthetic recipients and no forwarding.
import { createServer } from "node:http";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { resolve } from "node:path";
import { createJiti } from "jiti";

const j = createJiti(import.meta.url,{alias:{"@":resolve("src")}});
const { runJobs } = await j.import("../src/server/reports/worker.ts");
const { enqueue, deliveryIndex, deliverySummary } = await j.import("../src/server/campus/parents.ts");
const languages = ["English","Kannada","Hindi"];
const recipient = "capture@example.invalid";
const sender = "notifications@example.invalid";
const check = (ok, label) => { if (!ok) throw Error(label); };

async function inbox(path, payload) {
  const res = await fetch("http://127.0.0.1:54324/api/v1/"+path,{
    method:payload ? "POST":"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(3000),
    headers:{"Content-Type":"application/json"},body:payload ? JSON.stringify(payload):undefined,
  });
  if (!res.ok) throw Error("capture unavailable");
  return res.json();
}
const subject = key => "SIET synthetic "+key;
const text = language => "SIET connection test - "+language;
async function captures() {
  const data = await inbox("messages?limit=50");
  check(Array.isArray(data.messages) && data.total === data.messages.length,"incomplete capture listing");
  return data.messages;
}

// A fresh gateway reconstructs duplicate detection from captured mail after restart.
async function gateway(work) {
  const token = randomBytes(32).toString("hex");
  const operations = new Map();
  for (const m of await captures()) {
    check(!operations.has(m.Subject),"duplicate subject");
    operations.set(m.Subject,Promise.resolve(m.ID));
  }
  const server = createServer(async(req,res)=>{
    try {
      const key = req.headers["idempotency-key"];
      check(req.headers.authorization === "Bearer "+token && /^[a-f0-9]{64}$/.test(key) &&
        req.url === "/v1/test-notices/"+key && ["PUT","GET"].includes(req.method),"unexpected request");
      const label = subject(key);
      const submit = req.method==="PUT";
      let body = "";
      for await (const chunk of req) body+=chunk;
      if (submit) {
        const fields = JSON.parse(body);
        check(Object.keys(fields).sort().join(",")==="channel,language,sandbox,template" &&
          fields.template==="siet-connection-test" && fields.sandbox===true &&
          fields.channel==="Email" && languages.includes(fields.language),"unexpected fields");
        if (!operations.has(label)) {
          const created = inbox("send",{From:{Email:sender},To:[{Email:recipient}],
            Subject:label,Text:text(fields.language)}).then(result=>result.ID);
          operations.set(label,created);
        }
      } else check(!body,"unexpected poll body");
      const receipt = await operations.get(label);
      check(typeof receipt==="string" && /^[a-zA-Z0-9_-]{8,96}$/.test(receipt),"missing receipt");
      if (!submit) {
        const mail = await inbox("message/"+receipt);
        check(mail.ID===receipt && mail.Subject===label && mail.From.Address===sender &&
          mail.To.length===1 && mail.To[0].Address===recipient &&
          languages.some(l=>text(l)===mail.Text.trim()),"unverified envelope");
      }
      res.writeHead(submit?202:200,{"Content-Type":"application/json"});
      res.end(JSON.stringify({sandbox:true,channel:"Email",key,receipt,status:submit?"accepted":"delivered"}));
    } catch {
      res.writeHead(503).end();
    }
  }).listen(0,"127.0.0.1");
  await once(server,"listening");
  try {
    return await work({SIET_NOTICE_MODE:"sandbox",SIET_NOTICE_TOKEN:token,SIET_SYNTHETIC_DEV:"1",
      SIET_STORAGE_MODE:"supabase-preview",SIET_REPORT_WORKER:"external",
      SIET_NOTICE_URL:"http://127.0.0.1:"+server.address().port});
  } finally {
    const closed=once(server,"close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
}

function addCases(state,now) {
  const events=state.campus.events;
  const consent=events.filter(e=>e.kind==="consent").slice(0,13);
  check(consent.length===13,"missing synthetic profiles");
  for(const [i,e] of consent.entries()){
    events.push({...e,id:randomUUID(),at:now-3,v:{...e.v,language:languages[i%3],
      email:recipient,topics:"Announcements",channels:"Email"}});
    events.push({...e,id:randomUUID(),kind:"notice",at:now-2,v:{body:"Do not transfer this synthetic record "+i}});
  }
  enqueue(state,now-1,"sandbox");
  const last=consent.at(-1);
  events.push({...last,id:randomUUID(),at:now,v:{...last.v,consent:"Revoked"}});
  check(events.filter(e=>e.kind==="message" && e.v.transport==="sandbox").length===13,"incorrect queue");
}

export async function checkMailWorker(open,now,stage) {
  check(process.env.RUNNER_ENVIRONMENT==="github-hosted" && process.env.GITHUB_ACTIONS==="true",
    "disposable CI stack required");
  stage("require an empty local Mailpit inbox");
  check((await captures()).length===0,"inbox in use");
  const setup=open();
  const state=await setup.read();
  addCases(state,now);
  await setup.save(state,[]);
  stage("race a real worker commit after ten email acceptances");
  await gateway(async env=>{
    const db=open();
    const save=db.save;
    let conflicted=false;
    db.save=async(next,deliveries)=>{
      const other=open();
      const unchanged=await other.read();
      await other.save(unchanged,[]);
      try { await save(next,deliveries); }
      catch (error) { conflicted=true; throw error; }
    };
    try { await runJobs(db,now,env); }
    catch (error) { if (!conflicted) throw error; }
    check(conflicted,"expected stale write");
  });
  for(let i=0;i<20 && (await captures()).length<10;i++) await wait(100);
  check((await captures()).length===10,"first batch missing");
  stage("restart gateway and worker, replay receipts and suppress revoked consent");
  await gateway(async env=>{
    check((await runJobs(open(),now+1,env)).awaiting===10,"replay failed");
    check((await runJobs(open(),now+2,env)).awaiting===2,"second batch failed");
    check((await runJobs(open(),now+60002,env)).confirmed===10,"first poll failed");
    check((await runJobs(open(),now+60003,env)).confirmed===2,"second poll failed");
    const final=open();
    const stored=await final.read();
    const lookup=deliveryIndex(stored);
    const outcomes=stored.campus.events.filter(e=>e.kind==="message" && e.v.transport==="sandbox").map(lookup);
    const sent=outcomes.filter(r=>r.status==="Sandbox confirmed");
    const captured=await captures();
    check(sent.length===12 && new Set(sent.map(r=>r.receipt)).size===12 && captured.length===12 &&
      captured.every(m=>sent.some(r=>r.receipt===m.ID)) &&
      outcomes.filter(r=>r.status==="Suppressed" && !r.attempts).length===1,"unexpected delivery history");
    check(deliverySummary(stored,now+60003).totals.pendingSandbox===0,"unfinished deliveries");
    const idle=await runJobs(open(),now+120000,env);
    check(idle.revision===final.revision && (await captures()).length===12,"replayed completed work");
  });
  return {mailpitCaptured:12,revokedSuppressed:1,replayedWithoutDuplicates:10};
}
