import { enqueue, processDeliveries } from "../campus/parents";
import { parseAccounts } from "../auth/domain";
import type { repository } from "../auth/persistence";
import { due, tick } from "./service";

type Database = ReturnType<typeof repository>;

// One atomic attempt. Competing workers can compute the same tick but only
// one revision can commit. A retry must start with a fresh database read.
export async function runJobs(db: Database, now = Date.now()) {
  const state = await db.read();
  if (!state || !db.linked) throw Error("A migrated synthetic workspace is required.");
  parseAccounts(state.accounts);
  const jobs = due(state, now);
  const before = state.campus?.events.length ?? 0;
  enqueue(state, now);
  const notifications = (state.campus?.events.length ?? 0) - before;
  const outcomes = processDeliveries(state, now);
  if (jobs.length || notifications || Object.values(outcomes).some(Boolean)) {
    tick(state, now);
    state.audit.push({
      at: now, actor: "system", action: "reports.worker", subject: String(db.revision),
      reason: jobs.length + " schedules checked, " + notifications + " simulated notices queued, " +
        outcomes.simulated + " simulated, " + outcomes.deferred + " deferred, " + outcomes.exhausted + " need review",
    });
    if (Buffer.byteLength(JSON.stringify(state)) >= 200 * 1024 * 1024)
      throw Error("Workspace storage limit reached.");
    await db.save(state, []);
  }
  return {
    revision: db.revision, checked: jobs.length, notifications, ...outcomes,
    retrying: jobs.filter(j => j.status === "Retrying").length,
    stopped: jobs.filter(j => j.status === "Stopped").length,
    failed: jobs.filter(j => j.status === "Failed").length,
  };
}
