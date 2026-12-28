"use client";
import { useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  BookUser,
  Download,
  Upload,
  Plus,
  Search,
  ChevronRight,
  ChevronLeft,
  History,
  Check,
  RefreshCw,
} from "lucide-react";
import {
  fields,
  personal,
  type Field,
  type Fields,
  type Kind,
  type View,
  type Report,
} from "@/shared/records";
import { ROLE_LABELS, type PublicSession } from "@/server/auth/domain";
const api = "/api/v1/records";
const time = (n: number) =>
  new Date(n).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
function Inputs({
  columns,
  defaults = {},
  linked = false,
}: {
  columns: Field[];
  defaults?: Fields;
  linked?: boolean;
}) {
  return (
    <div className="rec-grid">
      {columns.map((c) => (
        <label key={c.key}>
          {c.label}
          {c.optional ? " (optional)" : ""}
          {c.options ? (
            <select
              name={c.key}
              required={!c.optional}
              defaultValue={defaults[c.key] ?? ""}
            >
              <option value="">Select</option>
              {c.options.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          ) : (
            <input
              required={!c.optional}
              name={c.key}
              defaultValue={defaults[c.key] ?? ""}
              readOnly={linked && c.key === "identifier"}
              type={c.date ? "date" : "text"}
              maxLength={c.key === "address" ? 300 : 160}
            />
          )}
        </label>
      ))}
    </div>
  );
}
function Details({ kind, data }: { kind: Kind; data: Fields }) {
  return (
    <dl className="rec-grid">
      {fields[kind].map((c) => (
        <div key={c.key}>
          <dt>{c.label}</dt>
          <dd>{data[c.key] || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
function Reason() {
  return (
    <label>
      Reason
      <input
        name="reason"
        required
        minLength={3}
        maxLength={240}
        placeholder="Record the basis for this action"
      />
    </label>
  );
}
export default function Records({
  initial,
  session,
}: {
  initial: View;
  session: PublicSession;
}) {
  const [view, setView] = useState(initial),
    [kind, setKind] = useState<Kind>(
      session.active.role === "faculty" ? "faculty" : "student",
    );
  const [selected, setSelected] = useState(""),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("");
  const [panel, setPanel] = useState<
    "list" | "create" | "import" | "edit" | "detail" | "profile"
  >("list");
  const [report, setReport] = useState<Report>(),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);
  const own = view.mode === "own",
    review = view.mode === "review",
    columns = fields[kind];
  const person = view.people.find((p) => own || p.id === selected);
  const people = view.people.filter((p) => p.kind === kind);
  const subset = people.filter(
    (p) =>
      (!filter ||
        (filter === "pending" ? p.pending : filter === p.data.status)) &&
      Object.values(p.data)
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const pending = person?.pending;
  function open(next: typeof panel, id = "") {
    setSelected(id);
    setPanel(next);
    setError("");
    setNotice("");
    setReport(undefined);
  }
  function tab(next: Kind) {
    setKind(next);
    setPage(0);
    setFilter("");
    setQuery("");
    open("list");
  }
  async function perform(body?: Record<string, unknown>, file?: File) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const url =
        file && own && person
          ? api +
            "?photo=" +
            encodeURIComponent(person.id) +
            "&revision=" +
            person.revision
          : file
            ? api +
              "?preview=" +
              kind +
              "&format=" +
              encodeURIComponent(
                file.name.split(".").pop()?.toLowerCase() ?? "",
              )
            : api;
      const result = await fetch(url, {
        method: body || file ? "POST" : "GET",
        headers: {
          "Content-Type": file
            ? "application/octet-stream"
            : "application/json",
          "x-csrf-token": session.csrf,
        },
        cache: "no-store",
        body: file ?? (body ? JSON.stringify(body) : undefined),
      });
      const payload = await result.json();
      if (result.status === 403 || !payload) {
        window.location.reload();
        return;
      }
      if (!result.ok) {
        setError(payload.error);
        return;
      }
      if (file && !own) {
        setReport(payload);
        return;
      }
      if (payload.mode !== view.mode) {
        window.location.reload();
        return;
      }
      setView(payload);
      if (body?.action === "create" || body?.action === "import") {
        tab(kind);
        setNotice(
          body.action === "create"
            ? "Record created."
            : report?.rows.length + " records imported.",
        );
      } else if (body?.action === "rollback") {
        setReport(undefined);
        setNotice("Batch rolled back. Its history has been preserved.");
      } else if (body) {
        open("detail", selected);
        setNotice(
          body.action === "propose"
            ? "Submitted for independent HOD approval."
            : "Change saved.",
        );
      } else {
        tab(kind);
        setNotice("Records refreshed.");
      }
    } catch {
      setError("Could not confirm the result. Refresh before retrying.");
    } finally {
      setBusy(false);
    }
  }
  function submit(
    event: FormEvent<HTMLFormElement>,
    action: string,
    id?: string,
  ) {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    const reason = input.get("reason");
    input.delete("reason");
    void perform({
      action,
      kind,
      id: id ?? person?.id,
      revision: person?.revision,
      change: pending?.id,
      data: Object.fromEntries(input),
      reason,
    });
  }
  const title = own
    ? "My record"
    : panel === "list"
      ? "Records directory"
      : panel === "create"
        ? "New " + kind
        : panel === "import"
          ? "Import " + (kind === "student" ? "students" : "faculty")
          : person?.data.name;
  return (
    <main className="records">
      <header>
        <div>
          <Link href="/app" prefetch={false}>
            <ArrowLeft size={18} /> Workspace
          </Link>
          <span>SIET · CSE</span>
          <span>{ROLE_LABELS[session.active.role]}</span>
        </div>
      </header>
      <div className="rec-body">
        {!own && panel !== "list" && (
          <button
            className="rec-back"
            disabled={busy}
            onClick={() => open("list")}
          >
            <ChevronLeft size={16} /> Back to directory
          </button>
        )}
        <div className="rec-heading">
          <h1>{title}</h1>
          {(panel === "list" || own) && (
            <div className="rec-actions">
              <button
                className="secondary"
                disabled={busy}
                onClick={() => perform()}
                aria-label="Refresh records"
              >
                <RefreshCw size={16} />
              </button>
              {review && (
                <>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => open("import")}
                  >
                    <Upload size={17} /> Import
                  </button>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => open("create")}
                  >
                    <Plus size={18} /> Add {kind}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
        <p className="muted">
          Synthetic CSE records only. Keep real personal data out of this
          preview.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="rec-notice">
            <Check size={18} />
            {notice}
          </p>
        )}
        <fieldset disabled={busy}>
          {panel === "list" && !own && (
            <>
              <div className="rec-tabs">
                {(["student", "faculty"] as const).map((k) => (
                  <button
                    key={k}
                    aria-pressed={kind === k}
                    onClick={() => tab(k)}
                  >
                    {k === "student" ? "Students" : "Faculty"}{" "}
                    <span>
                      {view.people.filter((p) => p.kind === k).length}
                    </span>
                  </button>
                ))}
              </div>
              <section className="rec-card rec-table">
                <div className="rec-filter">
                  <div>
                    <Search size={17} />
                    <input
                      aria-label="Search records"
                      value={query}
                      placeholder="Search name, ID or record details"
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setPage(0);
                      }}
                    />
                  </div>
                  <select
                    aria-label="Filter status"
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="">All statuses</option>
                    <option value="pending">Awaiting review</option>
                    {columns
                      .find((c) => c.key === "status")
                      ?.options?.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                  </select>
                </div>
                {subset.length === 0 ? (
                  <div className="rec-empty">
                    <BookUser />
                    <h2>
                      {people.length
                        ? "No matches"
                        : "No " + kind + " records yet"}
                    </h2>
                    <p>
                      {people.length
                        ? "Try a different name, ID or status."
                        : review
                          ? "Add a record or import the department template."
                          : "New records will appear here after creation."}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="rec-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>
                              {kind === "student" ? "USN / ID" : "Employee ID"}
                            </th>
                            <th>
                              {kind === "student"
                                ? "Semester · Section"
                                : "Designation"}
                            </th>
                            <th>Status</th>
                            <th>Review</th>
                            <th>
                              <span className="sr-only">Open</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {subset.slice(page * 15, page * 15 + 15).map((p) => (
                            <tr key={p.id}>
                              <td>
                                <button
                                  className="rec-link"
                                  onClick={() => open("detail", p.id)}
                                >
                                  {p.data.name}
                                </button>
                              </td>
                              <td>{p.data.identifier}</td>
                              <td>
                                {kind === "student"
                                  ? p.data.semester + " · " + p.data.section
                                  : p.data.designation}
                              </td>
                              <td>
                                <span
                                  className={
                                    "rec-status " +
                                    (p.data.status === "active" ? "active" : "")
                                  }
                                >
                                  {p.data.status}
                                </span>
                              </td>
                              <td>{p.pending ? "Pending" : "—"}</td>
                              <td>
                                <button
                                  aria-label={"Open " + p.data.identifier}
                                  onClick={() => open("detail", p.id)}
                                >
                                  <ChevronRight size={18} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="rec-pages">
                      <span>
                        {page * 15 + 1}–
                        {Math.min(page * 15 + 15, subset.length)} of{" "}
                        {subset.length}
                      </span>
                      <button
                        aria-label="Previous"
                        disabled={!page}
                        onClick={() => setPage(page - 1)}
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <button
                        aria-label="Next"
                        disabled={(page + 1) * 15 >= subset.length}
                        onClick={() => setPage(page + 1)}
                      >
                        <ChevronRight size={18} />
                      </button>
                    </div>
                  </>
                )}
              </section>
            </>
          )}
          {(panel === "create" || panel === "edit" || panel === "profile") && (
            <form
              className="rec-card"
              onSubmit={(e) =>
                submit(
                  e,
                  panel === "create"
                    ? "create"
                    : panel === "profile"
                      ? "profile"
                      : "propose",
                )
              }
            >
              <h2>
                {panel === "profile"
                  ? "Private details"
                  : panel === "edit"
                    ? "Propose official changes"
                    : "CSE · " +
                      (kind === "student"
                        ? "Student details"
                        : "Faculty details")}
              </h2>
              {panel === "edit" && (
                <p>
                  For promotion, verify eligibility first and advance one
                  semester. A different HOD account must approve the change.
                </p>
              )}
              {panel === "profile" && (
                <p>
                  Self-declared information. This does not change login or
                  verified recovery details.
                </p>
              )}
              <Inputs
                columns={panel === "profile" ? personal(kind) : columns}
                defaults={panel === "profile" ? person?.contact : person?.data}
                linked={person?.linked}
              />
              {panel === "edit" && <Reason />}
              <div className="rec-actions">
                <button className="primary">
                  {panel === "create"
                    ? "Create record"
                    : panel === "edit"
                      ? "Submit for review"
                      : "Save private details"}
                </button>
                <button
                  className="secondary"
                  type="button"
                  onClick={() => open(person ? "detail" : "list", selected)}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
          {panel === "import" && (
            <>
              <section className="rec-card">
                <h2>Prepare your file</h2>
                <p>
                  Keep the template headers in order. Use one sheet, up to 250
                  rows and 512 KiB. Dates use YYYY-MM-DD.
                </p>
                <a className="rec-link" href={api + "?template=" + kind}>
                  <Download size={17} /> Download Excel template
                </a>
                <label>
                  Choose XLSX or CSV
                  <input
                    type="file"
                    accept=".csv,.xlsx"
                    onChange={(e) => {
                      setReport(undefined);
                      const f = e.target.files?.[0];
                      if (f) void perform(undefined, f);
                      e.target.value = "";
                    }}
                  />
                </label>
                {busy && <p>Checking records…</p>}
                {report && (
                  <>
                    <h3>
                      Preview · {report.rows.length} valid ·{" "}
                      {report.errors.length} errors
                    </h3>
                    {report.errors.map((e) => (
                      <p className="error" key={e.row}>
                        Row {e.row} · {e.message}
                      </p>
                    ))}
                    <div className="rec-scroll">
                      <table>
                        <thead>
                          <tr>
                            {columns.map((c) => (
                              <th key={c.key}>{c.label}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {report.rows.map((row) => (
                            <tr key={row.identifier}>
                              {columns.map((c) => (
                                <td key={c.key}>{row[c.key]}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {report.ticket ? (
                      <button
                        className="primary"
                        onClick={() =>
                          perform({
                            action: "import",
                            kind,
                            ticket: report.ticket,
                          })
                        }
                      >
                        Confirm import ({report.rows.length})
                      </button>
                    ) : (
                      <p>
                        Correct all errors and select the file again. Nothing
                        was imported.
                      </p>
                    )}
                  </>
                )}
              </section>
              <section className="rec-card">
                <h2>Import history</h2>
                {!view.batches.some((b) => b.kind === kind) && (
                  <p>No prior imports.</p>
                )}
                {view.batches
                  .filter((b) => b.kind === kind)
                  .map((b) => (
                    <details key={b.id}>
                      <summary>
                        {time(b.at)} · {b.count} records · {b.by}{" "}
                        {b.rolledBack ? "· Rolled back" : ""}
                      </summary>
                      {b.canUndo ? (
                        <form onSubmit={(e) => submit(e, "rollback", b.id)}>
                          <Reason />
                          <button className="secondary">Roll back batch</button>
                        </form>
                      ) : (
                        <p>
                          {b.rolledBack
                            ? "Rolled back " + time(b.rolledBack)
                            : "Rollback unavailable for linked or modified records."}
                        </p>
                      )}
                    </details>
                  ))}
              </section>
            </>
          )}
          {own && !person && (
            <div className="rec-card">
              <h2>No linked record</h2>
              <p>
                Ask your HOD to verify and link your account to your {kind}{" "}
                record.
              </p>
            </div>
          )}
          {person && (panel === "detail" || (own && panel === "list")) && (
            <>
              <section className="rec-card">
                <div className="rec-heading">
                  <h2>
                    {kind === "student"
                      ? "Academic details"
                      : "Faculty details"}
                  </h2>
                  {!own &&
                    !pending &&
                    ![
                      "graduated",
                      "departed",
                      "transferred",
                      "discontinued",
                    ].includes(person.data.status) && (
                      <button
                        className="secondary"
                        onClick={() => open("edit", person.id)}
                      >
                        Propose change
                      </button>
                    )}
                </div>
                <Details kind={kind} data={person.data} />
                {person.assignment && (
                  <p className="muted">Regulation · {person.assignment}</p>
                )}
                {review &&
                  !person.linked &&
                  !pending &&
                  ![
                    "graduated",
                    "departed",
                    "transferred",
                    "discontinued",
                  ].includes(person.data.status) && (
                    <details>
                      <summary>Link verified account</summary>
                      <p>
                        Verify that the account name, identifier and role match
                        this record. Linking allows the owner to access their
                        profile.
                      </p>
                      <form onSubmit={(e) => submit(e, "link")}>
                        <Reason />
                        <button className="secondary">Link account</button>
                      </form>
                    </details>
                  )}
                {review && person.linked && <p>Account linked</p>}
              </section>
              {own && (
                <section className="rec-card">
                  <h2>Private profile</h2>
                  {person.photo && (
                    <Image
                      unoptimized
                      src={person.photo}
                      alt="My profile"
                      width={96}
                      height={96}
                      className="rounded-full my-3"
                    />
                  )}
                  <label>
                    Profile photo · synthetic JPEG or PNG only
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void perform({ action: "photo" }, file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <dl className="rec-grid">
                    {personal(kind).map((c) => (
                      <div key={c.key}>
                        <dt>{c.label}</dt>
                        <dd>{person.contact?.[c.key] || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                  <button
                    className="secondary"
                    onClick={() => open("profile", person.id)}
                  >
                    Edit private details
                  </button>
                </section>
              )}
              {pending && (
                <section className="rec-card">
                  <h2>Pending review</h2>
                  <p>
                    {pending.by} · {time(pending.at)} · {pending.reason}
                  </p>
                  <div className="rec-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Field</th>
                          <th>Current</th>
                          <th>Proposed</th>
                        </tr>
                      </thead>
                      <tbody>
                        {columns
                          .filter(
                            (c) => person.data[c.key] !== pending.data[c.key],
                          )
                          .map((c) => (
                            <tr key={c.key}>
                              <td>{c.label}</td>
                              <td>{person.data[c.key]}</td>
                              <td>{pending.data[c.key]}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  {review && pending.by !== session.identifier && (
                    <form
                      onSubmit={(e) =>
                        submit(
                          e,
                          (
                            e.nativeEvent as SubmitEvent
                          ).submitter?.getAttribute("value") ?? "",
                        )
                      }
                    >
                      <Reason />
                      <div className="rec-actions">
                        <button value="approve" className="primary">
                          Approve
                        </button>
                        <button value="reject" className="secondary">
                          Reject
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              )}
              <section className="rec-card">
                <h2>
                  <History size={18} /> Record history
                </h2>
                {person.history.map((h, i) => (
                  <details key={i}>
                    <summary>
                      {h.action} · {time(h.at)} · {h.by}
                    </summary>
                    <p>{h.reason}</p>
                    <Details kind={kind} data={h.data} />
                  </details>
                ))}
              </section>
            </>
          )}
        </fieldset>
      </div>
    </main>
  );
}
