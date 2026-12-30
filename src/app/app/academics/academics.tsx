"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Users,
  ArrowRightLeft,
  Plus,
  ChevronRight,
} from "lucide-react";
import {
  labels,
  groups, standardGpa,
  approved,
  weekdays,
  teachingDays,
  dayType,
  example,
  type AcademicView,
  type Kind,
  type Edition,
} from "@/shared/academics";
import type { PublicSession } from "@/server/auth/domain";
import type { Fields } from "@/shared/records";

const icons = {
  year: CalendarDays,
  scheme: BookOpen,
  batch: Users,
  handover: ArrowRightLeft,
};
const descriptions = {
  year: "Set dates for both teaching terms and identify non-working days.",
  scheme: "Define attendance, assessment, grading and progression rules.",
  batch: "Assign an approved scheme version to a batch and its sections.",
  handover: "Transfer a verified first-year record to semester 3.",
};
const timestamp = (t: number) =>
  new Date(t).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
const title = (e: Edition) => e.code + " · v" + e.version;
function value(kind: Kind, key: string, v: string, entries: Edition[]) {
  if (kind === "batch" && key === "scheme") {
    const e = entries.find((x) => x.id === v);
    return e ? title(e) : "Unavailable";
  }
  return v || (key === "gpaPolicy" ? standardGpa : "—");
}

