"use client";
import { useState, useSyncExternalStore } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";
import {
  current,
  statistics,
  attempts,
  statuses,
  kinds,
  blank,
  isScore,
  type Course,
  type Component,
  type Definition,
  type Entry,
  type View,
} from "@/shared/assessments";
const api = "/api/v1/assessments";
const date = (time: number) =>
  new Date(time).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
const choice = (values: string[]) =>
  values.map((x) => (
    <option key={x} value={x}>
      {x}
    </option>
  ));
type Send = (action: string, body: Record<string, unknown>) => Promise<void>;
function Setup({ course, send }: { course: Course; send: Send }) {
  const [defs, set] = useState<Definition[]>(() =>
    Array.from({ length: course.rules.count }, (_, i) => ({
      name: "IA " + (i + 1),
      kind: kinds[0],
      part: course.parts[0],
      max: course.rules.maximum,
      due: course.end,
    })),
  );
  function update(i: number, patch: Partial<Definition>) {
    set((ds) => ds.map((d, j) => (i === j ? { ...d, ...patch } : d)));
  }
  return (
    <form
      className="rec-card"
      onSubmit={(e) => {
        e.preventDefault();
        void send("configure", { components: defs });
      }}
    >
      <h2>Configure assessments</h2>
      <p>
        Choose the teaching duty responsible for each component. P uses the
        assigned lab groups. Check the definitions carefully before saving. They
        will be fixed for this class.
      </p>
      {defs.map((d, i) => (
        <fieldset className="ia-fields" key={i}>
          <legend>
            Component {i + 1}{" "}
            {course.rules.method === "Weighted" &&
              " · " + course.rules.pattern.split(",")[i] + "%"}
          </legend>
          <label>
            Name
            <input
              required
              minLength={3}
              maxLength={80}
              value={d.name}
              onChange={(e) => update(i, { name: e.target.value })}
            />
          </label>
          <label>
            Type
            <select
              value={d.kind}
              onChange={(e) => update(i, { kind: e.target.value })}
            >
              {choice(kinds)}
            </select>
          </label>
          <label>
            Teaching duty
            <select
              value={d.part}
              onChange={(e) => update(i, { part: e.target.value })}
            >
              {choice(course.parts)}
            </select>
          </label>
          <label>
            Maximum
            <input
              required
              inputMode="decimal"
              value={d.max}
              onChange={(e) => update(i, { max: e.target.value })}
            />
          </label>
          <label>
            Deadline (IST)
            <input
              type="date"
              min={course.start}
              max={course.end}
              required
              value={d.due}
              onChange={(e) => update(i, { due: e.target.value })}
            />
          </label>
        </fieldset>
      ))}
      <button className="primary">Save assessment plan</button>
    </form>
  );
}
function trend(entries: { value: string; max: string }[], i: number) {
  const prev = entries[i - 1],
    next = entries[i];
  if (!prev || !isScore(prev.value) || !isScore(next.value)) return null;
  const delta = 100 * (+next.value / +next.max - +prev.value / +prev.max);
  return (
    <small>
      {delta > 0 ? "+" : ""}
      {delta.toFixed(1)} pp
    </small>
  );
}
function Report({ course, mode }: { course: Course; mode: View["mode"] }) {
  const s = statistics(course),
    [filter, set] = useState("All");
  const visible = s.rows.filter(
    (r) =>
      filter === "All" ||
      (filter === "Incomplete" && !r.result) ||
      (filter === "Below minimum" && r.result && !r.result.eligible) ||
      (filter === "Absent" && r.entries.some((x) => x.value === "Absent")),
  );
  return (
    <section className="rec-card">
      <h2>{mode === "student" ? "My internal marks" : "Class performance"}</h2>
      {mode !== "student" && (
        <>
          <div className="ia-summary">
            {[
              ["Complete", s.count + " / " + s.rows.length],
              ["Average", s.average],
              ["Highest", s.highest],
              ["Meets minimum", s.pass],
              ["Below minimum", s.fail],
            ].map(([label, value]) => (
              <div key={label}>
                {label}
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <p>
            Statistics use complete rows in your teaching scope. A partial
            teaching assignment may leave the final total unavailable.
          </p>
          <label className="ia-controls">
            Show students
            <select value={filter} onChange={(e) => set(e.target.value)}>
              {choice(["All", "Incomplete", "Absent", "Below minimum"])}
            </select>
          </label>
        </>
      )}
      <div className="rec-scroll">
        <table>
          <thead>
            <tr>
              <th>Student</th>
              {course.components.map((c) => (
                <th key={c.index}>
                  {c.name} / {c.max}
                  <br />
                  {c.stage}
                </th>
              ))}
              <th>IA / {course.rules.maximum}</th>
              <th>Minimum {course.rules.minimum}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.usn}
                  <br />
                  {r.name}
                </td>
                {r.entries.map((e, i) => (
                  <td key={i}>
                    {e.value || "—"}
                    <br />
                    {trend(r.entries, i)}
                  </td>
                ))}
                <td>
                  <strong>{r.result?.score ?? "—"}</strong>
                  <br />
                  {r.stage}
                </td>
                <td>
                  {!r.result
                    ? "Awaiting marks"
                    : r.result.eligible
                      ? "Meets IA minimum"
                      : "Below minimum · Remedial review suggested"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Absent counts as zero. Pending or missing marks keep the total
        incomplete. Exemptions are excluded and remaining weights are rescaled.
        Best-of-N still needs the required number of attempts. Eligibility here
        covers IA only. Changes between adjacent numeric scores are shown in
        percentage points (pp).
      </p>
      <div className="rec-actions ia-controls">
        <a className="secondary" href={api + "?xlsx=1&course=" + course.id}>
          Class Excel
        </a>
        <a className="secondary" href={api + "?xlsx=1"}>
          All subjects Excel
        </a>
        <button className="secondary" onClick={() => window.print()}>
          Print / Save PDF
        </button>
      </div>
    </section>
  );
}
function Grade({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Entry;
  onChange: (e: Entry) => void;
}) {
  const numeric = !statuses.includes(value.value);
  return (
    <div className="ia-entry">
      <select
        aria-label={label + " status"}
        value={numeric ? "Score" : value.value}
        onChange={(e) =>
          onChange({
            attempt: "Regular",
            value: e.target.value === "Score" ? "" : e.target.value,
          })
        }
      >
        {choice(["Score", ...statuses])}
      </select>
      {numeric && (
        <>
          <input
            aria-label={label + " mark"}
            placeholder="Unmarked"
            autoComplete="off"
            inputMode="decimal"
            maxLength={9}
            value={value.value}
            onChange={(e) => onChange({ ...value, value: e.target.value })}
          />
          <select
            aria-label={label + " attempt"}
            value={value.attempt}
            onChange={(e) => onChange({ ...value, attempt: e.target.value })}
          >
            {choice(attempts)}
          </select>
        </>
      )}
    </div>
  );
}
function Register({
  course,
  c,
  mode,
  today,
  csrf,
  send,
  say,
}: {
  course: Course;
  c: Component;
  mode: View["mode"];
  today: string;
  csrf: string;
  send: Send;
  say: (s: string) => void;
}) {
  const [values, set] = useState<Record<string, Entry>>({}),
    [reason, note] = useState(""),
    [verified, verify] = useState(false),
    [target, select] = useState(""),
    [proposed, propose] = useState(blank);
  const staff = mode === "faculty",
    review = mode === "review",
    students = course.students.filter((p) => c.rows[p.id]),
    editable = students.filter((p) => c.rows[p.id].editable);
  const url = api + "?course=" + course.id + "&component=" + c.index;
  const rows = Object.fromEntries(
    editable.flatMap((p) => {
      const row = c.rows[p.id],
        e = values[p.id] ?? row.draft,
        old = current(c, p.id);
      if (
        !e ||
        (!row.draft &&
          e.value === (old?.value ?? "") &&
          e.attempt === (old?.attempt ?? "Regular"))
      )
        return [];
      return [[p.id, { value: e.value, attempt: e.attempt }]];
    }),
  );
  const changed = Object.fromEntries(
    Object.entries(rows).filter(
      ([id, e]) =>
        e.value &&
        (e.value !== current(c, id)?.value ||
          e.attempt !== current(c, id)?.attempt),
    ),
  );
  const post = (action: string, data: Record<string, unknown> = {}) =>
    send(action, { index: c.index, reason, ...data });
  async function upload(file: File) {
    try {
      const r = await fetch(url + "&import=1", {
        method: "POST",
        headers: { "X-CSRF-Token": csrf },
        body: file,
      });
      const data = await r.json();
      if (!r.ok || data.base !== course.base) {
        say(data.error ?? "Reload the register.");
        return;
      }
      set((old) => ({ ...old, ...data.marks }));
      verify(false);
      say("Excel preview loaded. Check the marks before saving.");
    } catch {
      say("Excel import failed. Check your connection.");
    }
  }
  const missing = students.filter(
    (p) => !current(c, p.id) || current(c, p.id)?.value === "Pending",
  ).length;
  return (
    <>
      <section className="rec-card">
        <div className="rec-heading">
          <h2>
            {c.name} · {c.kind}
          </h2>
          <span className="rec-status">{c.stage}</span>
        </div>
        <p>
          {c.part} · Maximum {c.max} · Due {c.due} IST · {missing}{" "}
          {today > c.due ? "overdue" : "missing or pending"}{" "}
          {course.rules.method === "Weighted" &&
            " · Weight " + course.rules.pattern.split(",")[c.index] + "%"}
        </p>
        {staff && !!editable.length && (
          <>
            <p>
              Submitted marks appear immediately. Faculty have 48 hours from
              each first submission for direct edits, unless locked earlier. Use
              a request for late entries.
            </p>
            <div className="rec-actions">
              <a className="secondary" href={url + "&xlsx=1"}>
                Excel template
              </a>
              <label>
                Preview Excel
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
            </div>
          </>
        )}
        <div className="rec-scroll">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Submitted</th>
                {staff && <th>Mark or status</th>}
                <th>History</th>
              </tr>
            </thead>
            <tbody>
              {students.map((p) => {
                const row = c.rows[p.id],
                  old = current(c, p.id);
                return (
                  <tr key={p.id}>
                    <td>
                      {p.name}
                      <br />
                      {p.usn} {p.lab}
                    </td>
                    <td>
                      {old?.value ?? "—"}
                      <br />
                      {old?.attempt}
                    </td>
                    {staff && (
                      <td>
                        {row.editable ? (
                          <>
                            <Grade
                              label={p.usn}
                              value={
                                values[p.id] ?? row.draft ?? old ?? blank()
                              }
                              onChange={(e) => {
                                set({ ...values, [p.id]: e });
                                verify(false);
                              }}
                            />

                            {old && (
                              <small>
                                {" "}
                                · Edits until{" "}
                                {date(row.history[0].at + 48 * 3600000)} IST
                              </small>
                            )}
                          </>
                        ) : (
                          "Review required"
                        )}
                        {row.draft && (
                          <div>
                            Saved draft · {row.draft.value}{" "}
                            <button
                              className="rec-link"
                              onClick={() => {
                                if (
                                  confirm(
                                    "Discard the saved draft and return to the submitted mark?",
                                  )
                                )
                                  void post("discard", { student: p.id });
                              }}
                            >
                              Discard draft
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                    <td>
                      {row.history.length > 0 && (
                        <details>
                          <summary>{row.history.length} revisions</summary>
                          {row.history.map((h, i) => (
                            <p key={i}>
                              {date(h.at)} · {h.value} · {h.attempt} {h.reason}
                            </p>
                          ))}
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {staff && !!editable.length && (
          <div className="ia-controls">
            <label>
              Submission or correction reason
              <input
                value={reason}
                maxLength={300}
                onChange={(e) => note(e.target.value)}
              />
            </label>
            <label className="ia-check">
              <input
                type="checkbox"
                checked={verified}
                onChange={(e) => verify(e.target.checked)}
              />
              I verified the changed marks
            </label>
            <div className="rec-actions">
              <button
                className="secondary"
                disabled={!Object.keys(rows).length}
                onClick={() => post("draft", { entries: rows })}
              >
                Save draft
              </button>
              <button
                className="primary"
                disabled={
                  !verified ||
                  reason.trim().length < 3 ||
                  !Object.keys(changed).length
                }
                onClick={() => post("submit", { entries: changed, verified })}
              >
                Submit marks
              </button>
            </div>
          </div>
        )}
        {review && !course.closed && c.stage !== "Published" && (
          <div className="ia-controls">
            <label>
              Review reason
              <input
                maxLength={300}
                value={reason}
                onChange={(e) => note(e.target.value)}
              />
            </label>
            <button
              className="primary"
              disabled={reason.trim().length < 3}
              onClick={() => post(c.stage === "Open" ? "lock" : "publish")}
            >
              {c.stage === "Open" ? "Approve and lock" : "Publish marks"}
            </button>
          </div>
        )}
        {review && !!c.events.length && (
          <details>
            <summary>Decisions</summary>
            {c.events.map((e, i) => (
              <p key={i}>
                {date(e.at)} · {e.action} · {e.reason}
              </p>
            ))}
          </details>
        )}
      </section>
      {!review && !course.closed && (
        <section className="rec-card ia-controls">
          <h2>Request a correction</h2>
          <label>
            Student record
            <select
              aria-label="Student record"
              value={target}
              onChange={(e) => {
                select(e.target.value);
                propose(blank());
              }}
            >
              <option value="">Choose an entry</option>
              {students
                .filter((p) => staff || current(c, p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.usn} · {p.name}
                  </option>
                ))}
            </select>
          </label>
          {target && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void post("request", {
                  student: target,
                  proposed,
                  reason: new FormData(e.currentTarget).get("reason"),
                });
              }}
            >
              <Grade label="Requested" value={proposed} onChange={propose} />
              <label>
                Discrepancy reason
                <input name="reason" required minLength={3} maxLength={300} />
              </label>
              <button
                className="primary"
                disabled={
                  !isScore(proposed.value) &&
                  proposed.value !== "Absent" &&
                  !(staff && proposed.value === "Exempted")
                }
              >
                Send for review
              </button>
            </form>
          )}
        </section>
      )}
      {c.requests
        .slice()
        .reverse()
        .map((t) => (
          <article key={t.id} className="rec-card">
            <h2>
              {t.status} · {students.find((p) => p.id === t.student)?.usn}
            </h2>
            <p>
              Requested {t.proposed.value} · {t.proposed.attempt} · {date(t.at)}
            </p>
            <p>{t.reason}</p>
            {t.decision && <p>Decision · {t.decision}</p>}
            {review && !course.closed && t.status === "Pending" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(
                    e.currentTarget,
                    (e.nativeEvent as SubmitEvent).submitter,
                  );
                  void post(
                    f.get("action") === "approve" ? "approve" : "reject",
                    { request: t.id, reason: f.get("reason") },
                  );
                }}
              >
                <label>
                  Decision reason
                  <input name="reason" required minLength={3} maxLength={300} />
                </label>
                <div className="rec-actions">
                  <button className="primary" name="action" value="approve">
                    Approve change
                  </button>
                  <button name="action" value="reject" className="secondary">
                    Reject change
                  </button>
                </div>
              </form>
            )}
          </article>
        ))}
    </>
  );
}
const subscribe = () => () => {};
export default function Assessments({
  initial,
  csrf,
}: {
  initial: View;
  csrf: string;
}) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [view, set] = useState(initial),
    [id, choose] = useState(""),
    [index, pick] = useState(0),
    [report, show] = useState(initial.mode === "student"),
    [busy, working] = useState(false),
    [message, say] = useState("");
  const course = view.courses.find((x) => x.id === id) ?? view.courses[0],
    c =
      course?.components.find((x) => x.index === index) ??
      course?.components[0];
  async function send(action: string, body: Record<string, unknown>) {
    working(true);
    say("");
    try {
      const r = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          course: course.id,
          base: course.base,
          action,
          ...body,
        }),
      });
      const data = await r.json();
      if (!r.ok) {
        say(data.error ?? "Unable to save.");
        return;
      }
      set(data);
      say(
        (
          {
            configure: "Assessment plan saved.",
            draft: "Draft saved.",
            discard: "Draft discarded.",
            submit: "Provisional marks submitted.",
            lock: "Marks locked.",
            publish: "Marks published.",
            request: "Correction requested.",
            approve: "Correction approved.",
            reject: "Correction rejected.",
          } as Record<string, string>
        )[action],
      );
    } catch {
      say("Unable to confirm. Reload before retrying.");
    } finally {
      working(false);
    }
  }
  return (
    <main className="records ia">
      <header>
        <div>
          <a href="/app">
            <ArrowLeft size={17} />
            Workspace
          </a>
          <span>SIET · CSE</span>
        </div>
      </header>
      <div className="rec-body">
        <div className="rec-heading">
          <h1>Internal assessments</h1>
          <button
            className="secondary ia-controls"
            onClick={() => window.location.reload()}
          >
            <RefreshCw size={15} />
            Reload
          </button>
        </div>
        <p>Scheme-based marks · Synthetic preview</p>
        <div aria-live="polite" role="status">
          {message && <p className="rec-notice">{message}</p>}
        </div>
        {!course ? (
          <p>
            No assigned or enrolled courses. Check your active role and teaching
            term.
          </p>
        ) : (
          <fieldset disabled={!ready || busy}>
            <label>
              Subject and class
              <select
                value={course.id}
                onChange={(e) => {
                  choose(e.target.value);
                  pick(0);
                  say("");
                }}
              >
                {view.courses.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {course.rules.scheme} · {course.rules.method}{" "}
              {course.rules.pattern} · {course.rules.count} components ·{" "}
              {course.rules.round} to {course.rules.scale} decimals ·{" "}
              {course.closed ? "Archived" : "Active"}
            </p>
            {!course.configured ? (
              view.mode === "review" && !course.closed ? (
                <Setup key={course.id} course={course} send={send} />
              ) : (
                <p>Waiting for the assessment plan.</p>
              )
            ) : (
              <>
                <div className="rec-tabs ia-controls">
                  <button aria-pressed={!report} onClick={() => show(false)}>
                    Marks register
                  </button>
                  <button aria-pressed={report} onClick={() => show(true)}>
                    Results and reports
                  </button>
                </div>
                {view.mode !== "student" && (
                  <details className="ia-controls">
                    <summary>Deadlines and pending entries</summary>
                    {course.components.map((x) => {
                      const count = Object.values(x.rows).filter(
                        (row) =>
                          !row.history.length ||
                          row.history.at(-1)?.value === "Pending",
                      ).length;
                      return (
                        <p key={x.index}>
                          {x.name} · {x.due} · {count}{" "}
                          {view.today > x.due
                            ? "overdue"
                            : "missing or pending"}{" "}
                          ·{" "}
                          {
                            x.requests.filter((r) => r.status === "Pending")
                              .length
                          }{" "}
                          open requests
                        </p>
                      );
                    })}
                  </details>
                )}
                {report ? (
                  <Report key={course.id} course={course} mode={view.mode} />
                ) : !c ? (
                  <p>No components assigned to this teaching duty.</p>
                ) : (
                  <>
                    <label>
                      Assessment
                      <select
                        aria-label="Assessment"
                        value={c.index}
                        onChange={(e) => {
                          pick(Number(e.target.value));
                          say("");
                        }}
                      >
                        {course.components.map((x) => (
                          <option key={x.index} value={x.index}>
                            {x.name} · {x.stage}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Register
                      key={course.base + c.index}
                      course={course}
                      c={c}
                      mode={view.mode}
                      today={view.today}
                      send={send}
                      csrf={csrf}
                      say={say}
                    />
                  </>
                )}
              </>
            )}
          </fieldset>
        )}
      </div>
    </main>
  );
}
