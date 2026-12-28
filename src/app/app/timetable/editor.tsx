"use client";
import { useState } from "react";
import {
  addDays,
  clock,
  days,
  kinds,
  label,
  minutes,
  type Timetable,
  type Slot,
  type Plan,
} from "@/shared/timetable";
import { GripVertical, Plus } from "lucide-react";
export function Sessions({
  v,
  plan,
  update,
  snapshot,
}: {
  v: Timetable;
  plan: Plan;
  snapshot?: Timetable["lessons"];
  update?: (p: Plan) => void;
}) {
  const [edit, setEdit] = useState<number | null>(null);
  const [drag, move] = useState<number | null>(null);
  const rooms = plan.rooms
    .split("\n")
    .map((line) => line.trim().split(/\s+/)[0])
    .filter(Boolean);
  const current = edit === null ? null : plan.rows[edit];
  const name = (key: string, row?: Slot, n?: number) => {
    if (snapshot && n !== undefined && snapshot[n]) {
      const x = snapshot[n];
      return [x.title, x.section, x.part, x.lab, x.teacher]
        .filter(Boolean)
        .join(" · ");
    }
    const c = v.choices.find((c) => c.key === key);
    return c
      ? label({
          ...c,
          teacher: row ? (c.teachers[row.date] ?? c.teacher) : c.teacher,
        })
      : "Unavailable duty · " + key;
  };
  function save(row: Slot) {
    const rows = plan.rows.slice();
    if (edit === null) rows.push(row);
    else rows[edit] = row;
    update?.({ ...plan, rows });
    setEdit(null);
  }
  function drop(date: string, start: string) {
    if (drag === null || !update) return;
    const rows = plan.rows.slice(),
      r = rows[drag];
    const end = minutes(start) + minutes(r.end) - minutes(r.start);
    if (end < 1440) {
      rows[drag] = { ...r, date, start, end: clock(end) };
      update({ ...plan, rows });
      setEdit(null);
    }
    move(null);
  }
  return (
    <>
      <div className="rec-heading">
        <h2>Weekly plan</h2>
        <span className="rec-status">{plan.rows.length} sessions</span>
      </div>
      {update && (
        <>
          <p className="muted">
            Drag a session onto a period or choose Edit. A move keeps its
            duration. Check the plan before submitting.
          </p>
          <div className="tt-grid">
            {days.map((d, i) => {
              const date = addDays(v.week, i);
              const periods =
                plan.periods
                  .split("\n")
                  .map((line) => line.trim().split(/\s+/))
                  .find((line) => line[0].split(",").includes(d))
                  ?.slice(1) ?? [];
              return (
                <div key={d}>
                  <strong>
                    {d} {date.slice(-2)}
                  </strong>
                  {periods
                    .filter((t) => /^\d\d:\d\d-\d\d:\d\d$/.test(t))
                    .map((t, n) => (
                      <div
                        className="tt-drop"
                        key={n}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          drop(date, t.slice(0, 5));
                        }}
                      >
                        {t.slice(0, 5)}
                      </div>
                    ))}
                  {plan.rows.map((r, n) =>
                    r.date === date ? (
                      <div
                        draggable
                        key={n}
                        className="tt-chip"
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/plain", String(n));
                          move(n);
                        }}
                        onDragEnd={() => move(null)}
                        title={name(r.duty)}
                      >
                        <GripVertical size={13} />
                        {r.start} · {name(r.duty).split(" · ")[0]}
                        <small>
                          {r.room} · {r.kind}
                        </small>
                      </div>
                    ) : null,
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      {plan.rows.map((r, n) => (
        <div className="tt-line" key={n}>
          <div>
            <strong>
              {r.date} · {r.start}–{r.end} · {r.room}
            </strong>
            <p>{name(r.duty, r, n)}</p>
            <small>
              {r.kind} {r.reason}
            </small>
          </div>
          {update && (
            <div className="rec-actions">
              <button className="secondary" onClick={() => setEdit(n)}>
                Edit
              </button>
              <button
                className="text-action"
                onClick={() => {
                  update({
                    ...plan,
                    rows: plan.rows.filter((_, i) => i !== n),
                  });
                  setEdit(null);
                }}
              >
                Remove
              </button>
            </div>
          )}
        </div>
      ))}
      {update && v.choices.length > 0 && (
        <form
          className="tt-form"
          key={edit ?? "new"}
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            save(Object.fromEntries(new FormData(f)) as Slot);
            f.reset();
          }}
        >
          <h3>{current ? "Edit session" : "Add a session"}</h3>
          <label>
            Teaching duty
            <select name="duty" defaultValue={current?.duty ?? ""} required>
              <option value="">Select an approved duty</option>
              {v.choices.map((c) => (
                <option value={c.key} key={c.key}>
                  {label(c)} · {c.hours} h · {c.size} enrolled
                </option>
              ))}
            </select>
          </label>
          <div className="rec-grid">
            <label>
              Day
              <select name="date" defaultValue={current?.date ?? v.week}>
                {days.map((d, i) => (
                  <option key={d} value={addDays(v.week, i)}>
                    {d} · {addDays(v.week, i)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Start
              <input
                name="start"
                type="time"
                required
                defaultValue={current?.start ?? "09:00"}
              />
            </label>
            <label>
              End
              <input
                name="end"
                type="time"
                required
                defaultValue={current?.end ?? "10:00"}
              />
            </label>
            <label>
              Room
              <select name="room" required defaultValue={current?.room}>
                {rooms.map((room, i) => (
                  <option key={i}>{room}</option>
                ))}
              </select>
            </label>
            <label>
              Session type
              <select name="kind" defaultValue={current?.kind}>
                {kinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Change reason
              <input
                name="reason"
                defaultValue={current?.reason}
                maxLength={200}
              />
            </label>
          </div>
          <div className="rec-actions">
            <button className="secondary">
              <Plus size={16} />
              {current ? "Apply edit" : "Add session"}
            </button>
            {current && (
              <button
                type="button"
                className="text-action"
                onClick={() => setEdit(null)}
              >
                Discard edit
              </button>
            )}
          </div>
        </form>
      )}
    </>
  );
}
export function Settings({
  v,
  plan,
  update,
}: {
  v: Timetable;
  plan: Plan;
  update?: (p: Plan) => void;
}) {
  return (
    <details>
      <summary>Rooms, periods and availability</summary>
      <p>
        Use one line per room with a code, type (classroom, lab or hall) and
        capacity. Gaps between periods are breaks.
      </p>
      <label>
        Rooms
        <textarea
          readOnly={!update}
          rows={3}
          value={plan.rooms}
          onChange={(e) => update?.({ ...plan, rooms: e.target.value })}
        />
      </label>
      <label>
        Teaching periods
        <textarea
          readOnly={!update}
          rows={4}
          value={plan.periods}
          onChange={(e) => update?.({ ...plan, periods: e.target.value })}
        />
      </label>
      <label>
        Daily faculty limit in hours
        <input
          readOnly={!update}
          type="number"
          min=".25"
          max="24"
          step=".25"
          value={plan.limit || ""}
          onChange={(e) => update?.({ ...plan, limit: Number(e.target.value) })}
        />
      </label>
      <label>
        Unavailable rooms or faculty
        <textarea
          readOnly={!update}
          rows={3}
          value={plan.blocks}
          placeholder={
            "Mon 09:00-10:00 room C101\nTue 11:00-12:00 faculty DEMO-FACULTY"
          }
          onChange={(e) => update?.({ ...plan, blocks: e.target.value })}
        />
      </label>
      <p>
        Use blocks for maintenance and shared commitments. Faculty IDs include{" "}
        {v.staff.join(", ") || "no assignments yet"}.
      </p>
      <details>
        <summary>Duty codes for Excel</summary>
        {v.choices.map((c) => (
          <p key={c.key}>
            {label(c)} · {c.key} · {c.dates.join(", ") || "No working days"}
          </p>
        ))}
      </details>
    </details>
  );
}