function Editor({
  kind,
  entries,
  seed,
}: {
  kind: Kind;
  entries: Edition[];
  seed: Fields;
}) {
  return groups[kind].map((g) => (
    <fieldset className="rec-card" key={g.title}>
      <legend>{g.title}</legend>
      <div className="rec-grid">
        {g.fields.map((f) => {
          const v = seed[f.key] ?? (f.key === "gpaPolicy" ? standardGpa : "");
          if (f.type === "week")
            return (
              <fieldset key={f.key} className="ac-wide">
                <legend>Working days</legend>
                <div className="rec-actions">
                  {weekdays.map((w) => (
                    <label className="ac-week" key={w}>
                      <input
                        name="week"
                        type="checkbox"
                        value={w}
                        defaultChecked={v.split(",").includes(w)}
                      />
                      {w}
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          return (
            <label
              key={f.key}
              className={f.type === "textarea" ? "ac-wide" : ""}
            >
              {f.label}
              {f.optional ? " (optional)" : ""}
              {f.type === "scheme" ? (
                <select name={f.key} defaultValue={v} required>
                  <option value="">Select an approved version</option>
                  {entries
                    .filter(
                      (e) => e.status === "approved" && e.kind === "scheme",
                    )
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {title(e)} · {e.data.effective}
                      </option>
                    ))}
                </select>
              ) : f.options ? (
                <select name={f.key} defaultValue={v} required>
                  <option value="">Choose</option>
                  {f.options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : f.type === "textarea" ? (
                <textarea
                  rows={4}
                  name={f.key}
                  defaultValue={v}
                  maxLength={4000}
                  required={!f.optional}
                />
              ) : (
                <input
                  type={f.type === "date" ? "date" : "text"}
                  inputMode={
                    f.type === "numeric"
                      ? "numeric"
                      : f.type === "decimal"
                        ? "decimal"
                        : "text"
                  }
                  name={f.key}
                  required={!f.optional}
                  defaultValue={v}
                  maxLength={f.key.startsWith("pattern") ? 900 : 120}
                />
              )}
              {f.hint && <small>{f.hint}</small>}
            </label>
          );
        })}
      </div>
    </fieldset>
  ));
}
function Summary({ e, entries }: { e: Edition; entries: Edition[] }) {
  const [day, setDay] = useState(e.data.oddStart);
  const previous = entries.findLast(
    (x) =>
      x.kind === e.kind &&
      x.code === e.code &&
      x.status === "approved" &&
      x.version < e.version,
  );
  return (
    <>
      {e.kind === "year" && (
        <section className="rec-card">
          <h2>Teaching days</h2>
          <div className="rec-grid">
            <div>
              <strong>{teachingDays(e.data, "odd")}</strong> · Odd term
              <p>
                {e.data.oddStart} – {e.data.oddEnd}
              </p>
            </div>
            <div>
              <strong>{teachingDays(e.data, "even")}</strong> · Even term
              <p>
                {e.data.evenStart} – {e.data.evenEnd}
              </p>
            </div>
            <div>
              <label>
                Check a date
                <input
                  type="date"
                  min={e.data.start}
                  max={e.data.end}
                  value={day}
                  onChange={(ev) => setDay(ev.target.value)}
                />
              </label>
              <output>{day && dayType(e.data, day)}</output>
            </div>
          </div>
        </section>
      )}
      {previous && (
        <p className="muted">
          Changes from v{previous.version} show the old value crossed out.
        </p>
      )}
      {groups[e.kind].map((g) => (
        <section className="rec-card" key={g.title}>
          <h2>{g.title}</h2>
          <dl className="rec-grid">
            {g.fields.map((f) => (
              <div key={f.key}>
                <dt>{f.label}</dt>
                <dd>
                  {previous && previous.data[f.key] !== e.data[f.key] && (
                    <del>
                      {value(e.kind, f.key, previous.data[f.key], entries)}
                    </del>
                  )}
                  {value(e.kind, f.key, e.data[f.key], entries)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {e.decision && (
        <p>
          Reviewed by {e.decision.by} · {timestamp(e.decision.at)} ·{" "}
          {e.decision.reason}
        </p>
      )}
    </>
  );
}
export default function Academics({
  initial,
  session,
}: {
  initial: AcademicView;
  session: PublicSession;
}) {
  const [view, setView] = useState(initial);
  const { mode, entries } = view;
  const [kind, setKind] = useState<Kind>(mode === "send" ? "handover" : "year");
  const [selected, select] = useState("");
  const [seed, edit] = useState<Fields | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [notice, notify] = useState("");
  const [filter, setFilter] = useState("All versions");
  const [query, search] = useState("");
  const entry = entries.find((e) => e.id === selected);
  const canDraft = mode === "send" || (kind !== "handover" && mode !== "read");
  const Icon = icons[kind];
  const subset = entries.filter((e) => e.kind === kind);
  const list = subset
    .filter(
      (e) =>
        e.code.includes(query.trim().toUpperCase()) &&
        (filter === "All versions" || filter === e.status),
    )
    .reverse();
  const allowed = (Object.keys(labels) as Kind[]).filter((k) =>
    mode === "send" ? k === "handover" : k !== "handover" || mode === "review",
  );
  function reset(k: Kind = kind) {
    setKind(k);
    select("");
    edit(null);
    fail("");
    notify("");
    setFilter("All versions");
    search("");
    window.scrollTo(0, 0);
  }
  async function send(body: Record<string, unknown>) {
    setBusy(true);
    fail("");
    notify("");
    try {
      const response = await fetch("/api/v1/academics", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": session.csrf,
        },
        body: JSON.stringify({ ...body, revision: view.revision }),
      });
      const data = await response.json();
      if (!response.ok) {
        fail(data.error);
        return;
      }
      setView(data);
      reset();
      notify(
        body.action === "submit"
          ? "Submitted for independent review."
          : body.action === "approve"
            ? "Approved and recorded."
            : "Rejected and recorded.",
      );
    } catch {
      fail("Unable to confirm the change. Refresh before trying again.");
    } finally {
      setBusy(false);
      window.scrollTo(0, 0);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data = Object.fromEntries(form);
    if (kind === "year") data.week = form.getAll("week").join(",");
    void send({ action: "submit", kind, data });
  }
  const canDecide =
    mode === "review" &&
    entry?.status === "pending" &&
    entry.by !== session.identifier;
  return (
    <div className="records ac">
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
        <p className="eyebrow dark">VTU / SYNTHETIC PREVIEW</p>
        <h1>
          {mode === "send" ? "First-year handovers" : "Academic structure"}
        </h1>
        <p className="muted">
          For practice only. Published examples have no official VTU or SIET
          standing.
        </p>
        {!seed && !entry && (
          <nav className="rec-tabs" aria-label="Academic categories">
            {allowed.map((k) => {
              const Symbol = icons[k];
              return (
                <button
                  type="button"
                  key={k}
                  disabled={busy}
                  aria-pressed={kind === k}
                  onClick={() => reset(k)}
                >
                  <Symbol size={17} />
                  {labels[k]}
                </button>
              );
            })}
          </nav>
        )}
        {(seed || entry) && (
          <button
            className="text-action rec-back"
            disabled={busy}
            onClick={() => reset()}
          >
            <ArrowLeft size={16} /> Back to list
          </button>
        )}
        {error && (
          <p className="ac-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="rec-notice" role="status">
            {notice}
          </p>
        )}
        {seed ? (
          <form onSubmit={submit}>
            <div className="rec-heading">
              <h2>Propose · {labels[kind]}</h2>
              {Object.keys(seed).length === 0 && (
                <button
                  className="secondary"
                  type="button"
                  onClick={() => edit(example[kind])}
                >
                  Fill example
                </button>
              )}
            </div>
            <p className="muted">
              {descriptions[kind]} Reusing a code creates a new version for
              review.
            </p>
            {kind === "batch" &&
              !entries.some(
                (e) => e.kind === "scheme" && e.status === "approved",
              ) && <p>Approve a scheme before assigning a batch.</p>}
            <Editor
              key={JSON.stringify(seed)}
              seed={seed}
              kind={kind}
              entries={entries}
            />
            <div className="rec-actions">
              <button className="primary" disabled={busy}>
                Submit for review
              </button>
              <button
                className="secondary"
                type="button"
                disabled={busy}
                onClick={() => reset()}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : entry ? (
          <>
            <div className="rec-heading">
              <h2>{title(entry)}</h2>
              {canDraft &&
                entry.status !== "pending" &&
                (kind !== "handover" || entry.status === "rejected") && (
                  <button
                    className="secondary"
                    onClick={() => {
                      edit(entry.data);
                      select("");
                      notify("");
                    }}
                  >
                    Prepare revision
                  </button>
                )}
            </div>
            <p>
              {entry.status} · {timestamp(entry.at)} IST{" "}
              {entry.by && " · " + entry.by}
            </p>
            <Summary e={entry} entries={entries} />
            {canDecide && (
              <form
                className="rec-card"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  void send({
                    id: entry.id,
                    action: (
                      e.nativeEvent as SubmitEvent
                    ).submitter?.getAttribute("value"),
                    reason: form.get("reason"),
                  });
                }}
              >
                <h2>Independent review</h2>
                <p>
                  Verify the source and every field before approval. Approved
                  versions remain in history.
                </p>
                <label>
                  Decision reason
                  <input required minLength={3} maxLength={240} name="reason" />
                </label>
                <div className="rec-actions">
                  <button className="primary" disabled={busy} value="approve">
                    Approve
                  </button>
                  <button className="secondary" value="reject" disabled={busy}>
                    Reject
                  </button>
                </div>
              </form>
            )}
            {entry.status === "pending" && !canDecide && (
              <p>
                Waiting for a different authorized HOD to review this proposal.
              </p>
            )}
          </>
        ) : (
          <>
            <div className="rec-heading ac-overview">
              <div>
                <h2>{labels[kind]}</h2>
                <p className="muted">{descriptions[kind]}</p>
              </div>
              {canDraft && (
                <button
                  className="primary"
                  onClick={() => {
                    edit({});
                    notify("");
                  }}
                >
                  <Plus size={16} />
                  New proposal
                </button>
              )}
            </div>
            <section className="rec-card rec-table">
              <div className="rec-filter">
                <input
                  aria-label="Search by code"
                  placeholder="Search by code or label"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                {mode !== "read" && (
                  <select
                    aria-label="Filter status"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    {["All versions", "pending", "approved", "rejected"].map(
                      (s) => (
                        <option key={s}>{s}</option>
                      ),
                    )}
                  </select>
                )}
              </div>
              {!list.length && (
                <div className="ac-empty">
                  <Icon size={30} />
                  <p>
                    {subset.length
                      ? "No matching versions."
                      : "No entries available yet."}
                  </p>
                </div>
              )}
              {list.map((e) => (
                <button
                  className="ac-row"
                  key={e.id}
                  onClick={() => {
                    select(e.id);
                    notify("");
                    window.scrollTo(0, 0);
                  }}
                >
                  <Icon size={20} />
                  <span>
                    {title(e)}
                    <small>
                      {e.data.effective
                        ? "Effective " + e.data.effective
                        : e.kind === "year"
                          ? e.data.start + " – " + e.data.end
                          : timestamp(e.at)}
                    </small>
                  </span>
                  <span className={"ac-status " + e.status}>
                    {e.status === "approved" && e.data.effective
                      ? e.data.effective > view.today
                        ? "Scheduled"
                        : approved(entries, e.kind, e.code, view.today)?.id ===
                            e.id
                          ? "Current"
                          : "Historical"
                      : e.status}
                  </span>
                  <ChevronRight size={17} />
                </button>
              ))}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
