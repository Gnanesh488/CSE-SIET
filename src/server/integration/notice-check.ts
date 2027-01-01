import { hash, type Event } from "../campus/core";
import { noticeGateway } from "./notice-gateway";
import { validOrigin } from "../auth/domain";

// Standalone, recipient-free sandbox traffic. No access to the workspace or queue.
export async function checkNoticeRoutes(env: Record<string,string|undefined>, run: string) {
  if (!validOrigin(env.SIET_DEV_ORIGIN) || (env.SIET_IDENTITY_MODE ?? "local") !== "local" ||
      !/^[a-f0-9]{32}$/.test(run)) throw Error("Expected isolated synthetic worker and run ID.");
  const gateway = noticeGateway(env);
  if (!gateway) throw Error("A sandbox gateway is required.");
  const results = [];
  const seen = new Set<string>();
  for (const language of ["English","Kannada","Hindi"]) {
    const batch = ["Email","SMS","WhatsApp","In-app","Push"].map(async channel=>{
      const key = hash(["siet-route-check-v1",run,channel,language]);
      const sample: Event = {id:key,kind:"message",ref:"",by:"system",person:"",at:0,files:[],
        v:{key,channel,language,consent:"synthetic-route-check",transport:"sandbox"}};
      try {
        const first = await gateway(sample,"");
        if (seen.has(first.receipt)) throw Error();
        seen.add(first.receipt);
        // Check that a replay has the same receipt before consulting its latest state.
        const replay = await gateway(sample,"");
        if (first.receipt !== replay.receipt ||
            (first.status !== "accepted" && first.status !== replay.status)) throw Error();
        const latest = await gateway(sample,first.receipt);
        if (replay.status !== "accepted" && latest.status !== replay.status) throw Error();
        return {channel,language,status:latest.status};
      } catch {
        return {channel,language,status:"unverified"};
      }
    });
    results.push(...await Promise.all(batch));
  }
  return {ok:results.every(item=>item.status === "delivered"),results};
}
