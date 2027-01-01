import type { State } from "../auth/policy";
import type { repository } from "../auth/persistence";
import { reconcile } from "../auth/recovery";
import { localDay } from "../academics/catalogue";
import { deliverySummary } from "../campus/parents";
import { due } from "./service";

// Compare the committed backlog with the current clock, including failures
// from earlier ticks. No account, recipient, template or receipt identifiers.
export function jobHealth(state: State, now: number, sandbox: boolean) {
  const { totals: notices } = deliverySummary(state, now);
  const jobs = state.reporting?.jobs ?? [];
  const ready = due(state, now);
  const today = localDay(now);
  const reports = {
    due: ready.length,
    overdue: ready.filter(j => j.next < today).length,
    retrying: jobs.filter(j => j.status === "Retrying").length,
    failed: jobs.filter(j => j.status === "Failed").length,
    stoppedWithError: jobs.filter(j => j.status === "Stopped" && j.error).length,
  };
  const transportMismatch = !sandbox && notices.pendingSandbox > 0;
  const attention = Boolean(notices.invalid || notices.review || notices.overdue ||
    reports.failed || reports.overdue || reports.stoppedWithError || transportMismatch);
  return { attention, transportMismatch, notices, reports };
}

// Use a fresh repository to force full private-object readback. The second
// read must still see the same revision or the operator needs a new sample.
export async function inspectWorkspace(db: ReturnType<typeof repository>, sandbox: boolean, now = Date.now()) {
  if (db.revision !== -1) throw Error("Use a new storage connection.");
  await db.assertPrivateStorage();
  const state = await db.read();
  if (!state || !db.linked) throw Error("Linked storage required.");
  const totals = reconcile(state);
  const health = jobHealth(state, now, sandbox);
  const revision = db.revision;
  if (await db.read() !== undefined || db.revision !== revision)
    throw Error("Workspace changed during verification.");
  return { revision, totals, health };
}
