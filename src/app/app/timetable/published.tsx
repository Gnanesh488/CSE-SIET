"use client";
import { useState } from "react";
import { days, addDays, type Timetable, type Lesson } from "@/shared/timetable";
import { Printer, Download } from "lucide-react";
const filters = ["section", "teacher", "room", "lab"] as const;
export function Published({ v }: { v: Timetable }) {
  const [day, pick] = useState(""),
    [filter, set] = useState<Record<string, string>>({});
  const match = (x: Lesson) =>
    filters.every((k) => !filter[k] || filter[k] === x[k]);
  const lessons = v.lessons
    .filter(match)
    .sort((a, b) => a.start.localeCompare(b.start));
  return (
    <>
      <section className="rec-card tt-filters">
        <div className="rec-heading">
          <h2>
            {v.published
              ? "Published · v" + v.published
              : "Awaiting publication"}
          </h2>
          {v.published > 0 && (
            <div className="rec-actions">
              <button className="secondary" onClick={() => window.print()}>
                <Printer size={16} />
                Print / PDF
              </button>
              <a
                className="secondary"
                href={"/api/v1/timetable?week=" + v.week + "&xlsx=week"}
              >
                <Download size={16} />
                Week in Excel
              </a>
            </div>
          )}
        </div>
        <div className="tt-filter">
          <label>
            View
            <select value={day} onChange={(e) => pick(e.target.value)}>
              <option value="">Full week</option>
              {days.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          {filters.map((k) => (
            <label key={k}>
              {k === "teacher"
                ? "Faculty"
                : k === "lab"
                  ? "Lab batch"
                  : k === "section"
                    ? "Batch / semester / section"
                    : "Room"}
              <select
                value={filter[k] ?? ""}
                onChange={(e) => set({ ...filter, [k]: e.target.value })}
              >
                <option value="">All</option>
                {[...new Set(v.lessons.map((x) => x[k]).filter(Boolean))]
                  .sort()
                  .map((t) => (
                    <option key={t}>{t}</option>
                  ))}
              </select>
            </label>
          ))}
        </div>
      </section>
      {!v.published ? (
        <div className="rec-card rec-empty">
          No approved timetable for this week.
        </div>
      ) : (
        days.map((d, i) => {
          const date = addDays(v.week, i),
            items = lessons.filter((l) => l.date === date);
          if (day && day !== d) return null;
          return (
            <section key={date} className="tt-day">
              <h2>
                {d}{" "}
                <small>
                  {date}
                  {v.today === date ? " · Today" : ""}
                </small>
              </h2>
              {!items.length ? (
                <p className="muted">No matching sessions</p>
              ) : (
                items.map((l, n) => (
                  <div className={"tt-lesson " + l.kind} key={n}>
                    <strong>
                      {l.start}–{l.end}
                    </strong>
                    <div>
                      <strong>{l.title}</strong>
                      <small>
                        {l.section} · {l.part} {l.lab}
                      </small>
                    </div>
                    <div>
                      {l.teacher}
                      <small>{l.room}</small>
                    </div>
                    <span className="rec-status">{l.kind}</span>
                  </div>
                ))
              )}
            </section>
          );
        })
      )}
    </>
  );
}
