import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, BookOpen, ChevronDown } from "lucide-react";
import { getStore, sessionToken } from "@/server/auth/runtime";
import "./progress.css";

export const dynamic = "force-dynamic";

export default async function SemesterRecord() {
  const store = await getStore(), token = await sessionToken();
  const session = store?.read(token);
  if (!store || !session) redirect("/login");
  const record = store.studentStatement(token, session.csrf);
  if (!record) redirect("/app");

  return <main className="semester-record">
    <header>
      <Link href="/app" prefetch={false}><ArrowLeft size={17} aria-hidden /> Workspace</Link>
      <span>SIET · CSE</span>
    </header>
    <h1>My semester record</h1>
    <p>{session.name} · {session.identifier} · {record.today} IST</p>
    <p className="sr-note">Synthetic records for review only. Reopen this page for updated marks.</p>
    {!record.terms.length && <p>No subject enrolments are available yet.</p>}
    {record.terms.length > 1 && <nav aria-label="Jump to semester">
      {record.terms.map((t,i) => <a key={i} href={"#semester-"+i}>{t.scheme} · Sem {t.semester}</a>)}
    </nav>}
    {record.terms.map((t,i) => <section key={i} id={"semester-"+i}>
      <h2>Semester {t.semester} <span>{t.scheme}</span></h2>
      <dl className="sr-totals">
        <div><dt>SGPA</dt><dd>{t.sgpa}</dd></div>
        <div><dt>CGPA</dt><dd>{t.cgpa}</dd></div>
        <div><dt>Semester credits counted</dt><dd>{t.credits}</dd></div>
        <div><dt>Cumulative credits counted</dt><dd>{t.cumulativeCredits}</dd></div>
      </dl>
      <p><strong>Backlogs through this semester</strong> · {t.backlogs.join(", ") || "None recorded"}</p>
      {!!t.pending.length && <p className="sr-flag">Awaiting results · {t.pending.join(", ")}</p>}
      {!!t.exclusions.length && <p>Approved GPA exclusions · {t.exclusions.join(", ")}</p>}
      {!t.subjects.length ? <p>Repeat attempts are listed under the original subject semester.</p>
        : <p className="sr-caption">Open a subject for attendance and assessments. The result shown follows the scheme’s repeat rules and can include later attempts.</p>}
      {t.subjects.map((subject,j) => <details key={j}>
        <summary>
          <span><b>{subject.code}</b> {subject.offers[0]?.name}</span>
          <span className={subject.result?.outcome === "Fail" ? "sr-flag" : ""}>
            {subject.result ? subject.result.grade + " · " + subject.result.outcome :
              subject.excluded ? "GPA exclusion" : "Result pending"}
          </span>
          <ChevronDown size={18} aria-hidden />
        </summary>
        <div className="sr-body">
          {subject.result && <div className="sr-result">
            <h3>Published result · {subject.result.attempt} · Semester {subject.result.semester}</h3>
            <p>IA {subject.result.ia} · SEE {subject.result.see} · Grade points {subject.result.points} · Credits {subject.result.credits}</p>
          </div>}
          {subject.offers.map(({year,section,attendance:a,internal:ia},k) => <article key={k}>
            <h3><BookOpen size={16} aria-hidden />{year} · Section {section}</h3>
            <div className="sr-columns">
              <div>
                <h4>Attendance</h4>
                {a ? <>
                  <p>Actual · {a.attended}/{a.total} periods · {a.actual}</p>
                  <p>Adjusted · {a.adjusted}/{a.total} periods · {a.percent}</p>
                  <p className={a.status === "Shortage" ? "sr-flag" : ""}>{a.status} · {a.comparison} {a.threshold}%</p>
                  {a.status === "Shortage" && <p>{a.needed === null ? "The threshold cannot be reached with additional periods." :
                    "Consecutive periods needed to qualify · " + a.needed}</p>}
                  {!!a.missing && <p>Periods awaiting entry · {a.missing}</p>}
                </> : <p>No classes recorded.</p>}
              </div>
              <div>
                <h4>Internal assessment</h4>
                <p>{ia.score !== undefined && <><strong>{ia.score}/{ia.maximum}</strong> · </>}{ia.stage}</p>
                <dl>{ia.components.map((m,l) => <div key={l}>
                  <dt>{m.name} · {m.stage}</dt><dd>{m.value} / {m.maximum}</dd>
                </div>)}</dl>
              </div>
            </div>
          </article>)}
        </div>
      </details>)}
    </section>)}
  </main>;
}
