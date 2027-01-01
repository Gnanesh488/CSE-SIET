import {afterEach,expect,it,vi} from "vitest";
import {randomBytes,randomUUID} from "node:crypto";
import {providerStatus} from "@/server/integration/provider-status";

const token=()=>randomBytes(16).toString("hex");
const config={
  SIET_RESEND_KEY:"re_"+token(), SIET_RESEND_DOMAIN_ID:randomUUID(), SIET_RESEND_DOMAIN:"notices.example.invalid",
  SIET_TWILIO_KEY_SID:"SK"+token(), SIET_TWILIO_KEY_SECRET:token(), SIET_TWILIO_ACCOUNT_SID:"AC"+token(),
  SIET_SMS_NUMBER_SID:"PN"+token(), SIET_SMS_NUMBER:"+12025550100",
  SIET_WHATSAPP_SENDER_SID:"XE"+token(), SIET_WHATSAPP_NUMBER:"+12025550101",
};
const responses=[
  {name:config.SIET_RESEND_DOMAIN,id:config.SIET_RESEND_DOMAIN_ID,status:"verified",capabilities:{sending:"enabled"}},
  {account_sid:config.SIET_TWILIO_ACCOUNT_SID,sid:config.SIET_SMS_NUMBER_SID,status:"in-use",
    phone_number:config.SIET_SMS_NUMBER,capabilities:{sms:true}},
  {sid:config.SIET_WHATSAPP_SENDER_SID,status:"ONLINE",sender_id:"whatsapp:"+config.SIET_WHATSAPP_NUMBER},
];
afterEach(()=>vi.unstubAllGlobals());

it("uses only vendor GET endpoints, separates credentials and returns no provider data",async()=>{
  let i=0;
  const fetcher=vi.fn<(url:string,init:RequestInit)=>Promise<Response>>(async()=>Response.json(responses[i++]));
  vi.stubGlobal("fetch",fetcher);
  const result=await providerStatus(config);
  expect(result).toEqual({scope:"sender-configuration",ok:true,checks:{email:"verified",sms:"verified",whatsapp:"verified"},
    messageSent:false,deliveryTested:false,productionReady:false});
  expect(fetcher.mock.calls.map(([url])=>url)).toEqual([
    "https://api.resend.com/domains/"+config.SIET_RESEND_DOMAIN_ID,
    "https://api.twilio.com/2010-04-01/Accounts/"+config.SIET_TWILIO_ACCOUNT_SID+
      "/IncomingPhoneNumbers/"+config.SIET_SMS_NUMBER_SID+".json",
    "https://messaging.twilio.com/v2/Channels/Senders/"+config.SIET_WHATSAPP_SENDER_SID,
  ]);
  for(const [url,options] of fetcher.mock.calls){
    expect(options).toMatchObject({method:"GET",cache:"no-store",redirect:"error"});
    expect(options.signal).toBeTruthy();
    expect(options.body).toBeUndefined();
    expect(new Headers(options.headers).get("authorization")).toBe(url.includes("resend.com")?
      "Bearer "+config.SIET_RESEND_KEY:
      "Basic "+Buffer.from(config.SIET_TWILIO_KEY_SID+":"+config.SIET_TWILIO_KEY_SECRET).toString("base64"));
  }
});
it("rejects missing settings and malformed identifiers before contacting providers",async()=>{
  const request=vi.fn();
  vi.stubGlobal("fetch",request);
  expect((await providerStatus({})).ok).toBe(false);
  const result=await providerStatus({...config,SIET_RESEND_DOMAIN_ID:"../other",
    SIET_SMS_NUMBER:"not a number",SIET_WHATSAPP_SENDER_SID:"XE/other"});
  expect(new Set(Object.values(result.checks))).toEqual(new Set(["invalid configuration"]));
  expect(request).not.toHaveBeenCalled();
});
it("keeps mismatches separate from pending approvals and missing SMS capability",async()=>{
  const replies=vi.fn();
  vi.stubGlobal("fetch",replies);
  for(const [change,reason] of [
    [[{name:"different.invalid"},{account_sid:"AC"+token()},{sender_id:"whatsapp:+12025550105"}],"identity mismatch"],
    [[{capabilities:{sending:"disabled"}},{capabilities:{sms:false}},{status:"PENDING_VERIFICATION"}],"not ready"],
  ] as const){
    change.forEach((patch,i)=>replies.mockResolvedValueOnce(Response.json({...responses[i],...patch})));
    const result=await providerStatus(config);
    expect(result.ok).toBe(false);
    expect(new Set(Object.values(result.checks))).toEqual(new Set([reason]));
  }
});
it("redacts provider exceptions and rejects oversized results, redirects and denied access",async()=>{
  const replies=vi.fn().mockRejectedValueOnce(Error(config.SIET_RESEND_KEY))
    .mockResolvedValueOnce(Response.json({...responses[1],extra:"x".repeat(65536)}))
    .mockResolvedValueOnce(Response.redirect("https://example.invalid"));
  vi.stubGlobal("fetch",replies);
  expect((await providerStatus(config)).checks).toEqual({email:"unavailable",sms:"unavailable",whatsapp:"unavailable"});
  replies.mockImplementation(async()=>new Response(config.SIET_SMS_NUMBER,{status:403}));
  const report=await providerStatus(config);
  expect(Object.values(report.checks)).toEqual(Array(3).fill("access denied"));
  expect(JSON.stringify(report)).not.toContain(config.SIET_SMS_NUMBER);
});
