import {randomBytes,randomUUID} from "node:crypto";
import {describe,expect,it} from "vitest";
import {hostedOrigin} from "@/server/auth/hosting";
import {hostedFixture} from "../../scripts/demo/hosted";
import {connection} from "@/server/auth/connected";
import {repository} from "@/server/auth/persistence";
import {Secret,TOTP} from "otpauth";
import {renderLetter} from "@/server/campus/letter-pdf";

const key=randomBytes(32).toString("hex");
const config={
  NODE_ENV:"production",RENDER_EXTERNAL_URL:"https://siet-cse-demo.onrender.com",
  SIET_HOSTED_DEMO:"cse-fictional-v1", SIET_SUPABASE_URL:"https://fictional.supabase.co",
  SIET_STORAGE_SERVICE_KEY:"sb_secret_"+key,SIET_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_"+key,
  SIET_STORAGE_BUCKET:"siet-cse-demo",SIET_STORAGE_KEY_HEX:key,
};
describe("Render configuration",()=>{
  it("only enables an explicit isolated origin with complete secrets",()=>{
    expect(hostedOrigin(config)).toBe(config.RENDER_EXTERNAL_URL);
    for(const k of Object.keys(config)) expect(hostedOrigin({...config,[k]:undefined})).toBeNull();
    for(const url of ["http://siet.onrender.com","https://siet.onrender.com.example.org","https://u@siet.onrender.com",
      "https://siet.onrender.com/","https://localhost:3000","https://siet.onrender.com?x"])
      expect(hostedOrigin({...config,RENDER_EXTERNAL_URL:url})).toBeNull();
    for(const k of ["SIET_STORAGE_MODE","SIET_IDENTITY_MODE","SIET_SYNTHETIC_DEV","SIET_REPORT_WORKER",
      "SIET_DEMO_SESSION","SIET_DEV_ORIGIN","SIET_NOTICE_TOKEN","SIET_NOTICE_URL","SIET_NOTICE_MODE"])
      expect(hostedOrigin({...config,[k]:"1"})).toBeNull();
  });
  it("rejects an arbitrary hosted QR origin",async()=>{
    await expect(renderLetter({},"https://foreign.onrender.com")).rejects.toThrow();
  });
});

it("persists the full hosted demo, limits roles, and reopens changed records without sessions",async()=>{
  const now=Date.parse("2027-01-04T06:30:00+05:30");
  const {state,credentials,parentCodes}=hostedFixture(now);
  const parts:Record<string,string>={};
  let manifest="",revision=0,available=true,changed=0;
  const objects=new Map<string,Buffer>();
  const open=()=>repository(async (method,args)=>{
    if(method==="read")return {revision,linked:revision>0,...(revision && revision!==args.known_revision?{manifest,parts}:{})};
    expect(method).toBe("save");
    expect(args.expected_revision).toBe(revision);
    const changes=args.changes as {upsert:Record<string,string>;remove:string[]};
    changed=Object.keys(changes.upsert).length;
    Object.assign(parts,changes.upsert);
    for(const ref of Object.keys(parts)) if(changes.remove.includes(ref.split(":")[2])) delete parts[ref];
    manifest=String(args.new_manifest);
    return ++revision;
  },key,{
    assertPrivate:async()=>{if(!available)throw Error("Private bucket unavailable");},
    put:async(k,v)=>{objects.set(k,v);},
    get:async k=>objects.get(k)!,
  });
  const db=open();
  expect(await db.read()).toBeNull();
  await db.save(state,[]);
  expect(changed).toBeLessThan(1200);
  expect(objects.size).toBeGreaterThan(100);
  expect(JSON.stringify(parts)).not.toContain("DEMO-STUDENT");
  expect(await open().read()).toEqual(state);
  const subjects=new Map(credentials.map(c=>[c.identifier,randomUUID()]));
  const connect=()=>connection(open(),undefined,()=>now,async a=>subjects.get(a.identifier)??null);
  const load=connect();
  const app=await load();
  let token="";
  for(const role of ["STUDENT","FACULTY","HOD","ADMIN","OFFICE","LAB","COORDINATOR"]){
    const {identifier,password,totp}=credentials.find(c=>c.identifier==="DEMO-"+role)!;
    const code=totp?new TOTP({secret:Secret.fromBase32(totp)}).generate({timestamp:now}):undefined;
    if(code)expect(await app.login(identifier,password)).toBe("mfa");
    const result=await app.login(identifier,password,code);
    if(!result||typeof result==="string")throw Error("Login failed");
    expect(changed).toBeLessThan(5);
    const {session}=result;
    expect(session.active.role).toBe(role.toLowerCase());
    expect(app.overview(result.token,session.csrf)).toBeTruthy();
    if(role==="STUDENT"){
      token=result.token;
      expect(app.tool(token,session.csrf,"online")).toBeTruthy();
      expect(app.directory(token)).toBeNull();
      expect(app.tool(token,session.csrf,"staff")).toBeNull();
      expect(app.family({identifier,code:parentCodes[identifier]})).toBeTruthy();
    }
    if(role==="FACULTY"){
      const action=app.tool(result.token,session.csrf,"staff")!.actions[0];
      await app.updateTool(result.token,session.csrf,{tool:"staff",id:action.id,key:randomUUID(),values:{}});
      const mentor=session.grants.find(g=>g.role==="mentor")!;
      expect((await app.switch(result.token,session.csrf,mentor.id))?.active.role).toBe("mentor");
    }
  }
  const reopened=await connect()();
  expect(reopened.read(token)).toBeNull();
  const after=await open().read();
  expect(after?.audit.some(e=>e.action==="staff.in")).toBe(true);
  const student=credentials.find(c=>c.identifier==="DEMO-STUDENT")!;
  subjects.set(student.identifier,randomUUID());
  expect(await reopened.login(student.identifier,student.password)).toBeNull();
  subjects.delete(student.identifier);
  expect(await reopened.login(student.identifier,student.password)).toBeNull();
  available=false;
  await expect(load()).rejects.toThrow("Private bucket");
},90000);
