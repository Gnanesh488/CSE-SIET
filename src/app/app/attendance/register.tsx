"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, RefreshCw, WifiOff } from "lucide-react";
import {
  latest,
  effective,
  type AttendanceView,
  type Sheet,
  type Marks,
  type Operation,
} from "@/shared/attendance";
import { vault, onClear, clearAttendance, type Draft } from "./vault";
import { acknowledgement, drain, EndedSession } from "@/shared/attendance-sync";
import { correctionPreview, offlineWeek } from "@/shared/offline";
import Report from "./report";
const api = "/api/v1/attendance";
const stamp = (ms: number) =>
  new Date(ms).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
const describe = (s: Sheet) =>
  s.date +
  " · " +
  s.start +
  "–" +
  s.end +
  " · " +
  s.title +
  " · " +
  s.section +
  " " +
  s.lab;
const state = (s: Sheet, now: number) =>
  s.kind === "Cancelled"
    ? "Cancelled"
    : s.history.length
      ? s.locked
        ? "Locked"
        : "Submitted"
      : s.opens > now
        ? "Upcoming"
        : s.locked
          ? "Overdue"
          : "Missing";
type View = AttendanceView & { expires: number };
type Decision = {
  action: "approve" | "reject";
  session: string;
  base: string;
  key: string;
  ticket: string;
  reason: string;
};
export default function Register({
  initial,
  csrf,
  requests,
  linked,
}: {
  linked: boolean;
  requests: boolean;
  initial: View;
  csrf: string;
}) {
  const [v, set] = useState(initial),
    [id, select] = useState(""),
    [tab, show] = useState(requests ? "Requests" : initial.mode === "student" ? "Reports" : "Register"),
    [status, filterStatus] = useState(requests ? "Pending" : "All"),
    [source, filterSource] = useState("All");
  const tickets = v.tickets.filter((t) =>
    (status === "All" || status === t.status) &&
    (source === "All" || source === (t.leaveId ? "Leave / OD" : t.adjustment ? "Other credit" : "Actual attendance")),
  );
  const [unreadable, warn] = useState<string[]>([]);
  const ended = useRef(false);
  const [queue, list] = useState<Draft[]>([]),
    [online, network] = useState(true),
    [busy, working] = useState(false),
    [msg, say] = useState(""),
    [expired, expire] = useState(false);
  const [editing, edit] = useState<Draft>(),
    running = useRef(false);
  const cache = useMemo(
    () => vault(csrf, initial.expires),
    [csrf, initial.expires],
  );
  const pending = v.sheets.filter((s) =>
    ["Missing", "Overdue"].includes(state(s, v.now)),
  );
  const current =
    v.sheets.find((s) => s.id === id) ?? pending[0] ?? v.sheets[0];
  const headers = useMemo(
    () => ({ "Content-Type": "application/json", "X-CSRF-Token": csrf }),
    [csrf],
  );
  const exit = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    expire(true);
    list([]);
    void clearAttendance();
  }, []);
  const active = useCallback(() => !ended.current && Date.now() < initial.expires, [initial.expires]);
  const scan = useCallback(async () => {
    const snapshot = await cache.scan();
    if (!active()) throw new EndedSession();
    list(snapshot.items);
    warn(snapshot.unreadable);
    return snapshot.items;
  }, [cache, active]);
  const refresh = useCallback(async () => {
    const r = await fetch(api, { cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (r.status === 401 || r.status === 403) return exit();
    if (!r.ok) throw Error();
    const view: View = await r.json();
    if (!active() || view.mode !== initial.mode || view.expires !== initial.expires)
      return exit();
    set(view);
  }, [exit, initial.mode, initial.expires, active]);
  const send = useCallback(
    async (op: Operation | Decision) => {
      if (!active()) throw new EndedSession();
      const r = await fetch(api, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify(op),
      });
      const result = await acknowledgement(r, initial);
      if (typeof result === "string") return result;
      if (!active()) throw new EndedSession();
      set(result);
      return "";
    },
    [active, headers, initial],
  );
  const sync = useCallback(async () => {
    if (running.current || ended.current) return;
    running.current = true;
    working(true);
    try {
      const flush = async () => {
        const items = await scan();
        if (!navigator.onLine) {
          say("Offline. Saved items stay on this device until session expiry.");
          return;
        }
        const { completed, held, retry } = await drain(items, send, cache, active);
        await scan();
        if (retry || held || completed) {
          const summary = completed + " synced · " + held + " need review.";
          say(retry ? "Sync unavailable for " + retry + ". " + summary +
            " Unconfirmed items stay queued. Retry now or wait one minute." : summary);
        }
        await refresh();
      };
      // Only one tab drains the queue at a time. Server receipts also protect
      // retries on browsers without Web Locks or after a lost response.
      if (navigator.locks) await navigator.locks.request("siet-attendance-sync", () => flush());
      else await flush();
    } catch (err) {
      if (err instanceof EndedSession) return exit();
      say("Sync unavailable. Check your connection and browser storage, then retry.");
    } finally {
      running.current = false;
      working(false);
    }
  }, [cache, scan, active, exit, send, refresh]);
  useEffect(() => {
    if (expired) return;
    const reconnect = () => {
        network(true);
        void sync();
      },
      offline = () => network(false);
    const check = () => {
      if (Date.now() >= initial.expires) exit();
      else if (navigator.onLine) void sync();
      else
        set((old) => ({
          ...old,
          now: Date.now(),
          sheets: old.sheets.map((s) => ({
            ...s,
            locked: s.due <= Date.now(),
          })),
        }));
    };
    const timer = setTimeout(() => {
      network(navigator.onLine);
      check();
    }, 0);
    const expiry = setTimeout(exit, Math.max(0, initial.expires - Date.now()));
    const retry = setInterval(check, 60000);
    const unsubscribe = onClear(() => {
      ended.current = true;
      list([]);
      expire(true);
    });
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", offline);
    return () => {
      clearTimeout(expiry);
      clearTimeout(timer);
      clearInterval(retry);
      unsubscribe();
      window.removeEventListener("online", reconnect);
      window.removeEventListener("offline", offline);
    };
  }, [exit, sync, initial.expires, expired]);
  async function save(op: Operation, submit: boolean) {
    if (running.current) return;
    const item = {
      op,
      label: describe(current),
      send: submit && op.action === "submit",
    };
    if (submit && op.action === "request") {
      await direct(op);
      return;
    }
    try {
      await cache.put(item, editing?.op.key);
      list(await cache.list());
      edit(undefined);
      say(
        item.send
          ? "Queued for synchronization."
          : "Draft saved on this device. Open it to continue.",
      );
      if (item.send) await sync();
    } catch {
      say(
        "Protected storage unavailable. No draft was saved. Enable browser storage and retry.",
      );
    }
  }
  async function direct(op: Operation | Decision) {
    working(true);
    try {
      const error = await send(op);
      if (error) {
        say(error);
        await refresh();
        return;
      }
      if (editing && "marks" in op) {
        await cache.remove(editing.op.key);
        list(await cache.list());
        edit(undefined);
      }
      say("Request updated.");
    } catch (err) {
      if (err instanceof EndedSession) return exit();
      say("Unable to confirm. Refresh before retrying.");
    } finally {
      working(false);
    }
  }
  if (expired)
    return (
      <main className="rec-body">
        Session ended. <a href="/login">Sign in again</a>
      </main>
    );
  return (
    <main className="records att">
      <header>
        <div>
          <a href="/app">
            <ArrowLeft size={17} />
            Workspace
          </a>
          <span>SIET · CSE / {v.mode}</span>
        </div>
      </header>
      <div className="rec-body">
        <div className="rec-heading">
          <h1>Attendance</h1>
          <button
            className="secondary"
            disabled={busy || !online}
            onClick={() => {
              say("");
              void sync();
            }}
          >
            <RefreshCw size={16} />
            Refresh and sync
          </button>
        </div>
        <div className="no-print">
          {linked && <p role="note">Linked sandbox · Changes are saved to the synthetic database.</p>}
          <p>
            {online ? (
              "Online"
            ) : (
              <>
                <WifiOff size={16} /> Offline
              </>
            )}{" "}
            · {queue.length} local items · {pending.length} missing sessions ·{" "}
            {v.tickets.filter((t) => t.status === "Pending").length} pending
            requests
          </p>
          {v.mode !== "hod" && (
            <p>
              Keep this page open or use a prepared offline register. Local copies expire at{" "}
              {stamp(initial.expires)} IST or when you sign out or switch roles.
              Only synced entries count.
            </p>
          )}
          <div role="status" aria-live="polite">
            {msg && <p className="rec-notice">{msg}</p>}
          </div>
          {unreadable.length > 0 && (
            <aside className="rec-card">
              <p role="alert">{unreadable.length} protected item(s) could not be opened.
                Other entries can still sync. Check the published register before discarding anything.</p>
              <button className="secondary" disabled={busy} onClick={async () => {
                if (!confirm("Discard only the unreadable local copies? This cannot be undone.")) return;
                try {
                  for (const id of unreadable) await cache.remove(id);
                  await scan();
                } catch { say("Could not discard local copies. Check browser storage."); }
              }}>Discard unreadable copies</button>
            </aside>
          )}
          {queue.map((d) => {
            const sheet = v.sheets.find((x) => x.id === d.op.session);
            return (
              <article className="rec-card" key={d.op.key}>
                <strong>
                  {d.send
                    ? "Waiting to sync"
                    : d.error
                      ? "Needs review"
                      : "Local draft"}
                </strong>{" "}
                · {d.label}
                {d.error && <p role="alert">{d.error}</p>}
                {!sheet && <p>This session is no longer available to you. Contact the department before discarding your local copy.</p>}
                {sheet && d.op.base !== sheet.base && !d.send && <p>Compare the saved marks with the current register before making a correction.</p>}
                <div className="rec-actions">
                  {sheet && !d.send && (
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => {
                        select(sheet.id);
                        show("Register");
                        edit(d);
                      }}
                    >
                      Review draft
                    </button>
                  )}
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        confirm(
                          "Discard this local copy? Synced records are unaffected.",
                        )
                      ) {
                        try {
                          await cache.remove(d.op.key);
                          await scan();
                          edit(undefined);
                        } catch { say("Could not discard this copy. Check browser storage."); }
                      }
                    }}
                  >
                    Discard local copy
                  </button>
                </div>
              </article>
            );
          })}
          <nav className="rec-tabs">
            {["Register", "Requests", "Reports"].map((x) => (
              <button key={x} aria-pressed={tab === x} onClick={() => show(x)}>
                {x}
              </button>
            ))}
          </nav>
        </div>
        {tab === "Reports" ? (
          <Report v={v} />
        ) : tab === "Requests" ? (
          <>
            <div className="rec-actions">
              <label>
                Request status
                <select value={status} onChange={(e) => filterStatus(e.target.value)}>
                  {["All", "Pending", "Approved", "Rejected", "Superseded"].map((item) =>
                    <option key={item}>{item}</option>)}
                </select>
              </label>
              {v.mode !== "student" && (
                <label>
                  Request type
                  <select value={source} onChange={(e) => filterSource(e.target.value)}>
                    {["All", "Leave / OD", "Other credit", "Actual attendance"].map((item) =>
                      <option key={item}>{item}</option>)}
                  </select>
                </label>
              )}
              <span aria-live="polite">{tickets.length} of {v.tickets.length} requests</span>
            </div>
            {!tickets.length && <p>{v.tickets.length ? "No matching requests." : "No requests to review."}</p>}
            {tickets
              .slice()
              .reverse()
              .map((t) => {
                const s = v.sheets.find((s) => s.id === t.session)!;
                return (
                  <article className="rec-card" key={t.id}>
                    <h2>
                      {t.status} · {t.by} ·{" "}
                      {t.leaveId ? "Leave / OD credit" : t.adjustment ? "Adjusted credit" : "Actual attendance"}
                    </h2>
                    <p>{describe(s)}</p>
                    <p>
                      {t.reason} · {stamp(t.at)}
                    </p>
                    {Object.entries(t.changes).map(([id, value]) => {
                      const before = t.before?.[id] ??
                        (t.base === s.base ? (t.adjustment ? effective(s) : latest(s))[id] : undefined);
                      return (
                        <div key={id}>
                          <strong>{s.roster.find((p) => p.id === id)?.usn}</strong>
                          {s.periods.map((period, i) => {
                            if (before?.[i] === value[i]) return null;
                            const from = before?.[i] === "P" ? "Present" : before?.[i] === "A" ? "Absent" : "Unmarked";
                            const to = value[i] === "P" ? (t.adjustment ? "Credited" : "Present") : "Absent";
                            return <p key={period}>{period} · {before === undefined ? "Requested " : from + " → "}{to}</p>;
                          })}
                        </div>
                      );
                    })}
                    {t.status === "Pending" && s.base !== t.base && (
                      <p className="rec-notice">The register changed. Reject this request and ask for a new one.</p>
                    )}
                    {t.decision && (
                      <p>
                        {t.reviewer} · {t.decision}
                      </p>
                    )}
                    {v.mode === "hod" && t.status === "Pending" && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const data = new FormData(
                            e.currentTarget,
                            (e.nativeEvent as SubmitEvent).submitter,
                          );
                          void direct({
                            session: s.id,
                            base: s.base,
                            key: crypto.randomUUID(),
                            action:
                              data.get("action") === "approve"
                                ? "approve"
                                : "reject",
                            ticket: t.id,
                            reason: String(data.get("reason")),
                          });
                        }}
                      >
                        <label>
                          Decision reason
                          <input
                            name="reason"
                            required
                            minLength={3}
                            maxLength={400}
                          />
                        </label>
                        <div className="rec-actions">
                          <button
                            className="primary"
                            name="action"
                            value="approve"
                            disabled={!online || busy || s.base !== t.base}
                          >
                            {t.adjustment
                              ? "Approve adjustment"
                              : "Approve correction"}
                          </button>
                          <button
                            className="secondary"
                            disabled={!online || busy}
                            name="action"
                            value="reject"
                          >
                            Reject
                          </button>
                        </div>
                      </form>
                    )}
                  </article>
                );
              })}
          </>
        ) : !current ? (
          <p>
            No published sessions for this account. Check your timetable and
            enrolment.
          </p>
        ) : (
          <>
            <label>
              Published session
              <select
                value={current.id}
                onChange={(e) => {
                  select(e.target.value);
                  edit(undefined);
                  say("");
                }}
              >
                {v.sheets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {state(s, v.now)} · {describe(s)}
                  </option>
                ))}
              </select>
            </label>
            {v.mode !== "hod" && (
                <details className="rec-card no-print">
                  <summary>Prepare for offline use</summary>
                  <p>Save the selected week’s published timetable on a private device. Use a separate passphrase. Access expires at {stamp(initial.expires)} IST.</p>
                  {v.mode === "faculty" && <p>Includes unsubmitted classes that start before expiry. Pending and cancelled classes are view only. Locked corrections require HOD approval. Reconnect to sync before each deadline.</p>}
                  <form onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const input = new FormData(form);
                    const passphrase = String(input.get("passphrase") ?? "");
                    form.reset();
                    working(true);
                    try {
                      const week = offlineWeek(v, current, initial.expires, Date.now(),
                        new Set((await cache.list()).map(d => d.op.session)), describe, input.has("correction"));
                      if (await cache.prepare(week, passphrase)) {
                        const count = week.lessons.filter(l => "roster" in l).length;
                        say("Offline register ready. " + week.lessons.length + " scheduled, " + count + " available for marking. Bookmark the offline link.");
                      }
                    } catch {
                      say("Could not prepare this class. Check browser storage, connectivity and the 12-character passphrase requirement.");
                    } finally { working(false); }
                  }}>
                    {v.mode === "faculty" && current.history.length > 0 && current.available && (
                      <label key={current.id}>
                        <input name="correction" type="checkbox" />
                        Include this submitted class for a correction draft. Only the roster is saved.
                        Review changes online before submission.
                      </label>
                    )}
                    <label>Offline passphrase (12 or more characters)
                      <input name="passphrase" type="password" required minLength={12} autoComplete="new-password" />
                    </label>
                    <button disabled={busy || !online}>
                      {v.mode === "faculty" ? "Save offline roster" : "Save offline timetable"}
                    </button>
                  </form>
                  <p><a href="/offline-attendance/index.html">Open offline register</a></p>
                  {v.mode === "faculty" && <p>After syncing, <a href="/app/campus?area=diary">review offline diary notes</a> before signing out.</p>}
                </details>
              )}
            <Editor
              key={current.id + current.base + (editing?.op.key ?? "")}
              s={current}
              view={v}
              online={online}
              busy={busy}
              save={save}
              headers={headers}
              draft={editing?.op.session === current.id ? editing : undefined}
              blocked={queue.some(
                (q) =>
                  q.op.session === current.id && q.op.key !== editing?.op.key,
              )}
              say={say}
            />
          </>
        )}
      </div>
    </main>
  );
}
function Editor({
  s,
  view,
  online,
  busy,
  headers,
  save,
  draft,
  blocked,
  say,
}: {
  s: Sheet;
  view: View;
  online: boolean;
  busy: boolean;
  headers: Record<string, string>;
  save: (op: Operation, submit: boolean) => Promise<void>;
  draft?: Draft;
  blocked: boolean;
  say: (text: string) => void;
}) {
  const stale = draft && draft.op.base !== s.base;
  const [marks, mark] = useState<Marks>(
      !stale && draft ? draft.correction
        ? correctionPreview(s, draft.op.base, draft.op.marks) ?? latest(s)
        : draft.op.marks : latest(s),
    ),
    [reason, explain] = useState(!stale && draft ? draft.op.reason : "");
  const [adjustment, adjust] = useState(!!(!stale && draft?.op.adjustment));
  const request = adjustment || s.locked || view.mode === "student",
    faculty = view.mode === "faculty";
  const can =
    s.available &&
    view.now >= s.opens &&
    (faculty || (view.mode === "student" && s.history.length > 0));
  const baseline = adjustment ? effective(s) : latest(s);
  const changed = s.roster.some((p) => marks[p.id] !== baseline[p.id]);
  const ready =
    changed &&
    s.roster.every(
      (p) =>
        marks[p.id]?.length === s.periods.length && /^[PA]+$/.test(marks[p.id]),
    ) &&
    (!(request || s.history.length) || reason.trim().length >= 3);
  const url = api + "?session=" + encodeURIComponent(s.id);
  const op = (): Operation => ({
    action: request ? "request" : "submit",
    adjustment,
    session: s.id,
    base: s.base,
    key: crypto.randomUUID(),
    reason,
    marks,
  });
  async function upload(file: File) {
    try {
      const r = await fetch(url + "&import=1", {
        method: "POST",
        headers: { "X-CSRF-Token": headers["X-CSRF-Token"] },
        body: file,
      });
      const data = await r.json();
      if (!r.ok || data.base !== s.base) {
        say(data.error ?? "Refresh the roster.");
        return;
      }
      mark(data.marks);
      say("Excel preview loaded. Review each period before submitting.");
    } catch {
      say("Import unavailable. Retry online.");
    }
  }
  return (
    <section className="rec-card">
      <h2>{s.title}</h2>
      <p>
        {s.kind} · {s.part} {s.lab} · {s.room} · {s.teacher}
        {s.substitute ? " (substitute)" : ""} · {state(s, view.now)}
      </p>
      {s.kind !== "Cancelled" && (
        <p>
          {s.history.length ? "Corrections close" : "First submission due"}{" "}
          {stamp(s.due)} IST. {s.locked ? "HOD approval required." : ""}
        </p>
      )}
      {blocked && (
        <p>Review or sync the saved item above before making another entry.</p>
      )}
      {draft?.correction && !stale && (
        <p role="status">Check the proposed changes against the recorded attendance. Unedited periods keep their original marks.</p>
      )}
      {stale && (
        <p role="alert">
          The record changed. Review the draft column against current marks.
          Re-enter any changes explicitly.
        </p>
      )}
      <fieldset disabled={!can || busy || blocked}>
        {can &&
          faculty &&
          s.history.length > 0 &&
          s.adjustment === "Separately approved adjustment" && (
            <label>
              Entry type
              <select
                value={adjustment ? "adjust" : "actual"}
                onChange={(e) => {
                  const flag = e.target.value === "adjust";
                  adjust(flag);
                  mark(flag ? effective(s) : latest(s));
                  explain("");
                }}
              >
                <option value="actual">Correct actual marks</option>
                <option value="adjust">
                  Request a separate attendance adjustment
                </option>
              </select>
            </label>
          )}
        {adjustment && (
          <p>
            Choose credited periods and cite the authorization reference. The
            HOD must approve this adjustment. Actual marks stay unchanged.
          </p>
        )}
        {can && faculty && (
          <div className="rec-actions">
            <button
              className="secondary"
              onClick={() =>
                mark(
                  Object.fromEntries(
                    s.roster.map((p) => [p.id, "P".repeat(s.periods.length)]),
                  ),
                )
              }
            >
              Mark all present
            </button>
            {online && (
              <>
                <a href={url + "&xlsx=1"} className="secondary">
                  Excel template
                </a>
                <label>
                  Import Excel
                  <input
                    type="file"
                    accept=".xlsx"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void upload(file);
                      e.target.value = "";
                    }}
                  />
                </label>
              </>
            )}
          </div>
        )}
        <div className="rec-scroll">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                {stale && <th>Old draft</th>}
                {s.periods.map((p) => (
                  <th key={p}>{p}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.roster.map((p) => (
                <tr key={p.id}>
                  <td>
                    {p.name}
                    <br />
                    {p.usn}
                    {p.backlog ? " · Backlog" : ""}
                  </td>
                  {stale && <td>{draft.op.marks[p.id] ?? "—"}</td>}
                  {s.periods.map((period, i) => {
                    const val = marks[p.id] ?? "-".repeat(s.periods.length),
                      actual = latest(s)[p.id]?.[i];
                    return (
                      <td key={period}>
                        {s.history.at(-1)?.adjusted?.[p.id]?.[i] === "P" &&
                          actual === "A" && <div>Adjusted credit</div>}
                        {actual && (
                          <div>
                            Recorded {actual === "P" ? "present" : "absent"}
                          </div>
                        )}
                        {can ? (
                          <div className="att-pair">
                            {["P", "A"].map((m) => (
                              <button
                                key={m}
                                aria-label={
                                  p.usn +
                                  " " +
                                  period +
                                  (m === "P" ? " present" : " absent")
                                }
                                aria-pressed={val[i] === m}
                                onClick={() =>
                                  mark({
                                    ...marks,
                                    [p.id]:
                                      val.slice(0, i) + m + val.slice(i + 1),
                                  })
                                }
                              >
                                {m === "P" ? "Present" : "Absent"}
                              </button>
                            ))}
                          </div>
                        ) : !actual ? (
                          "—"
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {can && (
          <>
            {(request || s.history.length > 0) && (
              <label>
                Reason for change
                <input
                  value={reason}
                  maxLength={400}
                  onChange={(e) => explain(e.target.value)}
                />
              </label>
            )}
            <div className="rec-actions">
              <button
                className="primary"
                disabled={!ready || (request && !online)}
                onClick={() => void save(op(), true)}
              >
                {request
                  ? "Request HOD review"
                  : online
                    ? "Submit attendance"
                    : "Queue for sync"}
              </button>
              <button
                className="secondary"
                disabled={!!stale && !changed}
                onClick={() => void save(op(), false)}
              >
                Save local draft
              </button>
            </div>
          </>
        )}
      </fieldset>
      {!!s.history.length && (
        <details>
          <summary>Revision history · {s.history.length}</summary>
          {s.history.map((h, i) => (
            <p key={i}>
              {stamp(h.at)} · {h.by} {h.reason} ·{" "}
              {s.roster
                .map(
                  (p) =>
                    p.usn +
                    " " +
                    h.marks[p.id] +
                    (h.adjusted?.[p.id]
                      ? " (adjusted " + h.adjusted[p.id] + ")"
                      : ""),
                )
                .join(", ")}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
