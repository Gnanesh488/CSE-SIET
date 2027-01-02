import type { HostedLogin } from "./hosted-auth";
import type { LinkedIdentity } from "./supabase";
import { parseAccounts } from "./domain";
import type { repository } from "./persistence";
import { SyntheticStore } from "./store";

// Read-only methods keep their normal signatures. Methods which can change
// sessions, data or scheduled jobs must finish before HTTP acknowledgement.
const writers = [
  "login", "switch", "logout", "requestRecovery", "recover", "manage",
  "changeRecords", "preview", "changeAcademics", "updateCourses", "updateSchedule",
  "updateAttendance", "updateAssessments", "updateOverview", "changeCampus", "updateTool",
  "runDueReports", "reportCentre", "reportBatch", "reportAction",
] as const satisfies readonly (keyof SyntheticStore)[];
type Writer = typeof writers[number];
export type Connected = Omit<SyntheticStore, Writer | "staged" | "adoptWorkerRevision"> & {
  [K in Writer]: (...args: Parameters<SyntheticStore[K]>) =>
    Promise<Awaited<ReturnType<SyntheticStore[K]>>>;
};

export function connection(db: ReturnType<typeof repository>, identity?: LinkedIdentity, clock:()=>number = Date.now, hosted?: HostedLogin) {
  if (identity && hosted) throw Error("Choose one identity mode.");
  let reading: Promise<Connected> | undefined;
  let live: Connected | undefined;
  let owner: SyntheticStore | undefined;
  let tail = Promise.resolve();
  function serial<T>(work: () => Promise<T>) {
    const result = tail.then(work);
    tail = result.then(() => {}, () => {});
    return result;
  }
  function refresh(): Promise<Connected> {
    return serial(async () => {
      if (hosted || identity?.attendance || identity?.assessment) await db.assertPrivateStorage();
      const previous = db.revision;
      const state = await db.read();
      if (state === undefined && live) return live;
      if (live && state && db.revision === previous + 1 && owner?.adoptWorkerRevision(state, previous))
        return live;
      // Any other external commit invalidates existing sessions and in-flight forms.
      live = undefined;
      if (!state) throw Error("Initialize the dedicated preview database first.");
      if (hosted && (!db.linked || !state.audit.some(e=>e.action==="demo.hosted" && e.subject==="CSE")))
        throw Error("A dedicated hosted CSE demo is required.");
      const accounts = parseAccounts(state.accounts);
      if (identity && !db.linked) throw Error("Linked preview storage required.");
      const store = new SyntheticStore(
        accounts, clock,
        () => { throw Error("Unstaged database write."); },
        state.audit, identity?.bind(accounts), state.register, state.academics, state.courses,
        state.calendar, state.attendance, state.assessments, state.campus, state.reporting, !!identity, identity?.studentProgress === true,
        identity?.attendance, identity?.assessment, hosted,
      );
      const wrapped = new Proxy(store, {
        get(target, key) {
          if (writers.includes(key as Writer)) {
            return (...args: unknown[]) => {
              // A read issued after a queued mutation must wait behind that mutation.
              reading = undefined;
              return serial(async () => {
                if (live !== wrapped) throw Error("The database revision changed.");
                return target.staged(
                  draft => Reflect.apply(draft[key as Writer], draft, args),
                  db.save,
                );
              });
            };
          }
          const value = Reflect.get(target, key);
          return typeof value === "function" ? value.bind(target) : value;
        },
      }) as unknown as Connected;
      owner = store;
      live = wrapped;
      return wrapped;
    });
  }
  // Share only overlapping revision probes. A later request always rechecks
  // the database, even after an outage. Session checks stay per request.
  return () => {
    if (reading) return reading;
    const pending: Promise<Connected> = refresh().finally(() => {
      if (reading === pending) reading = undefined;
    });
    reading = pending;
    return pending;
  };
}
