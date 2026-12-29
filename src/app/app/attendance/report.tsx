import { useState } from "react";
import { all, reports, type AttendanceView } from "@/shared/attendance";
import { addDays, monday } from "@/shared/timetable";
export default function Report({ v }: { v: AttendanceView }) {
  const [f, set] = useState(all);
  const { summary, absences } = reports(v, f);
  const today = new Date(v.now + 19800000).toISOString().slice(0, 10),
    mon = monday(today);
  const options = Array.from(
    new Map(v.sheets.map((s) => [s.offer, s])).values(),
  );
  const students = Array.from(
    new Map(
      v.sheets.flatMap((s) => s.roster.map((p) => [p.id, p] as const)),
    ).values(),
  );
  return (
    <section className="rec-card">
      <h2>Attendance report</h2>
      <div className="rec-actions no-print">
        {[
          ["Today", today, today],
          ["Week", mon, addDays(mon, 6)],
          [
            "Month",
            today.slice(0, 8) + "01",
            addDays(
              new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7), 1))
                .toISOString()
                .slice(0, 10),
              -1,
            ),
          ],
          ["All dates", "", ""],
        ].map(([label, from, to]) => (
          <button
            className="secondary"
            key={label}
            onClick={() => set({ ...f, from, to })}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="rec-grid">
        <label>
          From
          <input
            type="date"
            value={f.from}
            max={f.to}
            onChange={(e) => set({ ...f, from: e.target.value })}
          />
        </label>
        <label>
          Through
          <input
            type="date"
            value={f.to}
            min={f.from}
            onChange={(e) => set({ ...f, to: e.target.value })}
          />
        </label>
        <label>
          Subject and class
          <select
            value={f.offer}
            onChange={(e) => set({ ...f, offer: e.target.value })}
          >
            <option value="">All subjects</option>
            {options.map((s) => (
              <option value={s.offer} key={s.offer}>
                {s.title} · {s.section}
              </option>
            ))}
          </select>
        </label>
        {v.mode !== "student" && (
          <label>
            Student
            <select
              value={f.student}
              onChange={(e) => set({ ...f, student: e.target.value })}
            >
              <option value="">All students</option>
              {students.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.usn} · {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {f.from && f.to && f.from > f.to ? (
        <p role="alert">Choose an increasing date range.</p>
      ) : (
        <>
          <div className="rec-actions no-print">
            <a
              className="secondary"
              href={"/api/v1/attendance?xlsx=1&" + new URLSearchParams(f)}
            >
              Download Excel
            </a>
            <button className="secondary" onClick={() => window.print()}>
              Print / Save PDF
            </button>
          </div>
          <p>
            Actual attendance for visible periods only. Unmarked periods are
            excluded. Estimates use upcoming published periods in this range.
            Leave and OD never add presence automatically.
          </p>
          <h3>
            {summary.filter((x) => x.status === "Shortage").length} below
            threshold · {summary.length} student–subject records
          </h3>
          <div className="rec-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Student / subject",
                    "Conducted",
                    "Present",
                    "Absent",
                    "Actual",
                    "Eligibility estimate",
                    "Threshold",
                    "Unmarked",
                    "Upcoming",
                    "Need in a row",
                    "Can miss",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {summary.map((x) => (
                  <tr key={x.sheet.offer + x.student.id}>
                    <td>
                      {x.student.usn} · {x.student.name}
                      <br />
                      {x.sheet.title}
                      <br />
                      {x.sheet.section}
                    </td>
                    <td>{x.total}</td>
                    <td>{x.present}</td>
                    <td>{x.total - x.present}</td>
                    <td>
                      <strong>{x.actual}</strong>
                    </td>
                    <td>
                      {x.sheet.adjustment !== "Actual only" && (
                        <>Adjusted {x.percent}</>
                      )}
                      <br />
                      {x.status}
                    </td>
                    <td>
                      {x.sheet.comparison} {x.sheet.threshold}%
                    </td>
                    <td>{x.missing}</td>
                    <td>{x.future}</td>
                    <td>{x.needed ?? "Unattainable"}</td>
                    <td>
                      {x.allowable ?? "—"}
                      <br />
                      {x.projection}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>Absent periods · {absences.length}</h3>
          <div className="rec-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Day",
                    "Period",
                    "Subject",
                    "Section",
                    "Batch",
                    "USN",
                    "Name",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {absences.map((row, i) => (
                  <tr key={i}>
                    {row.map((x, j) => (
                      <td key={j}>{x}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
