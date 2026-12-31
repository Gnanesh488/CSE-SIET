"use client";

import Link from "next/link";
import { useState, useEffect, useRef, useCallback } from "react";
import { ArrowLeft, Download, CalendarDays, RefreshCw, Bookmark, Pin, Sun, Moon, Search, ChartColumn, Clock3, Inbox, SlidersHorizontal, Bell, ChevronRight, BookOpen } from "lucide-react";
import { blank, formats, cadences, type Format, type Spec, type Home, type Workspace, type Snapshot } from "@/shared/reports";
type Body = Record<string, unknown>;
const tabs = ["Dashboard", "Build report", "Schedules", "History"] as const;
type Tab = typeof tabs[number];
const icons = [ChartColumn, SlidersHorizontal, Clock3, Inbox];
const formatName = (f: Format) => f === "zip" ? "All formats · ZIP" : f === "docx" ? "Word" : f === "xlsx" ? "Excel" : f.toUpperCase();
function FormatSelect({
  value,
  set
}: {
  value: Format;
  set: (f: Format) => void;
}) {
  return <select aria-label="File format" value={value} onChange={e => set(e.target.value as Format)}>{formats.map(f => <option key={f} value={f}>{formatName(f)}</option>)}</select>;
}
function Chart({
  report: r,
  filter
}: {
  report: Snapshot;
  filter: (k: string, v: string) => void;
}) {
  const [choice, set] = useState("");
  const field = r.columns.includes(choice) ? choice : r.columns.find(c => ["Status", "Eligibility", "Category", "Section", "Role"].includes(c)) ?? r.columns[0];
  const counts = new Map<string, number>();
  const col = r.columns.indexOf(field);
  for (const row of r.rows) counts.set(row[col], (counts.get(row[col]) ?? 0) + 1);
  const bars = [...counts].filter(([v]) => v && v.length < 160).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (!r.rows.length) return null;
  return <div className="rp-chart"><div className="rp-row"><h3>Rows by</h3><select aria-label="Chart grouping" value={field} onChange={e => set(e.target.value)}>{r.columns.map((c, i) => <option key={i}>{c}</option>)}</select><small>Top eight groups · Select a bar to filter</small></div>
 {bars.map(([k, count]) => <button key={k} title={k} onClick={() => filter(field, "=" + k)}><span>{k}</span><i><b style={{
          width: 100 * count / bars[0][1] + "%"
        }} /></i><strong>{count}</strong></button>)}</div>;
}
function Preview({
  report: r,
  filter
}: {
  report: Snapshot;
  filter: (k: string, v: string) => void;
}) {
  const [page, move] = useState(0);
  return <section className="rp-panel rp-preview"><div className="rp-row"><div className="rp-badge">SIET</div><div><small>{r.heading}</small><h2>{r.title}</h2></div><span className="rp-tag">{r.rows.length} rows</span></div>
 <p>{r.header}</p><small>{r.source} · {r.scope} · {r.generated} IST</small>
 {r.warnings.map(t => <p key={t} className="rp-warn">{t}</p>)}
 {r.rows.length > 0 && <>
 <div className="rp-table"><table><thead><tr>{r.columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead><tbody>{r.rows.map((row, i) => <tr key={i} className={Math.floor(i / 30) === page ? "" : "rp-other"}>{row.map((v, j) => <td key={j}>{v || "—"}</td>)}</tr>)}</tbody></table></div>
 {r.rows.length > 30 && <div className="rp-row rp-hide"><button disabled={!page} onClick={() => move(page - 1)}>Previous</button>Page {page + 1} of {Math.ceil(r.rows.length / 30)}<button disabled={(page + 1) * 30 >= r.rows.length} onClick={() => move(page + 1)}>Next</button></div>}
 <div className="rp-row">{r.totals.map(t => <span key={t} className="rp-tag">{t}</span>)}</div>
 <Chart report={r} filter={filter} /></>}
 <p>{r.footer}</p>{r.signature && <p>Signatory field · {r.signature} ____________________</p>}<small>Synthetic review copy · {r.reference}</small></section>;
}
export default function Centre({
  initial,
  initialTab,
  csrf,
  name,
  role
}: {
  initial: Workspace;
  initialTab: Tab;
  csrf: string;
  name: string;
  role: string;
}) {
  const [data, show] = useState(initial),
    [spec, setSpec] = useState(initial.preview.spec),
    [tab, go] = useState<Tab>(initialTab);
  const [busy, setBusy] = useState(false),
    [pending, wait] = useState(false),
    [notice, say] = useState(""),
    [problem, fail] = useState(""),
    [query, search] = useState("");
  const [batch, selectBatch] = useState<string[]>([]);
  const [format, setFormat] = useState<Format>("pdf"),
    [tick, bump] = useState(0),
    [denied, deny] = useState(false),
    [jobTemplate, choose] = useState("");
  const {
      home: h,
      preview: p
    } = data,
    r = p.report,
    prefs = h.preferences;
  const last = useRef(JSON.stringify([initial.home.tasks, initial.home.schedule, initial.home.runs[0]?.id])),
    seq = useRef(0);
  const send = useCallback(async (body: Body, signal?: AbortSignal) => {
    const res = await fetch("/api/v1/reports", {
      method: "POST",
      cache: "no-store",
      signal,
      headers: {
        "x-csrf-token": csrf,
        "content-type": "application/json"
      },
      body: JSON.stringify(body)
    });
    if (res.status === 403) deny(true);
    if (!res.ok) throw Error((await res.json()).error || "Unable to load report.");
    return res;
  }, [csrf]);
  useEffect(() => {
    const reload = () => {
      if (!document.hidden && navigator.onLine) bump(t => t + 1);
    };
    const clock = setInterval(reload, 30000);
    window.addEventListener("focus", reload);
    window.addEventListener("online", reload);
    return () => {
      clearInterval(clock);
      window.removeEventListener("focus", reload);
      window.removeEventListener("online", reload);
    };
  }, []);
  useEffect(() => {
    // The server supplied this exact preview. An edit creates a new spec,
    // and refreshes or mutations increment tick, including under Strict Mode.
    if (!tick && spec === initial.preview.spec) return;
    const stop = new AbortController(),
      id = ++seq.current;
    const timer = setTimeout(async () => {
      try {
        const value: Workspace = await (await send({
          action: "preview",
          spec
        }, stop.signal)).json();
        if (stop.signal.aborted || id !== seq.current) return;
        show(value);
        fail("");
        const summary = JSON.stringify([value.home.tasks, value.home.schedule, value.home.runs[0]?.id]);
        if (last.current && last.current !== summary && value.home.preferences.alerts && "Notification" in window && Notification.permission === "granted") {
          try {
            new Notification("SIET · Workspace updated", {
              body: "Check your timetable, reports and required actions.",
              tag: "siet-workspace"
            });
          } catch {}
        }
        last.current = summary;
      } catch (e) {
        if (!stop.signal.aborted) fail((e as Error).message);
      } finally {
        if (!stop.signal.aborted) wait(false);
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [spec, send, tick, initial.preview.spec]);
  function change(next: Spec) {
    setSpec({
      ...next
    });
    wait(true);
    say("");
    fail("");
  }
  function edit(update: Partial<Spec>) {
    change({
      ...spec,
      ...update
    });
  }
  function open(next: Spec) {
    change(next);
    go("Build report");
  }
  function filter(k: string, v: string) {
    edit({
      filters: [...spec.filters.filter(t => t[0] !== k), [k, v]]
    });
  }
  async function action(body: Body, message = "Saved") {
    if (busy) return;
    setBusy(true);
    say("");
    try {
      const res = await send(body);
      const filename = res.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1];
      if (filename) {
        const url = URL.createObjectURL(await res.blob()),
          a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
      say(message);
      bump(t => t + 1);
    } catch (e) {
      say((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function pref(update: Partial<Home["preferences"]>) {
    return action({
      action: "preferences",
      ...prefs,
      ...update
    }, "Dashboard updated");
  }
  async function alerts() {
    if (!prefs.alerts && (!("Notification" in window) || (await Notification.requestPermission()) !== "granted")) {
      say("Enable browser notifications in site settings to receive alerts.");
      return;
    }
    await pref({
      alerts: !prefs.alerts
    });
  }
  const match = (value: string) => value.toLowerCase().includes(query.toLowerCase().trim());
  const pinned = prefs.pinned.filter(id => h.sources.some(t => t.id === id));
  const template = h.templates.find(t => t.id === jobTemplate) ?? h.templates[0];
  const source = h.sources.find(t => t.id === spec.source);
  const options = [...new Set(h.sources.map(t => t.group))];
  const disabled = busy || pending || !!problem;
  if (denied) return <main className="rp"><div className="rp-wrap"><h1>Session changed</h1><Link href="/app">Return to workspace</Link></div></main>;
  return <main className={"rp" + (prefs.dark ? " rp-dark" : "")}>
 <header className="rp-top rp-hide"><div className="rp-wrap rp-row"><Link href="/app"><ArrowLeft size={17} /> Workspace</Link><span className="rp-push">{name} · {role}</span><button title="Toggle colour theme" aria-label="Toggle colour theme" disabled={busy} onClick={() => pref({
          dark: !prefs.dark
        })}>{prefs.dark ? <Sun /> : <Moon />}</button></div></header>
 <div className="rp-wrap">
 <div className="rp-heading rp-hide"><div><small>SIET / DEPARTMENT WORKSPACE</small><h1>Reports and automation</h1></div><button onClick={() => {
          bump(t => t + 1);
          say("Refreshing reports");
        }}><RefreshCw size={15} /> Refresh</button></div>
 <nav className="rp-hide">{tabs.map((t, i) => {
          const Icon = icons[i];
          return <button key={t} aria-current={tab === t ? "page" : undefined} onClick={() => {
            go(t);
            say("");
          }}><Icon size={17} />{t}</button>;
        })}</nav>
 <div className="rp-note rp-hide" role="status">{notice || pending && "Updating preview…"}</div>
 {problem && <div role="alert" className="rp-warn">{problem} <button onClick={() => open(blank())}>Reset report</button></div>}
 {tab === "Dashboard" && <>
 <div className="rp-row rp-search"><Search size={18} /><input value={query} onChange={e => search(e.target.value)} placeholder="Search reports, actions and dates" aria-label="Search dashboard" /></div>
 <div className="rp-metrics">{h.metrics.map(t => <button key={t.label} onClick={() => open({
            ...blank(),
            query: t.label
          })}><span>{t.label}</span><strong>{t.value}</strong></button>)}</div>
 <div className="rp-columns"><div>
 <section className="rp-panel"><h2><BookOpen /> Report library</h2><p>Pin up to eight reports for this role.</p>
 {[...h.sources].sort((a, b) => Number(pinned.includes(b.id)) - Number(pinned.includes(a.id))).filter(t => match(t.group + " " + t.title)).map(t => <div key={t.id} className="rp-line"><button className="rp-title" onClick={() => open(blank(t.id))}>{t.title}<small>{t.group}</small></button><button aria-label={"Pin " + t.title} aria-pressed={pinned.includes(t.id)} disabled={busy || !pinned.includes(t.id) && pinned.length >= 8} onClick={() => pref({
                  pinned: pinned.includes(t.id) ? pinned.filter(id => id !== t.id) : [t.id, ...pinned]
                })}><Pin size={16} /></button></div>)}
 </section></div>
 <div>
 <section className="rp-panel"><h2><Bell /> Action centre</h2>
 {h.tasks.length === 0 && <p>No pending reminders.</p>}
 {h.tasks.filter(t => match(t.label)).map((t, i) => <Link key={i} className="rp-line" href={t.path} onClick={e => {
                if (t.path.startsWith("#")) {
                  e.preventDefault();
                  go("Schedules");
                }
              }}><span>{t.label}</span><b>{t.count}</b><ChevronRight size={16} /></Link>)}
 <label className="rp-check"><input type="checkbox" checked={prefs.alerts} onChange={alerts} />Browser alerts while this page is open</label>
 <label className="rp-check"><input type="checkbox" checked={prefs.quiet} onChange={() => pref({
                  quiet: !prefs.quiet
                })} />Hide optional calendar reminders</label>
 </section>
 <section className="rp-panel"><h2><CalendarDays /> Today · {h.today}</h2>
 {!h.schedule.length && <p>No classes on the current schedule.</p>}
 {h.schedule.filter(t => match(t.title)).map((t, i) => <div className="rp-line" key={i}><b>{t.time}</b><span>{t.title} · {t.room}</span></div>)}
 {!prefs.quiet && <><h3>Upcoming dates</h3>{h.dates.filter(d => match(d.title + " " + d.kind)).map((d, i) => <div className="rp-line" key={i}><small>{d.when.replace("T", " ")}</small><span>{d.title}</span></div>)}</>}
 {h.dates.length > 0 && <button disabled={busy} onClick={() => action({
                action: "calendar"
              }, "Calendar downloaded")}><Download size={15} /> Calendar · ICS</button>}
 </section>
 <section className="rp-panel"><h2><Inbox /> Latest reports</h2>
 {h.runs.length === 0 && <p>Generated and scheduled reports will appear here.</p>}
 {h.runs.slice(0, 4).map(t => <button key={t.id} className="rp-line" onClick={() => go("History")}>{t.title}<small>{t.at}</small></button>)}
 </section></div></div></>}
 {tab === "Build report" && <div className="rp-build">
 <section className="rp-panel rp-hide"><h2>Report settings</h2>
 <label>Source<select value={spec.source} onChange={e => open(blank(e.target.value))}>{options.map(g => <optgroup key={g} label={g}>{h.sources.filter(t => t.group === g).map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>)}</select></label>
 {h.templates.length > 0 && <label>Load template<select value="" onChange={e => {
              const t = h.templates.find(x => x.id === e.target.value);
              if (t) open(t.spec);
            }}><option value="">Select a saved version</option>{h.templates.map(t => <option key={t.id} value={t.id}>{t.spec.title} · v{t.version}</option>)}</select></label>}
 <label>Report title<input placeholder={source?.title} maxLength={90} value={spec.title} onChange={e => edit({
              title: e.target.value
            })} /></label>
 <label>Search all fields<input value={spec.query} onChange={e => edit({
              query: e.target.value
            })} /></label>
 {p.dateField && <><label>{p.dateField} range<select value={spec.period} onChange={e => edit({
                period: e.target.value as Spec["period"],
                from: "",
                to: ""
              })}>{["Custom", "Today", "7 days", "30 days"].map(t => <option key={t}>{t}</option>)}</select></label>
 {spec.period === "Custom" && <div className="rp-pair">{(["from", "to"] as const).map(k => <label key={k}>{k === "from" ? "From" : "To"}<input type="date" value={spec[k]} onChange={e => edit({
                  [k]: e.target.value
                })} /></label>)}</div>}</>}
 {p.fields.length > 0 && <>
 <label>Filter by field<select value="" onChange={e => {
                if (e.target.value) filter(e.target.value, "");
              }}><option value="">Add a filter</option>{p.fields.map((c, i) => <option key={i}>{c}</option>)}</select></label>
 {spec.filters.map(([k, v]) => <label key={k}>{k} · use = for exact match<span className="rp-row"><input value={v} onChange={e => filter(k, e.target.value)} /><button aria-label={"Remove " + k} onClick={() => edit({
                  filters: spec.filters.filter(t => t[0] !== k)
                })}>×</button></span></label>)}
 <details><summary>Columns · {spec.columns.length || p.fields.length}</summary>{p.fields.map((c, i) => <label key={i} className="rp-check"><input type="checkbox" checked={!spec.columns.length || spec.columns.includes(c)} disabled={spec.columns.length === 1 && spec.columns.includes(c)} onChange={e => edit({
                  columns: p.fields.filter(t => t === c ? e.target.checked : !spec.columns.length || spec.columns.includes(t))
                })} />{c}</label>)}<button onClick={() => edit({
                columns: []
              })}>All columns</button></details></>}
 <details><summary>Letterhead and notes</summary><label>Header<input value={spec.header} maxLength={160} onChange={e => edit({
                header: e.target.value
              })} /></label><label>Footer<input value={spec.footer} maxLength={160} onChange={e => edit({
                footer: e.target.value
              })} /></label>
 {h.canSign && <label className="rp-check"><input type="checkbox" checked={spec.signature} onChange={e => edit({
                signature: e.target.checked
              })} />Include authorized signatory field</label>}</details>
 <div className="rp-row"><button onClick={() => open(blank(spec.source))}>Clear</button><button disabled={disabled || spec.title.trim().length < 2} onClick={() => action({
              action: "save",
              spec,
              reference: r.reference
            }, "Template version saved")}><Bookmark size={15} /> Save version</button></div>
 <small>Use the same title to save a new version.</small>
 </section><div className="rp-output">
 <div className="rp-row rp-hide"><FormatSelect value={format} set={setFormat} /><button className="rp-primary" disabled={disabled || !r.rows.length} onClick={() => action({
              action: "generate",
              spec,
              reference: r.reference,
              format
            }, "Report generated")}><Download size={16} /> Generate</button><button disabled={disabled || !r.rows.length} onClick={() => window.print()}>Print</button></div>
 {!problem && <Preview key={r.reference} report={r} filter={filter} />}
 </div></div>}
 {tab === "Schedules" && <>
 <section className="rp-panel"><h2>Schedule a report</h2>
 <p>Deliver a snapshot to the selected inbox in the recipient’s own role. The local server checks due reports every minute in IST.</p>
 {template ? <form onSubmit={e => {
            e.preventDefault();
            const b = Object.fromEntries(new FormData(e.currentTarget));
            action({
              action: "schedule",
              template: template.id,
              format,
              ...b
            }, "Schedule recorded");
          }}>
 <div className="rp-form"><label>Template version<select value={template.id} onChange={e => choose(e.target.value)}>{h.templates.map(t => <option key={t.id} value={t.id}>{t.spec.title} · v{t.version}</option>)}</select></label>
 <label>First run<input type="date" name="start" defaultValue={h.today} min={h.today} required /></label>
 <label>Repeat<select name="cadence">{cadences.map(c => <option key={c} value={c}>{c === "Semester" ? "Every six months" : c}</option>)}</select></label>
 <label>Deliver to<select name="recipient"><option value={h.identity}>My inbox</option>{h.recipients.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}</select></label>
 <label>Default download<FormatSelect value={format} set={setFormat} /></label></div>
 <button className="rp-primary" disabled={busy}>Create schedule</button></form> : <button onClick={() => go("Build report")}>Save a named template first</button>}
 {h.canConfigure && <label className="rp-check"><input type="checkbox" checked={h.chain} onChange={() => action({
              action: "policy",
              chain: !h.chain
            }, "Review policy updated")} />Require independent coordinator review for new HOD distributions</label>}
 </section>
 {h.reviews.map(t => <form key={t.id} className="rp-panel" onSubmit={e => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          action({
            action: "review",
            id: t.id,
            approve: form.get("decision") === "Approve",
            reason: form.get("reason")
          }, "Review saved");
        }}><h3>{t.stage} · {t.title}</h3><p>{t.source} · {t.cadence} · {t.audience}</p><label>Decision<select name="decision"><option>Return</option><option>Approve</option></select></label><label>Review reason<input name="reason" minLength={3} maxLength={200} required /></label><button disabled={busy}>Submit review</button></form>)}
 <section className="rp-panel"><h2>Scheduled deliveries</h2>
 {!h.jobs.length && <p>No schedules for this role.</p>}
 {h.jobs.map(t => <div className="rp-line" key={t.id}><div><b>{t.title} · v{t.version}</b><small>{t.audience} · {t.cadence} · {formatName(t.format)} {t.next && "· " + t.next}</small>{t.error && <p className="rp-warn">{t.error}</p>}</div><span className="rp-tag">{t.status}</span>
 {["Retrying", "Failed"].includes(t.status) && <button disabled={busy} onClick={() => action({
              action: "retry",
              id: t.id
            }, "Retry requested")}>Retry</button>}
 {!["Completed", "Stopped", "Returned"].includes(t.status) && <button disabled={busy} onClick={() => action({
              action: "stop",
              id: t.id
            }, "Schedule stopped")}>Stop</button>}</div>)}</section>
 </>}
 {tab === "History" && <section className="rp-panel"><div className="rp-row"><h2>Generation history</h2><FormatSelect value={format} set={setFormat} /></div><p>Download an earlier snapshot in the selected format. Your current access is checked again.</p>
 {h.templates.length > 0 && <details><summary>Bulk generation from saved templates</summary>
 <p>Select up to ten template versions. The batch uses the current records and the file format above.</p>
 {h.templates.map(t => <label className="rp-check" key={t.id}><input type="checkbox" checked={batch.includes(t.id)} disabled={!batch.includes(t.id) && batch.length >= 10} onChange={e => selectBatch(e.target.checked ? [...batch, t.id] : batch.filter(id => id !== t.id))} />{t.spec.title} · v{t.version}</label>)}
 <button className="rp-primary" disabled={busy || !batch.length} onClick={() => action({
            action: "bulk",
            ids: batch,
            format
          }, "Batch generated")}>Generate batch · {batch.length}</button></details>}
 {!h.runs.length && <p>No reports yet.</p>}
 {h.runs.map(t => <div key={t.id} className="rp-line"><div><h3>{t.title} · {t.version}</h3><small>{t.at} IST · {t.origin} · {t.source}</small><small>{t.reference} · {t.count} rows · {formatName(t.format)}</small>{t.warnings.map(w => <p className="rp-warn" key={w}>{w}</p>)}</div><button disabled={busy} onClick={() => action({
            action: "regenerate",
            id: t.id,
            format
          }, "Snapshot downloaded")}><Download size={16} /> Regenerate</button></div>)}</section>}
 </div></main>;
}
