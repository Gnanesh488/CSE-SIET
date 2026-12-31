import { useState } from "react";
import { ClipboardCheck, ArrowRight } from "lucide-react";
import type { CourseworkItem, Form } from "@/shared/campus";

export function Coursework({
  items, student, forms, busy, open, find,
}: {
  items: CourseworkItem[];
  student: boolean;
  forms: Form[];
  busy: boolean;
  open: (form: Form) => void;
  find: (title: string) => void;
}) {
  const [filter, select] = useState("All");
  const filters = student
    ? ["All", "To submit", "Submitted", "Missing"]
    : ["All", "To evaluate", "Review needed", "Missing"];
  function matches(item: CourseworkItem, value: string) {
    switch (value) {
      case "To submit": return item.status === "Not submitted";
      case "Submitted": return !!item.submitted;
      case "To evaluate": return !!item.waiting;
      case "Review needed": return !!item.review;
      case "Missing": return item.status === "Missing" ||
        (item.expected > item.submitted && item.closed);
      default: return true;
    }
  }
  const sorted = items.slice().sort((a, b) => a.due.localeCompare(b.due));
  const visible = sorted.filter((item) => matches(item, filter));
  return (
    <section className="coursework" aria-label="Assignment overview">
      <div className="coursework-title">
        <h2><ClipboardCheck size={19} />Assignment overview</h2>
        <a href="/app/assessments">Internal assessments <ArrowRight size={15} /></a>
      </div>
      <div className="coursework-filters" role="group" aria-label="Filter assignments">
        {filters.map((key) => (
          <button key={key} aria-pressed={filter === key} onClick={() => select(key)}>
            {key} <span>{items.filter((item) => matches(item, key)).length}</span>
          </button>
        ))}
      </div>
      <p className="coursework-count" role="status">{visible.length
        ? "Showing " + visible.length + " of " + items.length + " assignments · Deadlines in IST"
        : "No assignments match this filter."}</p>
      <ul>
        {visible.map((item) => {
          const action = (name: string) => forms.find((f) => f.id === name + ":" + item.id);
          const form = student ? action("submit") : action("confirmIA") ?? action("grade");
          return (
            <li key={item.id}>
              <div>
                <strong>{item.title}</strong>
                <p>{item.course}</p>
                <p>Due {item.due.replace("T", " ")}{item.linked ? " · Linked to IA" : ""}</p>
              </div>
              <div>
                <strong className="coursework-status">{item.status}</strong>
                {student ? (
                  <p>{item.mark === undefined ? "No mark yet"
                    : Number.isFinite(Number(item.mark)) ? item.mark + " / " + item.max : item.mark}
                    {item.stage && item.mark !== undefined &&
                      (item.stage === "Published" ? " · Published" : " · Provisional")}
                  </p>
                ) : (
                  <>
                    <p>{item.submitted} of {item.expected} submitted · {item.evaluated} scored</p>
                    <p>{item.waiting} to evaluate · {item.review} to review</p>
                  </>
                )}
              </div>
              <div className="coursework-actions">
                {form && <button disabled={busy} onClick={() => open(form)}>
                  {student ? item.submitted ? "Revise submission" : "Start submission"
                    : form.id.startsWith("confirmIA:") ? "Review IA feedback" : "Grade work"}
                </button>}
                <button disabled={busy} onClick={() => find(item.title)}>Show records</button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
