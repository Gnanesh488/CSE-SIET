"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Overview } from "@/server/integration/overview";
import { ArrowUpRight, Clock3, RefreshCw, Printer } from "lucide-react";

type Update = (body: Record<string, unknown>) => Promise<boolean>;
function Selection({
  mode,
  data,
  update,
}: {
  mode: "provision" | "mentor";
  data: Overview;
  update: Update;
}) {
  const [query, search] = useState(""),
    [selected, select] = useState<string[]>([]),
    [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(50);
  const create = mode === "provision",
    limit = create ? 25 : 250;
  const rows = create ? data.unlinked : data.students;
  const visible = rows.filter((r) =>
    r.label.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <details className="hub-select">
      <summary>
        {create ? "Create accounts from records" : "Assign or remove mentors"} ·{" "}
        {rows.length}
      </summary>
      <p>
        {create
          ? "Only active, unlinked records without existing accounts appear here. New users must replace their temporary password at first login."
          : "Only confirmed assignments grant access. Removing a mentor ends access to these academic summaries."}
      </p>
      {!rows.length ? (
        <p>No eligible records.</p>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form);
            if (
              !confirm(
                (create
                  ? "Create and link accounts for "
                  : "Update the mentor for ") +
                  selected.length +
                  " records?",
              )
            )
              return;
            setBusy(true);
            const ok = await update({
              action: mode,
              [create ? "records" : "students"]: rows
                .filter((r) => selected.includes(r.id))
                .map(({ id, revision }) => ({ id, revision })),
              grant:
                f.get("grant") === "remove" ? null : (f.get("grant") ?? ""),
              reason: f.get("reason"),
            });
            if (ok) {
              select([]);
              search("");
              form.reset();
            }
            setBusy(false);
          }}
        >
          <fieldset disabled={busy}>
            <label>
              Filter records
              <input
                type="search"
                value={query}
                placeholder="Name, identifier or class"
                onChange={(e) => { search(e.target.value); setShown(50); }}
              />
            </label>
            <div className="hub-tools">
              <button
                type="button"
                className="text-action"
                onClick={() => { setShown(Math.max(limit, shown)); select(visible.slice(0, limit).map((x) => x.id)); }}
              >
                Select first {Math.min(visible.length, limit)}
              </button>
              <button
                type="button"
                className="text-action"
                onClick={() => select([])}
              >
                Clear
              </button>
              <span>{selected.length} selected</span>
            </div>
            <div className="hub-pick">
              {visible.slice(0, shown).map((r) => (
                <label key={r.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(r.id)}
                    disabled={
                      !selected.includes(r.id) && selected.length >= limit
                    }
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...selected, r.id]
                          : selected.filter((x) => x !== r.id),
                      )
                    }
                  />
                  {r.label}
                  {"mentor" in r ? " · " + r.mentor : ""}
                </label>
              ))}
            </div>
            {visible.length > shown && (
              <button type="button" className="text-action" onClick={() => setShown(shown + 50)}>
                Show more · {shown} of {visible.length}
              </button>
            )}
            {!create && (
              <label>
                Assigned mentor
                <select name="grant" required defaultValue="">
                  <option disabled value="">
                    Select a mentor
                  </option>
                  {data.mentors.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                  <option value="remove">Remove assignment</option>
                </select>
              </label>
            )}
            <label>
              Verification reason
              <input name="reason" required minLength={3} maxLength={200} />
            </label>
            <button className="primary" disabled={!selected.length}>
              {create ? "Create and link accounts" : "Confirm assignment"}
            </button>
          </fieldset>
        </form>
      )}
    </details>
  );
}
export default function OverviewPanel({
  csrf,
  initial,
  readOnly,
  role,
}: {
  csrf: string;
  initial: Overview;
  readOnly: boolean;
  role: string;
}) {
  const [data, set] = useState<Overview | undefined>(initial),
    [notice, say] = useState(""),
    [filter, search] = useState("");
  const serial = useRef(0);
  const inFlight = useRef<"read" | "write" | null>(null);
  const load = useCallback(
    async (body?: Record<string, unknown>) => {
      // A user action supersedes a refresh. Automatic reads never supersede
      // a pending assignment or provisioning confirmation.
      if (inFlight.current === "write" || (!body && inFlight.current)) return false;
      inFlight.current = body ? "write" : "read";
      const id = ++serial.current;
      try {
        const r = await fetch("/api/v1/overview", {
          method: body ? "POST" : "GET",
          cache: "no-store",
          signal: AbortSignal.timeout(body ? 60000 : 20000),
          headers: { "x-csrf-token": csrf, "content-type": "application/json" },
          body: body ? JSON.stringify(body) : undefined,
        });
        if ((r.status === 401 || r.status === 403) && id === serial.current) set(undefined);
        const v = await r.json();
        if (id !== serial.current) return false;
        if (!r.ok) {
          say(v.error ?? "Unable to refresh.");
          return false;
        }
        set(v);
        say(
          body
            ? body.action === "mentor"
              ? "Assignment updated."
              : "Accounts linked. Temporary credentials are in the private local outbox."
            : "",
        );
        return true;
      } catch {
        if (id === serial.current) {
          say(body ? "Update unconfirmed. Refresh to check before retrying." :
            "Refresh failed. Previously loaded records may be out of date.");
        }
        return false;
      } finally {
        if (id === serial.current) inFlight.current = null;
      }
    },
    [csrf],
  );
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden && navigator.onLine) void load();
    };
    // Stagger refreshes while keeping the maximum interval at one minute.
    const timer = setInterval(refresh, 55000 + Math.floor(Math.random()*5000));
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);
  const progress =
    data?.progress.filter((r) =>
      (r.student + " " + r.subject + " " + r.alert)
        .toLowerCase()
        .includes(filter.toLowerCase()),
    ) ?? [];
  return (
    <section className="hub" aria-label="Live overview">
      <div className="hub-tools">
        <h2>{role === "admin" ? "Account overview" : "Academic overview"}</h2>
        <span>{data?.today} · IST</span>
        <button className="text-action" onClick={() => load()}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>
      <p role="status">{notice || (!data ? "Loading records…" : "")}</p>
      {data && (
        <>
          <div className="hub-grid">
            {data.metrics.map((m) => (
              <article key={m.label}>
                <span>{m.label}</span>
                <strong>{m.value}</strong>
              </article>
            ))}
          </div>
          {data.tasks.length > 0 && (
            <div className="hub-tasks">
              {data.tasks.map((t) => (
                <a key={t.label} href={t.path}>
                  {t.label} · {t.count}
                  <ArrowUpRight size={15} />
                </a>
              ))}
            </div>
          )}
          {data.mentor && <p>Mentor · {data.mentor}</p>}
          {!!data.mentees.length && (
            <details>
              <summary>Assigned students</summary>
              {data.mentees.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </details>
          )}
          {!!data.schedule.length && (
            <div className="hub-list">
              <h3>Today’s timetable</h3>
              {data.schedule.map((x, i) => (
                <div key={i}>
                  <Clock3 size={16} />
                  <strong>{x.time}</strong>
                  <span>{x.title}</span>
                  <b>{x.room}</b>
                </div>
              ))}
            </div>
          )}
          {!!data.progress.length && (
            <section className="hub-progress">
              <div className="hub-tools">
                <h3>Academic progress</h3>
                <button className="text-action" onClick={() => window.print()}>
                  <Printer size={15} /> Print / Save PDF
                </button>
              </div>
              <input
                type="search"
                aria-label="Filter progress"
                placeholder="Search course, student or status"
                value={filter}
                onChange={(e) => search(e.target.value)}
              />
              <div className="hub-scroll">
                <table>
                  <thead>
                    <tr>
                      {role === "mentor" && <th>Student</th>}
                      <th>Subject</th>
                      <th>Attendance</th>
                      <th>IA</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {progress.map((r, i) => (
                      <tr key={i}>
                        {role === "mentor" && <td>{r.student}</td>}
                        <td>{r.subject}</td>
                        <td>{r.attendance || "—"}</td>
                        <td>{r.marks || "—"}</td>
                        <td>{r.alert || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {!readOnly && role === "hod" && (
            <div className="hub-controls">
              <Selection mode="provision" data={data} update={load} />
              <Selection mode="mentor" data={data} update={load} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
