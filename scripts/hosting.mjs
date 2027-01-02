// Run on the operator's machine. Secrets stay out of Render builds and logs.
import {createJiti} from "jiti";
import {randomBytes,randomUUID} from "node:crypto";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {isDeepStrictEqual,parseEnv} from "node:util";

const [action,arg,...rest]=process.argv.slice(2);
const root="data/private/hosting";
const save=(path,value)=>writeFileSync(path,value,{flag:"wx",mode:0o600});
const load=createJiti(import.meta.url,{alias:{"@":resolve("src")}});
let step="validate command";
async function run(){
  if(rest.length || !["init","seed","check","delivery"].includes(action) ||
    (action==="delivery" ? !/^[1-9]\d{0,9}$/.test(arg??"") : arg!==undefined)) throw Error();
  mkdirSync(root,{recursive:true,mode:0o700});
  if(action==="init"){
    step="prepare .env.hosting and SQL without overwriting existing files";
    const sql=["015_preview_storage","016_linked_storage"].map(n=>
      readFileSync("supabase/migrations/202612300"+n+".sql","utf8")
        .replace(/^BEGIN;$/m,"").replace(/^COMMIT;$/m,"")).join("\n");
    save(".env.hosting",[
      "SIET_SUPABASE_URL=","SIET_SUPABASE_PUBLISHABLE_KEY=","SIET_STORAGE_SERVICE_KEY=",
      "SIET_STORAGE_KEY_HEX="+randomBytes(32).toString("hex"),"SIET_STORAGE_BUCKET=siet-cse-demo",""
    ].join("\n"));
    save(root+"/setup.sql","BEGIN;\nCREATE SCHEMA app_private;\n"+sql+"\nNOTIFY pgrst, 'reload schema';\nCOMMIT;\n");
    console.log("Created .env.hosting and "+root+"/setup.sql locally. No network requests.");
    return;
  }
  step="validate private .env.hosting";
  const env=parseEnv(readFileSync(".env.hosting","utf8"));
  const {hostedStorage,checkAuthSettings}=await load.import("../src/server/auth/hosting.ts");
  if(!hostedStorage(env)) throw Error();
  const {database}=await load.import("../src/server/auth/persistence.ts");
  const {reconcile}=await load.import("../src/server/auth/recovery.ts");
  const {providerClient}=await load.import("../src/server/auth/supabase.ts");
  const open=()=>database(env);
  const db=open();
  step="check SQL setup, service key and encrypted workspace";
  const state=await db.read();
  if(!db.linkedCapable) throw Error();
  const admin=providerClient(env.SIET_SUPABASE_URL,env.SIET_STORAGE_SERVICE_KEY);
  step="check the publishable key, enabled email login and disabled public signup";
  await checkAuthSettings(env);
  if(action==="seed"){
    step="require an empty isolated database and Auth directory";
    if(state!==null || db.revision!==0) throw Error();
    const users=await admin.auth.admin.listUsers({page:1,perPage:1});
    if(users.error||users.data.users.length) throw Error();
    step="prepare private bucket";
    const buckets=await admin.storage.listBuckets();
    if(buckets.error || buckets.data.some(b=>b.name!==env.SIET_STORAGE_BUCKET)) throw Error();
    if(!buckets.data.length){
      const created=await admin.storage.createBucket(env.SIET_STORAGE_BUCKET,{public:false});
      if(created.error) throw Error();
    }
    await db.assertPrivateStorage();
    process.env.SIET_NOTICE_MODE="simulate";
    step="prepare fresh fictional data and private credentials";
    const {hostedFixture}=await load.import("./demo/hosted.ts");
    const fixture=hostedFixture(Date.now());
    const file=root+"/"+fixture.state.accounts[0].id+".credentials.json";
    save(file,JSON.stringify({credentials:fixture.credentials,parentCodes:fixture.parentCodes},null,2));
    console.log("Private login file written to "+file);
    step="commit and verify the fictional roster";
    await db.save(fixture.state,[]);
    if(!isDeepStrictEqual(await open().read(),fixture.state)) throw Error();
    console.log("Seed verified",fixture.counts);
    return;
  }
  step="verify private bucket and hosted marker";
  await db.assertPrivateStorage();
  if(!db.linked || !state?.audit.some(e=>e.action==="demo.hosted"&&e.subject==="CSE")) throw Error();
  if(action==="delivery"){
    step="retrieve an existing private delivery revision";
    const messages=await db.delivery(Number(arg));
    if(!messages.length) throw Error();
    const path=root+"/outbox-"+arg+"-"+randomUUID()+".credentials.json";
    save(path,JSON.stringify(messages,null,2));
    console.log("Private operator outbox saved to "+path);
    return;
  }
  step="validate Auth configuration and workspace";
  const directory=await admin.auth.admin.listUsers({page:1,perPage:1});
  if(directory.error) throw Error();
  console.log("Hosted demo storage verified",reconcile(state),"Revision",db.revision);
  console.log("Original private login file",root+"/"+state.accounts[0].id+".credentials.json");
}
run().catch(()=>{
  console.error("Stopped at step — "+step+". Keep your private files. See docs/hosting.md.");
  process.exitCode=1;
});
