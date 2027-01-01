// Operator-only, read-only checks. Never accept a caller-provided API origin.
type Env = Record<string, string | undefined>;
type Status = "verified" | "unconfigured" | "invalid configuration" | "access denied" |
  "unavailable" | "identity mismatch" | "not ready";
const e164 = /^\+[1-9]\d{6,14}$/;
const sid = (prefix:string, value?:string) =>
  !!value && value.startsWith(prefix) && /^[a-f0-9]{32}$/i.test(value.slice(2));

async function inspect(url:string, authorization:string, validate:(data:Record<string,unknown>)=>Status):Promise<Status> {
  try {
    const response = await fetch(url,{
      method:"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000),
      headers:{Authorization:authorization,Accept:"application/json","User-Agent":"SIET-provider-check/1"},
    });
    if (response.status!==200 || !response.body ||
        !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) {
      await response.body?.cancel();
      return response.status===401 || response.status===403 ? "access denied" : "unavailable";
    }
    const reader=response.body.getReader();
    const chunks:Uint8Array[]=[];
    let size=0;
    try {
      for (;;) {
        const {done,value}=await reader.read();
        if (done) break;
        if ((size+=value.length)>65536) return "unavailable";
        chunks.push(value);
      }
    } finally { await reader.cancel(); }
    const body=JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || typeof body!=="object" || Array.isArray(body)) return "unavailable";
    return validate(body);
  } catch { return "unavailable"; }
}

async function email(env:Env):Promise<Status> {
  const id=env.SIET_RESEND_DOMAIN_ID, name=env.SIET_RESEND_DOMAIN, key=env.SIET_RESEND_KEY;
  if (!id && !name && !key) return "unconfigured";
  if (!id || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ||
      !key || !/^re_[a-z0-9_-]{12,256}$/i.test(key) || !name || name.length>253 ||
      !/^(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}$/i.test(name)) return "invalid configuration";
  return inspect("https://api.resend.com/domains/"+id,"Bearer "+key,data=>{
    if (data.id!==id || typeof data.name!=="string" ||
        data.name.toLowerCase()!==name.toLowerCase()) return "identity mismatch";
    const capabilities=data.capabilities as Record<string,unknown> | undefined;
    return data.status==="verified" && capabilities?.sending==="enabled" ? "verified" : "not ready";
  });
}

async function twilio(env:Env, sms:boolean):Promise<Status> {
  const id=sms ? env.SIET_SMS_NUMBER_SID : env.SIET_WHATSAPP_SENDER_SID;
  const sender=sms ? env.SIET_SMS_NUMBER : env.SIET_WHATSAPP_NUMBER;
  if (!id && !sender) return "unconfigured";
  const account=env.SIET_TWILIO_ACCOUNT_SID, key=env.SIET_TWILIO_KEY_SID, secret=env.SIET_TWILIO_KEY_SECRET;
  if (!sid("AC",account) || !sid("SK",key) || !secret || !/^[a-z0-9_-]{20,128}$/i.test(secret) ||
      !sid(sms ? "PN":"XE",id) || !sender || !e164.test(sender)) return "invalid configuration";
  const auth="Basic "+Buffer.from(key+":"+secret).toString("base64");
  const url=sms ? "https://api.twilio.com/2010-04-01/Accounts/"+account+"/IncomingPhoneNumbers/"+id+".json"
    : "https://messaging.twilio.com/v2/Channels/Senders/"+id;
  return inspect(url,auth,data=>{
    if (data.sid!==id || (data.account_sid!==undefined && data.account_sid!==account))
      return "identity mismatch";
    if (!sms) {
      if (data.sender_id!=="whatsapp:"+sender) return "identity mismatch";
      return data.status==="ONLINE" ? "verified" : "not ready";
    }
    if (data.account_sid!==account || data.phone_number!==sender) return "identity mismatch";
    const capabilities=data.capabilities as Record<string,unknown> | undefined;
    return data.status==="in-use" && capabilities?.sms===true ? "verified" : "not ready";
  });
}

export async function providerStatus(env:Env) {
  const [domain, sms, whatsapp]=await Promise.all([email(env),twilio(env,true),twilio(env,false)]);
  const checks={email:domain,sms,whatsapp};
  return {scope:"sender-configuration",checks,ok:Object.values(checks).every(s=>s==="verified"),
    messageSent:false,deliveryTested:false,productionReady:false};
}
