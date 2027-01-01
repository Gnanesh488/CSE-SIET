import { randomUUID } from "node:crypto";
import { hash, type Event } from "../campus/core";
import { deliveryIndex } from "../campus/parents";
import type { State } from "../auth/policy";

type Environment = Record<string, string | undefined>;
type Receipt = { status: "accepted" | "delivered" | "failed"; receipt: string };
type Gateway = (message: Event, prior: string) => Promise<Receipt>;

// Use only an operator-configured sandbox. No route accepts an endpoint, a
// recipient address or arbitrary content. No credentials are sent on redirects.
export function noticeGateway(env: Environment): Gateway | undefined {
  const mode = env.SIET_NOTICE_MODE ?? "simulate";
  if (mode === "simulate") return;
  const url = env.SIET_NOTICE_URL ?? "", token = env.SIET_NOTICE_TOKEN ?? "";
  if (mode !== "sandbox" || env.NODE_ENV === "production" || env.SIET_SYNTHETIC_DEV !== "1" ||
      env.SIET_REPORT_WORKER !== "external" || env.SIET_STORAGE_MODE !== "supabase-preview" ||
      !/^[A-Za-z0-9._~-]{32,512}$/.test(token) ||
      !/^(https:\/\/[a-z0-9.-]+|http:\/\/127\.0\.0\.1:[0-9]{1,5})$/.test(url) ||
      new URL(url).origin !== url)
    throw Error("Invalid notice sandbox configuration.");
  return async (message, prior) => {
    // Independent workers can observe the same revision. Never use the
    // worker's random event ID, timestamp or retry number as the provider key.
    const key = hash(["siet-sandbox-v1",message.v.key,message.v.consent]);
    const {channel,language} = message.v;
    if (!["Email","SMS","WhatsApp","In-app","Push"].includes(channel) ||
        !["English","Kannada","Hindi"].includes(language)) throw Error("Unsupported notice route.");
    const response = await fetch(url + "/v1/test-notices/" + key, {
      method: prior ? "GET" : "PUT", redirect:"error", cache:"no-store",
      signal:AbortSignal.timeout(4000),
      headers: { Authorization:"Bearer " + token, "Idempotency-Key":key,
        "Content-Type":"application/json", Accept:"application/json" },
      body: prior ? undefined : JSON.stringify({
        sandbox:true, channel, language, template:"siet-connection-test",
      }),
    });
    if (![200,201,202].includes(response.status) || !response.body ||
        !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) {
      await response.body?.cancel();
      throw Error("Receipt unavailable.");
    }
    const reader = response.body.getReader();
    let size = 0;
    const chunks: Uint8Array[] = [];
    try {
      for (;;) {
        const {done,value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 4096) throw Error("Receipt exceeds limit.");
        chunks.push(value);
      }
    } finally { await reader.cancel(); }
    const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (data?.sandbox !== true || data.key !== key || data.channel !== channel ||
        typeof data.receipt !== "string" || !/^[a-zA-Z0-9_-]{8,96}$/.test(data.receipt) ||
        (prior && data.receipt !== prior) || !["accepted","delivered","failed"].includes(data.status) ||
        (response.status === 202 && data.status !== "accepted"))
      throw Error("Invalid sandbox receipt.");
    return { status:data.status, receipt:data.receipt };
  };
}

export async function deliverSandbox(state: State, now: number, gateway?: Gateway) {
  const totals = {confirmed:0, awaiting:0, retryingNotices:0, review:0};
  const events = state.campus?.events ?? [];
  const queued = events.filter(e => e.kind === "message" && e.v.transport === "sandbox" && e.at <= now);
  if (!queued.length) return totals;
  const lookup = deliveryIndex(state);
  const seen = new Set<string>();
  const batch = [];
  for (const message of queued) {
    const info = lookup(message);
    if (seen.has(message.v.key) || info.next > now ||
        !["Queued","Retry scheduled","Awaiting receipt"].includes(info.status)) continue;
    seen.add(message.v.key);
    batch.push({message,info});
    if (batch.length === 10) break;
  }
  if (!batch.length) return totals;
  if (!gateway) throw Error("Sandbox notices require the configured notice worker.");
  // Bound each tick to one group of requests. Retain attempts in source order.
  const replies = await Promise.allSettled(batch.map(({message,info}) => gateway(message,info.receipt)));
  // A receipt identifies exactly one message across worker restarts. Examine
  // every reply before accepting any of them so ordering cannot decide a tie.
  const owners = new Map<string,string>();
  for (const event of events) {
    const receipt = event.v.receipt;
    if (event.kind !== "delivery" || event.v.transport !== "sandbox" || !receipt) continue;
    if (owners.has(receipt) && owners.get(receipt) !== event.ref)
      throw Error("Ambiguous delivery history.");
    owners.set(receipt,event.ref);
  }
  const conflicts = new Set<string>();
  for (const [i,reply] of replies.entries()) {
    if (reply.status !== "fulfilled") continue;
    const {receipt}=reply.value;
    const owner=owners.get(receipt);
    if (owner && owner !== batch[i].message.id) conflicts.add(receipt);
    owners.set(receipt,batch[i].message.id);
  }
  for (const [i,reply] of replies.entries()) {
    const {message,info} = batch[i];
    const result = reply.status === "fulfilled" ? reply.value : undefined;
    const ambiguous = !!result && conflicts.has(result.receipt);
    const receipt = ambiguous ? info.receipt : result?.receipt ?? info.receipt;
    let status: string;
    if (ambiguous) {
      totals.review++;
      status = "Needs review";
    } else if (result?.status === "delivered") {
      totals.confirmed++;
      status = "Sandbox confirmed";
    } else if (result?.status === "failed" || info.cycle + 1 >= (receipt ? 6 : 3)) {
      totals.review++;
      status = "Needs review";
    } else if (receipt) {
      totals.awaiting++;
      status = "Awaiting receipt";
    } else {
      totals.retryingNotices++;
      status = "Retry scheduled";
    }
    events.push({kind:"delivery",by:"system",person:"",ref:message.id,at:now,id:randomUUID(),
      files:[],v:{status,receipt,transport:"sandbox"}});
  }
  return totals;
}
