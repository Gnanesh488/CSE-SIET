import { jobHealth } from "./monitor";
import { deliverSandbox, noticeGateway } from "../integration/notice-gateway";
import { enqueue, processDeliveries } from "../campus/parents";
import { parseAccounts } from "../auth/domain";
import type { repository } from "../auth/persistence";
import { due, tick } from "./service";

type Database = ReturnType<typeof repository>;

// One atomic attempt. Competing workers can compute the same tick but only
// one revision can commit. A retry must start with a fresh database read.
export async function runJobs(db: Database, now = Date.now(), env: Record<string,string | undefined> = process.env) {
  const gateway = noticeGateway(env);
  const state = await db.read();
  if (!state || !db.linked) throw Error("A migrated synthetic workspace is required.");
  parseAccounts(state.accounts);
  const jobs = due(state, now);
  const before = state.campus?.events.length ?? 0;
  enqueue(state, now, env.SIET_NOTICE_MODE ?? "simulate");
  const notifications = (state.campus?.events.length ?? 0) - before;
  const outcomes = {
    ...processDeliveries(state, now, env.SIET_SIMULATED_UNAVAILABLE_CHANNELS ?? ""),
    ...await deliverSandbox(state, now, gateway),
  };
  if (jobs.length || notifications || Object.values(outcomes).some(Boolean)) {
    tick(state, now);
    state.audit.push({
      at: now, actor: "system", action: "reports.worker", subject: String(db.revision),
      reason: jobs.length + " schedules checked, " + notifications + " notices queued, " +
        outcomes.simulated + " simulated, " + outcomes.deferred + " deferred, " + (outcomes.exhausted + outcomes.review) + " need review, " +
        outcomes.confirmed + " sandbox confirmations, " + outcomes.awaiting + " awaiting receipt, " +
        outcomes.retryingNotices + " sandbox retries",
    });
    if (Buffer.byteLength(JSON.stringify(state)) >= 200 * 1024 * 1024)
      throw Error("Workspace storage limit reached.");
    await db.save(state, []);
  }
  return {
    health: jobHealth(state, now, !!gateway),
    revision: db.revision, checked: jobs.length, notifications, ...outcomes,
    retrying: jobs.filter(j => j.status === "Retrying").length,
    stopped: jobs.filter(j => j.status === "Stopped").length,
    failed: jobs.filter(j => j.status === "Failed").length,
  };
}
