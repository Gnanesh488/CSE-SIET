"use client";
import { useState, type FormEvent } from "react";
import {
  labNames,
  subjectChoices,
  subjectFields,
  sample,
  type CourseView,
  type Offering,
  type PersonRef,
  type Subject,
} from "@/shared/courses";
export type Send = (data: Record<string, unknown>) => Promise<void>;
export function label(items: PersonRef[], id: string) {
  return items.find((p) => p.id === id)?.label ?? "Unavailable";
}
export const courseName = (s: Subject) => s.data.code + " · " + s.data.name;
export function course(v: CourseView, id: string) {
  return v.subjects.find((s) => s.id === id)!;
}
export function options(items: PersonRef[]) {
  return (
    <>
      <option value="">Choose</option>
      {items.map((x) => (
        <option key={x.id} value={x.id}>
          {x.label}
        </option>
      ))}
    </>
  );
}
export function Note() {
  return (
    <label className="cc-note">
      Reason or verification reference
      <input name="note" minLength={3} maxLength={240} required />
    </label>
  );
}
function subjectCSV() {
  const keys = Object.keys(subjectFields);
  const row = keys
    .map((k) => '"' + sample[k].replaceAll('"', '""') + '"')
    .join(",");
  const url = URL.createObjectURL(
    new Blob([keys.join(",") + "\n" + row + "\n"], { type: "text/csv" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "subject-example.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function SubjectForm({ v, send }: { v: CourseView; send: Send }) {
  const [filled, fill] = useState(false),
    [bulk, toggle] = useState(false);
  if (!v.schemes.length)
    return <p>Approve a scheme under Academic structure first.</p>;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { scheme, note, csv, ...row } = Object.fromEntries(
      new FormData(e.currentTarget),
    );
    void send({
      kind: "subjects",
      scheme,
      note,
      ...(bulk ? { csv } : { rows: [row] }),
    });
  }
  return (
    <form onSubmit={submit} className="rec-card">
      <div className="rec-heading">
        <h2>Propose subjects</h2>
        <div className="rec-actions">
          <button
            type="button"
            className="secondary"
            onClick={() => toggle(!bulk)}
          >
            {bulk ? "Individual entry" : "Bulk CSV"}
          </button>
          {bulk ? (
            <button className="secondary" type="button" onClick={subjectCSV}>
              Download example
            </button>
          ) : (
            !filled && (
              <button
                type="button"
                className="secondary"
                onClick={() => fill(true)}
              >
                Fill example
              </button>
            )
          )}
        </div>
      </div>
      <label>
        Approved scheme
        <select required name="scheme">
          {options(v.schemes)}
        </select>
      </label>
      {bulk ? (
        <label>
          Paste CSV including the header, up to 50 subjects
          <textarea name="csv" rows={10} required />
        </label>
      ) : (
        <>
          <p className="muted">
            Enter weekly L-T-P hours. Give electives a common group code for
            mutually exclusive choices. Use commas between prerequisite codes.
          </p>
          <div className="rec-grid" key={String(filled)}>
            {Object.entries(subjectFields).map(([k, title]) => {
              const props = {
                name: k,
                required: ![
                  "group",
                  "references",
                  "prerequisites",
                  "mapping",
                ].includes(k),
                defaultValue: filled ? sample[k] : "",
              };
              const wide = [
                "syllabus",
                "references",
                "outcomes",
                "mapping",
              ].includes(k);
              return (
                <label key={k} className={wide ? "cc-wide" : ""}>
                  {title}
                  {props.required ? "" : " (optional)"}
                  {subjectChoices[k] ? (
                    <select {...props}>
                      <option value="">Choose</option>
                      {subjectChoices[k].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  ) : wide ? (
                    <textarea {...props} rows={3} maxLength={4000} />
                  ) : (
                    <input {...props} maxLength={160} />
                  )}
                  {k === "outcomes" && (
                    <small>One per line, e.g. CO1: Describe a queue</small>
                  )}
                  {k === "mapping" && (
                    <small>One per line, e.g. CO1,PO1,3 or CO1,PSO1,2</small>
                  )}
                </label>
              );
            })}
          </div>
        </>
      )}
      <Note />
      <button className="primary">Submit subject proposal</button>
    </form>
  );
}
export function Allocate({
  v,
  s,
  send,
}: {
  v: CourseView;
  s: Subject;
  send: Send;
}) {
  const [batchId, setBatch] = useState("");
  const batch = v.batches.find((b) => b.id === batchId);
  const parts = ["L", "T", "P"].filter((k) => +s.data[k] > 0);
  const [rows, setRows] = useState(parts.map((part, id) => ({ part, id })));
  const batches = v.batches.filter((x) => x.scheme === s.scheme);
  if (!batches.length || !v.years.length || !v.staff.length)
    return (
      <p>
        Approve a matching batch and academic year, and add faculty records
        before allocation.
      </p>
    );
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const duties = rows.map(({ id }) => ({
      faculty: form.get("faculty" + id),
      part: form.get("part" + id),
      lab: form.get("lab" + id),
      hours: Number(form.get("hours" + id)),
    }));
    void send({
      kind: "allocation",
      subject: s.id,
      year: form.get("year"),
      batch: batchId,
      sections: form.getAll("section"),
      duties,
      note: form.get("note"),
    });
  }
  return (
    <form className="rec-card" onSubmit={submit}>
      <h2>Allocate · {courseName(s)}</h2>
      <p>
        Semester {s.data.semester} · {+s.data.semester % 2 ? "Odd" : "Even"}{" "}
        term · Weekly L-T-P {s.data.L}–{s.data.T}–{s.data.P}
      </p>
      <div className="rec-grid">
        <label>
          Academic year
          <select name="year" required>
            {options(v.years)}
          </select>
        </label>
        <label>
          Admission batch
          <select
            required
            value={batchId}
            onChange={(e) => setBatch(e.target.value)}
          >
            {options(batches)}
          </select>
        </label>
        {batch && (
          <fieldset key={batch.id}>
            <legend>Sections</legend>
            <div className="rec-actions">
              {batch.sections?.map((x) => (
                <label key={x} className="cc-check">
                  <input type="checkbox" name="section" value={x} />
                  {x}
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </div>
      <p className="muted">
        The same team applies to each selected section. Split lecture and
        tutorial hours across faculty. Each practical group needs the full
        weekly practical hours.
      </p>
      {rows.map(({ id, part }) => (
        <div className="cc-duty" key={id}>
          <label>
            Faculty
            <select name={"faculty" + id} required>
              {options(v.staff)}
            </select>
          </label>
          <label>
            Component
            <select name={"part" + id} defaultValue={part}>
              {parts.map((p) => (
                <option key={p} value={p}>
                  {{ L: "Lecture", T: "Tutorial", P: "Practical" }[p]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Lab batch
            <input
              name={"lab" + id}
              placeholder="Practical only"
              maxLength={32}
            />
          </label>
          <label>
            Hours
            <input
              name={"hours" + id}
              type="number"
              step="0.25"
              min="0.25"
              max="40"
              required
              defaultValue={s.data[part]}
            />
          </label>
          {rows.length > 1 && (
            <button
              type="button"
              className="text-action"
              onClick={() => setRows(rows.filter((r) => r.id !== id))}
            >
              Remove
            </button>
          )}
        </div>
      ))}
      <button
        className="secondary"
        type="button"
        onClick={() =>
          setRows([...rows, { part: parts[0], id: rows.at(-1)!.id + 1 }])
        }
      >
        Add teaching duty
      </button>
      <Note />
      <button className="primary">Submit allocation</button>
    </form>
  );
}
export function Enrol({
  v,
  o,
  send,
}: {
  v: CourseView;
  o: Offering;
  send: Send;
}) {
  const [backlog, set] = useState(false);
  const s = course(v, o.subject),
    labs = labNames(o);
  const people = v.students.filter(
    (p) =>
      !o.seats.some((x) => x.student === p.id) &&
      (backlog
        ? +p.semester > +s.data.semester
        : p.batch.toUpperCase() === o.batchLabel &&
          p.semester === s.data.semester &&
          p.section === o.section),
  );
  return (
    <form
      className="rec-card"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void send({
          kind: "enrolment",
          offer: o.id,
          note: f.get("note"),
          seats: f
            .getAll("student")
            .map((student) => ({ student, lab: f.get("lab") ?? "", backlog })),
        });
      }}
    >
      <h2>
        Enrol · {courseName(s)} · {o.section}
      </h2>
      <p>
        Verify prerequisite completion and any backlog evidence before
        submission. Select one lab batch at a time.
      </p>
      <label className="cc-check">
        <input
          type="checkbox"
          checked={backlog}
          onChange={(e) => set(e.target.checked)}
        />
        Backlog registration
      </label>
      {labs.length > 0 && (
        <label>
          Lab batch
          <select name="lab" required>
            {labs.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
      )}
      {!people.length ? (
        <p>No matching students available.</p>
      ) : (
        <>
          <div className="cc-list" key={String(backlog)}>
            {people.map((p) => (
              <label key={p.id} className="cc-check">
                <input type="checkbox" name="student" value={p.id} />
                {p.label}
              </label>
            ))}
          </div>
          <Note />
          <button className="primary">Submit enrolment</button>
        </>
      )}
    </form>
  );
}
export function Substitute({
  v,
  o,
  send,
}: {
  v: CourseView;
  o: Offering;
  send: Send;
}) {
  const min = o.start > v.today ? o.start : v.today;
  return (
    <form
      className="rec-card"
      onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget));
        void send({
          ...f,
          index: Number(f.index),
          offer: o.id,
          kind: "substitution",
        });
      }}
    >
      <h2>Temporary substitution · {courseName(course(v, o.subject))}</h2>
      <div className="rec-grid">
        <label>
          Duty
          <select name="index">
            {o.duties.map((d, i) => (
              <option key={i} value={i}>
                {label(v.staff, d.faculty)} · {d.part} {d.lab}
              </option>
            ))}
          </select>
        </label>
        <label>
          Substitute
          <select name="faculty" required>
            {options(v.staff)}
          </select>
        </label>
        {["start", "end"].map((k) => (
          <label key={k}>
            {k === "start" ? "From" : "Through"}
            <input required type="date" name={k} min={min} max={o.end} />
          </label>
        ))}
      </div>
      <Note />
      <button className="primary">Submit substitution</button>
    </form>
  );
}
