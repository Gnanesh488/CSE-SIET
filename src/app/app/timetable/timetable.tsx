"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
} from "lucide-react";
import {
  addDays,
  monday,
  type Timetable as View,
  type Plan,
} from "@/shared/timetable";
import type { PublicSession } from "@/server/auth/domain";
import { Published } from "./published";
import { Sessions, Settings } from "./editor";
const api = "/api/v1/timetable";
export default function Timetable({
  initial,
  session,
}: {
  initial: View;
  session: PublicSession;
}) {
  const [v, set] = useState(initial),
    [plan, edit] = useState(initial.plan),
    [tab, choose] = useState("Published"),
    [busy, lock] = useState(false),
    [notice, tell] = useState(""),
    [error, fail] = useState(""),
    [issues, warn] = useState(initial.issues),
    [dirty, mark] = useState(false),
    [note, write] = useState(""),
    [waiver, accept] = useState(false),
    [epoch, bump] = useState(0);
  const last = v.versions.at(-1),
    pending = last?.status === "pending",
    current = addDays(v.week, 6) >= v.today,
    canEdit = v.mode === "plan" && !pending && current;
  const canReview =
    v.mode === "review" &&
    pending &&
    current &&
    last.author !== session.identifier;
  const manage = !!v.plan;
  const editable = canEdit
    ? (p: Plan) => {
        edit(p);
        mark(true);
        tell("");
        fail("");
        warn([]);
      }
    : undefined;
  useEffect(() => {
    if (manage) return;
    let live = true;
    async function refresh() {
      try {
        const r = await fetch(api + "?week=" + v.week, { cache: "no-store" });
        if (!live) return;
        if (r.status === 403) {
          window.location.replace("/app");
          return;
        }
        if (!r.ok) throw Error();
        const next: View = await r.json();
        if (!live) return;
        if (next.mode !== v.mode) {
          window.location.reload();
          return;
        }
        if (
          next.published !== v.published ||
          JSON.stringify(next.lessons) !== JSON.stringify(v.lessons)
        ) {
          tell(
            "Your published timetable has changed. Review the updated sessions.",
          );
          set(next);
          bump((n) => n + 1);
        }
        fail("");
      } catch {
        if (live) fail("Live refresh paused. Retrying shortly.");
      }
    }
    const id = setInterval(refresh, 15000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [manage, v]);
  function load(data: View) {
    set(data);
    edit(data.plan);
    mark(false);
    write("");
    accept(false);
    warn(data.issues);
    bump((n) => n + 1);
  }
  async function request(action: string, week = v.week, file?: File) {
    if (
      action === "load" &&
      dirty &&
      !window.confirm("Discard your unsaved plan?")
    )
      return;
    lock(true);
    fail("");
    tell("");
    try {
      const headers = { "x-csrf-token": session.csrf };
      const r =
        action === "load"
          ? await fetch(api + "?week=" + week, { cache: "no-store" })
          : await fetch(api + (file ? "?import" : ""), {
              method: "POST",
              headers: file
                ? headers
                : { ...headers, "Content-Type": "application/json" },
              body:
                file ??
                JSON.stringify({
                  week,
                  revision: v.revision,
                  plan,
                  action,
                  note,
                  reason: note,
                  acceptShortfall: waiver,
                }),
            });
      const data = await r.json();
      if (r.status === 403) {
        window.location.replace("/app");
        return;
      }
      if (!r.ok) {
        fail(data.error);
        return;
      }
      if (file) {
        editable?.({ ...plan!, rows: data.rows });
        bump((n) => n + 1);
        tell(
          "Imported rows replace the working copy only. Check the plan before saving.",
        );
        return;
      }
      if (action === "validate" || action === "suggest") {
        if (action === "suggest") {
          editable?.(data.plan);
          bump((n) => n + 1);
        }
        warn(data.issues);
        tell(
          data.issues.length
            ? "Review the unplaced hours below."
            : "No conflicts or missing weekly hours found.",
        );
        return;
      }
      load(data);
      if (action === "publish") {
        choose("Published");
        tell("Week published.");
      }
      if (action === "return") tell("Returned for revision.");
      if (action === "submit") tell("Submitted for HOD review.");
      if (action === "save") tell("Draft saved.");
    } catch {
      fail("Unable to confirm this action. Reload to check the saved week.");
    } finally {
      lock(false);
      window.scrollTo(0, 0);
    }
  }
  return (
    <div className="records tt">
      <header>
        <div>
          <Link href="/app" prefetch={false}>
            <ArrowLeft size={17} />
            Workspace
          </Link>
          <span>SIET / Academics</span>
          <span>{session.name}</span>
        </div>
      </header>
      <main className="rec-body">
        <p className="eyebrow dark">CSE / SYNTHETIC PREVIEW · IST</p>
        <div className="rec-heading">
          <h1>Timetable</h1>
          <div className="rec-actions tt-controls">
            <button
              disabled={busy}
              aria-label="Previous week"
              className="secondary"
              onClick={() => request("load", addDays(v.week, -7))}
            >
              <ChevronLeft size={17} />
            </button>
            <input
              type="date"
              aria-label="Week containing"
              disabled={busy}
              value={v.week}
              onChange={(e) => {
                if (e.target.value)
                  void request("load", monday(e.target.value));
              }}
            />
            <button
              disabled={busy}
              className="secondary"
              aria-label="Next week"
              onClick={() => request("load", addDays(v.week, 7))}
            >
              <ChevronRight size={17} />
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => request("load", monday(v.today))}
            >
              This week
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => request("load")}
            >
              Reload
            </button>
          </div>
        </div>
        <p className="muted">
          {v.week} – {addDays(v.week, 6)} {dirty ? "· Unsaved changes" : ""}
        </p>
        {manage && (
          <nav className="rec-tabs">
            {["Published", "Planning", "History"].map((t) => (
              <button
                key={t}
                disabled={busy}
                aria-pressed={tab === t}
                onClick={() => choose(t)}
              >
                {t}
              </button>
            ))}
          </nav>
        )}
        {notice && (
          <p role="status" className="rec-notice">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="tt-error">
            {error}
          </p>
        )}
        <fieldset disabled={busy}>
          {tab === "Published" && <Published v={v} key={epoch} />}
          {tab === "Planning" && plan && (
            <>
              <section className="rec-card">
                <div className="rec-heading">
                  <h2>
                    <CalendarDays size={19} /> {last?.status ?? "New week"}
                  </h2>
                  {editable && (
                    <div className="rec-actions">
                      <a
                        className="secondary"
                        href={api + "?week=" + v.week + "&xlsx=plan"}
                      >
                        Saved plan in Excel
                      </a>
                      <label>
                        Import XLSX
                        <input
                          type="file"
                          accept=".xlsx"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (
                              f &&
                              window.confirm(
                                "Replace the working rows with this Excel file?",
                              )
                            )
                              void request("import", v.week, f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  )}
                </div>
                {last && (
                  <p>
                    {last.author} · {last.note}{" "}
                    {last.decision && " · " + last.decision.reason}
                  </p>
                )}
                {!current && <p>This week is read-only.</p>}
                {pending && v.mode === "plan" && (
                  <p>Awaiting an independent HOD decision.</p>
                )}
                {!v.choices.length && (
                  <p>
                    Publish a teaching allocation for this week under Subjects
                    and teaching.
                  </p>
                )}
                <Settings v={v} plan={plan} update={editable} />
                {issues.length > 0 && (
                  <details open className="tt-warnings">
                    <summary>Items to review · {issues.length}</summary>
                    {issues.map((x, i) => (
                      <p key={i}>{x}</p>
                    ))}
                  </details>
                )}
              </section>
              <section className="rec-card">
                <Sessions key={epoch} v={v} plan={plan} update={editable} />
              </section>
              {(canReview || canEdit) && (
                <section className="rec-card">
                  <label>
                    {canEdit ? "Proposal note" : "Decision reason"}
                    <input
                      maxLength={240}
                      value={note}
                      onChange={(e) => write(e.target.value)}
                    />
                  </label>
                  {canReview && issues.length > 0 && (
                    <label className="tt-check">
                      <input
                        type="checkbox"
                        checked={waiver}
                        onChange={(e) => accept(e.target.checked)}
                      />
                      I reviewed the unplaced hours and documented the exception
                      in the decision.
                    </label>
                  )}
                  <div className="rec-actions">
                    {canEdit ? (
                      <>
                        <button
                          className="secondary"
                          onClick={() => request("validate")}
                        >
                          Check plan
                        </button>
                        <button
                          className="secondary"
                          onClick={() => request("suggest")}
                        >
                          Suggest remaining sessions
                        </button>
                        <button
                          className="secondary"
                          onClick={() => request("save")}
                        >
                          Save draft
                        </button>
                        <button
                          className="primary"
                          onClick={() => request("submit")}
                        >
                          Submit for review
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          className="secondary"
                          onClick={() => request("return")}
                        >
                          Return for revision
                        </button>
                        <button
                          className="primary"
                          onClick={() => request("publish")}
                        >
                          Approve and publish
                        </button>
                      </>
                    )}
                  </div>
                </section>
              )}
            </>
          )}
          {tab === "History" && (
            <section className="rec-card">
              <h2>Week history</h2>
              {!v.versions.length && <p>No versions saved.</p>}
              {v.versions.map((x, i) => (
                <details key={x.id}>
                  <summary>
                    v{i + 1} · {x.status} ·{" "}
                    {new Date(x.decision?.at ?? x.at).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}
                  </summary>
                  <p>
                    {x.author} · {x.note}
                  </p>
                  {x.decision && (
                    <p>
                      {x.decision.by} · {x.decision.reason}
                    </p>
                  )}
                  <Settings v={v} plan={x.plan} />
                  <Sessions v={v} plan={x.plan} snapshot={x.snapshot} />
                </details>
              ))}
            </section>
          )}
        </fieldset>
      </main>
    </div>
  );
}
