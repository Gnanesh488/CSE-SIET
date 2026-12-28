"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, BookOpen, Plus, Users, Clock3 } from "lucide-react";
import {
  subjectFields,
  workload,
  type CourseView,
  type Subject,
  type Offering,
  type Proposal,
  type Seat,
} from "@/shared/courses";
import type { PublicSession } from "@/server/auth/domain";
import {
  Allocate,
  Enrol,
  Substitute,
  SubjectForm,
  Note,
  course,
  courseName,
  label,
  type Send,
} from "./forms";
function Details({ s }: { s: Subject }) {
  return (
    <dl className="rec-grid">
      {Object.entries(subjectFields).map(([k, title]) => (
        <div key={k}>
          <dt>{title}</dt>
          <dd>{s.data[k] || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
function roster(v: CourseView, seats: Seat[]) {
  return (
    <div className="cc-list">
      {seats.map((x) => (
        <p key={x.student}>
          {label(v.students, x.student)} {x.lab && " · Lab " + x.lab}
          {x.backlog && " · Backlog"}
        </p>
      ))}
    </div>
  );
}
function team(v: CourseView, o: Offering) {
  return (
    <div className="cc-list">
      {o.duties.map((d, i) => (
        <p key={i}>
          <strong>
            {d.part} {d.lab}
          </strong>{" "}
          · {label(v.staff, d.faculty)} · {d.hours} h/week
        </p>
      ))}
    </div>
  );
}
function describe(v: CourseView, o: Offering) {
  return (
    course(v, o.subject).data.code +
    " · " +
    o.yearLabel +
    " · " +
    o.batchLabel +
    " / " +
    o.section
  );
}
function review(v: CourseView, r: Proposal) {
  const p = r.payload;
  if (p.kind === "subjects")
    return p.items.map((s) => (
      <section key={s.id}>
        <h3>
          {courseName(s)} · {s.schemeLabel}
        </h3>
        <Details s={s} />
      </section>
    ));
  if (p.kind === "allocation")
    return p.items.map((o) => (
      <section key={o.id}>
        <h3>{describe(v, o)}</h3>
        <p>
          {o.start} – {o.end}
        </p>
        {team(v, o)}
      </section>
    ));
  if (p.kind === "archive") return <p>{courseName(course(v, p.target))}</p>;
  if (p.kind === "close")
    return (
      <p>
        {describe(
          v,
          v.offers.find((o) => o.id === p.target)!,
        )}
      </p>
    );
  if (p.kind === "enrolment")
    return (
      <>
        <h3>
          {describe(
            v,
            v.offers.find((o) => o.id === p.offer)!,
          )}
        </h3>
        {roster(v, p.seats)}
      </>
    );
  if (p.kind === "substitution") {
    const x = p.cover,
      o = v.offers.find((y) => y.id === x.offer)!,
      d = o.duties[x.index];
    return (
      <>
        <h3>{describe(v, o)}</h3>
        <p>
          {d.part} {d.lab} · {label(v.staff, d.faculty)} →{" "}
          {label(v.staff, x.faculty)} · {x.start} – {x.end}
        </p>
      </>
    );
  }
}
type Panel =
  | { kind: "subjects" }
  | { kind: "allocation" | "archive"; s: Subject }
  | { kind: "enrolment" | "substitution" | "close"; o: Offering };
export default function Courses({
  initial,
  session,
}: {
  initial: CourseView;
  session: PublicSession;
}) {
  const [v, set] = useState(initial),
    [tab, choose] = useState("Subjects"),
    [panel, show] = useState<Panel | null>(null),
    [busy, lock] = useState(false),
    [message, notify] = useState(""),
    [error, fail] = useState(""),
    [query, search] = useState(""),
    [day, selectDay] = useState(initial.today);
  const manage = v.mode === "review" || v.mode === "plan";
  const tabs = [
    "Subjects",
    ...(v.mode === "catalogue" ? [] : ["Classes"]),
    ...(manage
      ? ["Review", "Workload"]
      : v.mode === "student"
        ? ["Electives"]
        : v.mode === "faculty"
          ? ["Workload"]
          : []),
  ];
  const pending = v.requests.filter((x) => !x.decision).length;
  function open(p: Panel | null, t = tab) {
    show(p);
    choose(t);
    search("");
    notify("");
    fail("");
    window.scrollTo(0, 0);
  }
  const send: Send = async (data) => {
    lock(true);
    fail("");
    notify("");
    try {
      const res = await fetch("/api/v1/courses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": session.csrf,
        },
        body: JSON.stringify({
          action: "submit",
          ...data,
          revision: v.revision,
        }),
      });
      const next = await res.json();
      if (!res.ok) {
        fail(next.error);
        return;
      }
      set(next);
      open(null, manage ? "Review" : tab);
      notify(
        data.action === "approve"
          ? "Approved and published."
          : data.action === "reject"
            ? "Rejected and recorded."
            : "Submitted for HOD review.",
      );
    } catch {
      fail("Unable to confirm the change. Refresh before retrying.");
    } finally {
      lock(false);
      window.scrollTo(0, 0);
    }
  };
  const subjects = v.subjects.filter((s) =>
    (courseName(s) + " " + s.schemeLabel)
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const hours = workload(v, day);
  return (
    <div className="records cc">
      <header>
        <div>
          <Link href="/app" prefetch={false}>
            <ArrowLeft size={17} /> Workspace
          </Link>
          <span>SIET / Academics</span>
          <span>
            {session.active.department?.code ?? "Institution"} · {session.name}
          </span>
        </div>
      </header>
      <main className="rec-body">
        <p className="eyebrow dark">ACADEMICS / SYNTHETIC PREVIEW</p>
        <div className="rec-heading">
          <h1>Subjects and teaching</h1>
          {manage && !panel && tab === "Subjects" && (
            <button
              className="primary"
              onClick={() => open({ kind: "subjects" })}
            >
              <Plus size={16} />
              New subject
            </button>
          )}
        </div>
        {panel ? (
          <button
            className="text-action rec-back"
            disabled={busy}
            onClick={() => open(null)}
          >
            <ArrowLeft size={16} />
            Back to {tab}
          </button>
        ) : (
          <nav className="rec-tabs">
            {tabs.map((t) => (
              <button
                key={t}
                disabled={busy}
                aria-pressed={t === tab}
                onClick={() => open(null, t)}
              >
                {t}
                {t === "Review" && <span>{pending}</span>}
              </button>
            ))}
          </nav>
        )}
        {message && (
          <p className="rec-notice" role="status">
            {message}
          </p>
        )}
        {error && (
          <p className="cc-error" role="alert">
            {error}
          </p>
        )}
        <fieldset disabled={busy}>
          {panel ? (
            panel.kind === "subjects" ? (
              <SubjectForm v={v} send={send} />
            ) : panel.kind === "allocation" ? (
              <Allocate s={panel.s} v={v} send={send} />
            ) : panel.kind === "enrolment" ? (
              <Enrol o={panel.o} v={v} send={send} />
            ) : panel.kind === "substitution" ? (
              <Substitute o={panel.o} v={v} send={send} />
            ) : (
              <form
                className="rec-card"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send({
                    kind: panel.kind,
                    target: "s" in panel ? panel.s.id : panel.o.id,
                    note: new FormData(e.currentTarget).get("note"),
                  });
                }}
              >
                <h2>
                  {"s" in panel
                    ? "Archive " + courseName(panel.s)
                    : "Close " + describe(v, panel.o)}
                </h2>
                <p>
                  Approval ends active access and keeps the historical record.
                </p>
                <Note />
                <button className="primary">Submit for review</button>
              </form>
            )
          ) : (
            <>
              {tab === "Subjects" && (
                <>
                  <div className="cc-search">
                    <input
                      type="search"
                      aria-label="Find subjects"
                      placeholder="Search by name, code or scheme"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                    <strong>{subjects.length} subjects</strong>
                  </div>
                  {!subjects.length && (
                    <div className="rec-card rec-empty">
                      <BookOpen />
                      No published subjects match this view.
                    </div>
                  )}
                  {subjects.map((s) => (
                    <article key={s.id} className="rec-card">
                      <div className="rec-heading">
                        <div>
                          <small>
                            {s.schemeLabel} · Semester {s.data.semester} ·{" "}
                            {s.data.department}
                          </small>
                          <h2>{courseName(s)}</h2>
                        </div>
                        <span className="rec-status active">
                          {s.archived ? "Archived" : s.data.classification}
                        </span>
                      </div>
                      <p>
                        {s.data.category} · {s.data.credits} credits · L-T-P{" "}
                        {s.data.L}–{s.data.T}–{s.data.P} · IA {s.data.ia} / SEE{" "}
                        {s.data.see}
                      </p>
                      {manage && !s.archived && (
                        <div className="rec-actions">
                          <button
                            className="secondary"
                            onClick={() => open({ kind: "allocation", s })}
                          >
                            Allocate faculty
                          </button>
                          <button
                            className="text-action"
                            onClick={() => open({ kind: "archive", s })}
                          >
                            Archive
                          </button>
                        </div>
                      )}
                      <details>
                        <summary>Subject details and outcomes</summary>
                        <Details s={s} />
                      </details>
                    </article>
                  ))}
                </>
              )}
              {tab === "Classes" && (
                <>
                  {!v.offers.length && (
                    <div className="rec-card rec-empty">
                      <Users />
                      No classes are assigned to this role.
                    </div>
                  )}
                  {v.offers.map((o) => (
                    <article className="rec-card" key={o.id}>
                      <small>{describe(v, o)}</small>
                      <h2>
                        {course(v, o.subject).data.name}{" "}
                        {o.closed
                          ? "· Closed"
                          : o.end < v.today
                            ? "· Ended"
                            : ""}
                      </h2>
                      <p>
                        {o.start} – {o.end}
                      </p>
                      {team(v, o)}
                      {v.covers
                        .filter((c) => c.offer === o.id)
                        .map((x) => (
                          <p key={x.index + x.start}>
                            Cover · {label(v.staff, x.faculty)} for{" "}
                            {label(v.staff, o.duties[x.index].faculty)} ·{" "}
                            {o.duties[x.index].part} {o.duties[x.index].lab} ·{" "}
                            {x.start} – {x.end}
                          </p>
                        ))}
                      {manage && !o.closed && (
                        <div className="rec-actions">
                          {o.end >= v.today && (
                            <>
                              <button
                                className="secondary"
                                onClick={() => open({ kind: "enrolment", o })}
                              >
                                Enrol students
                              </button>
                              <button
                                className="secondary"
                                onClick={() =>
                                  open({ kind: "substitution", o })
                                }
                              >
                                Substitute
                              </button>
                            </>
                          )}
                          <button
                            className="text-action"
                            onClick={() => open({ kind: "close", o })}
                          >
                            Close class
                          </button>
                        </div>
                      )}
                      {v.mode === "student" ? (
                        roster(v, o.seats)
                      ) : (
                        <details>
                          <summary>Visible roster · {o.seats.length}</summary>
                          {roster(v, o.seats)}
                        </details>
                      )}
                    </article>
                  ))}
                </>
              )}
              {tab === "Electives" && (
                <>
                  {!v.choices.length && (
                    <div className="rec-card rec-empty">
                      No matching elective options.
                    </div>
                  )}
                  {v.choices.map((x) => (
                    <form
                      className="rec-card"
                      key={x.offer}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void send({
                          kind: "elective",
                          offer: x.offer,
                          lab: new FormData(e.currentTarget).get("lab") ?? "",
                        });
                      }}
                    >
                      <h2>{courseName(course(v, x.subject))}</h2>
                      <p>
                        {x.label} · Group {course(v, x.subject).data.group}
                      </p>
                      {x.pending ? (
                        <p>Awaiting review</p>
                      ) : (
                        <>
                          {x.labs.length > 0 && (
                            <label>
                              Lab batch
                              <select name="lab">
                                {x.labs.map((l) => (
                                  <option key={l}>{l}</option>
                                ))}
                              </select>
                            </label>
                          )}
                          <button className="primary">Request elective</button>
                        </>
                      )}
                    </form>
                  ))}
                </>
              )}
              {tab === "Review" && (
                <>
                  {!v.requests.length && <p>No proposals yet.</p>}
                  {[...v.requests]
                    .reverse()
                    .sort((a, b) => Number(!!a.decision) - Number(!!b.decision))
                    .map((r) => (
                      <article className="rec-card" key={r.id}>
                        <div className="rec-heading">
                          <h2 className="cc-title">{r.payload.kind}</h2>
                          <span className="rec-status">
                            {!r.decision
                              ? "Pending"
                              : r.decision.approved
                                ? "Approved"
                                : "Rejected"}
                          </span>
                        </div>
                        <p>
                          {r.by} · {new Date(r.at).toISOString().slice(0, 10)} ·{" "}
                          {r.note}
                        </p>
                        <details>
                          <summary>Review proposal</summary>
                          {review(v, r)}
                          {r.decision ? (
                            <p>
                              {r.decision.by} · {r.decision.reason}
                            </p>
                          ) : v.mode === "review" &&
                            r.by !== session.identifier ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                void send({
                                  id: r.id,
                                  action: (
                                    e.nativeEvent as SubmitEvent
                                  ).submitter?.getAttribute("value"),
                                  reason: new FormData(e.currentTarget).get(
                                    "reason",
                                  ),
                                });
                              }}
                            >
                              <label className="cc-note">
                                Decision reason
                                <input
                                  name="reason"
                                  required
                                  minLength={3}
                                  maxLength={240}
                                />
                              </label>
                              <div className="rec-actions">
                                <button className="primary" value="approve">
                                  Approve
                                </button>
                                <button className="secondary" value="reject">
                                  Reject
                                </button>
                              </div>
                            </form>
                          ) : (
                            <p>Waiting for an independent HOD decision.</p>
                          )}
                        </details>
                      </article>
                    ))}
                </>
              )}
              {tab === "Workload" && (
                <section className="rec-card">
                  <h2>
                    <Clock3 size={18} /> Weekly teaching hours
                  </h2>
                  {manage ? (
                    <label>
                      As of
                      <input
                        type="date"
                        value={day}
                        onChange={(e) => selectDay(e.target.value)}
                      />
                    </label>
                  ) : (
                    <p>My current assignments · {v.today}</p>
                  )}
                  <p className="muted">
                    Weekly hours for active classes on this date. Temporary
                    cover transfers the duty for its approved dates.
                  </p>
                  {!hours.length ? (
                    <p>No active teaching duties.</p>
                  ) : (
                    <div className="rec-scroll">
                      <table>
                        <thead>
                          <tr>
                            {[
                              "Faculty",
                              "Lecture",
                              "Tutorial",
                              "Practical",
                              "Total",
                            ].map((x) => (
                              <th key={x}>{x}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {hours.map((x) => (
                            <tr key={x.id}>
                              <td>{label(v.staff, x.id)}</td>
                              <td>{x.L}</td>
                              <td>{x.T}</td>
                              <td>{x.P}</td>
                              <td>{x.total}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </fieldset>
      </main>
    </div>
  );
}
