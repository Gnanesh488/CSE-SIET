"use client";
import { Coursework } from "./coursework";
import { OfflineNotes } from "./offline-notes";
import { vault, onClear, type DiaryNote } from "../attendance/vault";
import { useState, useRef, useEffect, type FormEvent } from "react";
import {
  Target, LibraryBig, BookUser, ListChecks, GraduationCap,ArrowLeft,
  ShieldCheck,
  BriefcaseBusiness,
  FolderKanban,
  HeartHandshake,
  Megaphone,
  ClipboardList,
  Landmark,
  FolderOpen,
  Monitor,
  Presentation,
  CalendarRange,
  Trophy,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  FileDown,
  MessagesSquare,
  Printer,
  RefreshCw,
  Search,
  UsersRound,
  CalendarClock,
  ChevronRight,
  X,
} from "lucide-react";
import { verifiedEvidence,type Screen, modules, type Area, type Form } from "@/shared/campus";
const icons = {
  outcomes:Target,nba:LibraryBig,naac:BookUser,development:GraduationCap,audits:ListChecks,notices: Megaphone,
  tasks: ClipboardList,
  budget: Landmark,
  documents: FolderOpen,
  inventory: Monitor,
  meetings: Presentation,
  calendar: CalendarRange,
  mentoring: HeartHandshake,
  grievances: ShieldCheck,
  projects: FolderKanban,
  careers: BriefcaseBusiness,
  activities: Trophy,
  exams: ClipboardCheck,
  workload: UsersRound,
  learning: BookOpen,
  diary: CalendarDays,
  leave: CalendarClock,
  parents: MessagesSquare,
};
const api = "/api/v1/campus";
async function encode(file: File) {
  if (file.size > 524288 || !file.size)
    throw Error("Choose a nonempty file up to 512 KiB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
export default function Desk({
  initial,
  csrf,
  name,
  role,
}: {
  initial: Screen;
  csrf: string;
  name: string;
  role: string;
}) {
  const [v, set] = useState(initial),
    [chosen, choose] = useState<Form>(),
    [busy, wait] = useState(false),
    [notice, say] = useState(""),
    [query, search] = useState(""),
    [bad, error] = useState(false),
    [expired, deny] = useState(false);
  const [preview, show] = useState<{
    name: string;
    body: string;
    image: boolean;
  }>();
  const viewer = useRef<HTMLDialogElement>(null);
  const [secret, setSecret] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState<DiaryNote>();
  useEffect(() => onClear(() => {
    dialog.current?.close();
    deny(true);
  }), []);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => dialog.current?.close(), Math.max(0,note.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [note]);
  const headers = { "x-csrf-token": csrf, "content-type": "application/json" };
  const url = (area: Area, date: string) =>
    api + "?" + new URLSearchParams({ area, date });
  const moduleSearch = useRef<HTMLInputElement>(null);
  const lower = query.toLowerCase().trim();
  const match = (s: string) => s.toLowerCase().includes(lower);
  const groups = Map.groupBy(
    v.forms.filter((f) => match(f.group + " " + f.title)),
    (f) => f.group,
  );
  useEffect(() => {
    if (chosen) dialog.current?.showModal();
  }, [chosen]);
  useEffect(() => {
    const check = async () => {
      try {
        const r = await fetch("/api/v1/auth/session", { cache: "no-store" });
        if (!r.ok || (await r.json()).csrf !== csrf) {
          viewer.current?.close();
          dialog.current?.close();
          deny(true);
        }
      } catch {
        say("Offline. Reconnect before submitting.");
      }
    };
    const timer = setInterval(check, 60000);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [csrf]);
  async function get(path: string, data?: unknown) {
    const r = await fetch(path, {
      method: data ? "POST" : "GET",
      headers,
      cache: "no-store",
      body: data ? JSON.stringify(data) : undefined,
    });
    if (r.status === 403) {
      dialog.current?.close();
      deny(true);
    }
    if (!r.ok) throw Error((await r.json()).error ?? "Refresh and try again.");
    return r;
  }
  async function run(work: () => Promise<void>) {
    if (busy) return;
    wait(true);
    say("");
    error(false);
    try {
      await work();
    } catch (e) {
      error(true);
      say(e instanceof Error ? e.message : "Please retry.");
    } finally {
      wait(false);
    }
  }
  function refresh(area = v.area, date = v.date) {
    if (!date) return;
    void run(async () => {
      set(await (await get(url(area, date))).json());
      search("");
      history.replaceState(null, "", "?area=" + area);
    });
  }
  function previewFile(id: string, name: string) {
    void run(async () => {
      const response = await get(
        url(v.area, v.date) + "&file=" + encodeURIComponent(id),
      );
      if (name.toLowerCase().endsWith(".txt"))
        show({ name, body: await response.text(), image: false });
      else {
        const reader = new FileReader();
        reader.onload = () => {
          show({ name, body: String(reader.result), image: true });
        };
        reader.readAsDataURL(
          new Blob([await response.arrayBuffer()], {
            type: name.toLowerCase().endsWith(".png")
              ? "image/png"
              : "image/jpeg",
          }),
        );
      }
      viewer.current?.showModal();
    });
  }
  function download(file: string, params: string) {
    void run(async () => {
      const r = await get(url(v.area, v.date) + params),
        blob = await r.blob();
      const href = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.download =
        r.headers
          .get("Content-Disposition")
          ?.match(/filename="([a-zA-Z0-9_. -]+)"/)?.[1] ?? file;
      a.href = href;
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 30000);
    });
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!chosen) return;
    const data = new FormData(e.currentTarget);
    const values = Object.fromEntries(
      [...data.entries()].filter(([, s]) => typeof s === "string"),
    );
    for (const field of chosen.fields)
      if (field.type === "multiple")
        values[field.key] = data.getAll(field.key).join(",");
    const attachments = data
      .getAll("files")
      .filter((f): f is File => f instanceof File && !!f.name);
    void run(async () => {
      if (note && note.expires <= Date.now()) throw Error("The local diary draft has expired.");
      if (attachments.length > 3) throw Error("Attach up to three files.");
      const files = await Promise.all(
        attachments.map(async (f) => ({
          name: f.name,
          bytes: await encode(f),
        })),
      );
      const r = await get(api, {
        area: v.area,
        version: v.version,
        date: v.date,
        command: chosen.id,
        key: crypto.randomUUID(),
        values,
        files,
      });
      const updated = await r.json();
      let cleanupFailed = false;
      if (note && chosen.id.startsWith("diary:") && values.slot === note.slot) {
        try { await vault(csrf, 0).discardNote(note.id); }
        catch { cleanupFailed = true; }
      }
      set(updated);
      dialog.current?.close();
      choose(undefined);
      say(
        chosen.id === "track"
          ? "Tracking result available below"
          : chosen.title + " · Saved" + (cleanupFailed ? ". Discard the local draft before continuing." : ""),
      );
      setSecret("");
      search("");
    });
  }
  const status = (
    <p className={bad ? "camp-error" : "camp-note"} role="status">
      {busy ? "Working…" : notice}
    </p>
  );
  if (expired)
    return (
      <main className="camp">
        <a href="/app">Session or permissions changed. Return to workspace.</a>
      </main>
    );
  return (
    <main className="camp">
      <header>
        <a href="/app">
          <ArrowLeft size={17} />
          Workspace
        </a>
        <strong>
          SIET <span>/</span> Academic services
        </strong>
        <span>
          {name} · {role}
        </span>
      </header>
      <div className="camp-layout">
        <nav aria-label="Academic services">
          {v.areas.map((area) => {
            const Icon = icons[area];
            return (
              <button
                key={area}
                disabled={busy}
                aria-current={v.area === area ? "page" : undefined}
                onClick={() => refresh(area)}
              >
                <Icon size={19} />
                {modules[area]}
              </button>
            );
          })}
        </nav>
        <section className="camp-main">
          <div className="camp-tools">
            <div>
              <small>COMPUTER SCIENCE &amp; ENGINEERING</small>
              <h1>{modules[v.area]}</h1>
            </div>
            <div className="camp-buttons">
              {["workload", "leave", "calendar"].includes(v.area) && (
                <input
                  type="date"
                  aria-label="Report date"
                  value={v.date}
                  onChange={(e) => refresh(v.area, e.target.value)}
                />
              )}
              <button disabled={busy} onClick={() => refresh()}>
                <RefreshCw size={16} />
                Refresh
              </button>
              {["nba","naac","audits","development"].includes(v.area)&&v.tables.some(t=>t.links.some((l,i)=>l.length>0&&verifiedEvidence(t,i)))&&<button disabled={busy} onClick={()=>download(v.area+"-evidence.zip","&bundle=1")}><FileDown size={16}/>Evidence ZIP</button>}
              {v.tables.length > 0 && v.area !== "grievances" && (
                <>
                  <button
                    disabled={busy}
                    onClick={() => download(v.area + ".xlsx", "&xlsx=1")}
                  >
                    <FileDown size={16} />
                    Excel · all
                  </button>
                  <button onClick={() => window.print()}>
                    <Printer size={16} />
                    Print / PDF
                  </button>
                </>
              )}
            </div>
          </div>
          {v.metrics&&v.metrics.length>0&&<dl className="quality-stats">{v.metrics.map(m=><div key={m.label}><dt>{m.label}</dt><dd>{m.value}</dd></div>)}</dl>}
          {role === "faculty" && v.area === "diary" && (
            <OfflineNotes csrf={csrf} forms={v.forms} review={(form, draft) => {
              setNote(draft);
              choose({ ...form, fields:form.fields.map(f => {
                if (f.key === "slot") return { ...f, initial:draft.slot,
                  options:f.options?.filter(([slot]) => slot === draft.slot) };
                if (f.key === "notes" || f.key === "hours") return { ...f, initial:draft[f.key] };
                return f;
              }) });
            }} />
          )}
          {v.area === "leave" && (role === "hod" || role === "faculty") && (
            <p className="camp-info">
              <a href="/app/attendance?tab=requests">Open pending attendance requests</a>
            </p>
          )}
          {v.area === "learning" && !!v.coursework?.length && (
            <Coursework items={v.coursework} student={role === "student"} forms={v.forms}
              busy={busy} open={(form) => { choose(form); say(""); error(false); }}
              find={(title) => {
                search(title);
                moduleSearch.current?.focus();
                moduleSearch.current?.scrollIntoView({ block: "center" });
              }}
            />
          )}
          {v.tips.map((t) => (
            <p className="camp-info" key={t}>
              {t}
            </p>
          ))}
          <div className="camp-search">
            <Search size={18} />
            <input
              type="search"
              ref={moduleSearch}
              aria-label="Search this module"
              placeholder="Search courses, people or actions"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {query && <button onClick={() => search("")}>Clear search</button>}
          </div>
          {!chosen && status}
          {groups.size > 0 && (
            <aside>
              <h2>Actions</h2>
              {[...groups].map(([group, forms]) => (
                <details key={group} open={groups.size <= 2 || !!query}>
                  <summary>
                    {group}
                    <span>{forms.length}</span>
                  </summary>
                  <div>
                    {forms.map((f) => (
                      <button
                        disabled={busy}
                        key={f.id}
                        onClick={() => {
                          if (f.id === "anonymous")
                            setSecret(
                              crypto.randomUUID().replaceAll("-", "") +
                                crypto.randomUUID().replaceAll("-", ""),
                            );
                          choose(f);
                          say("");
                          error(false);
                        }}
                      >
                        {f.title}
                        <ChevronRight size={15} />
                      </button>
                    ))}
                  </div>
                </details>
              ))}
            </aside>
          )}
          {v.tables.map((t) => {
            const rows = t.rows
              .map((r, i) => ({ r, links: t.links[i] }))
              .filter(({ r }) => match(t.title + " " + r.join(" ")));
            const hasFiles = rows.some((r) => r.links.length);
            if (!rows.length) return null;
            return (
              <article
                key={t.title}
                className={
                  v.area === "grievances" ||
                  t.title === "Private counselling notes" || t.title==="Identified survey responses"
                    ? "private-record"
                    : undefined
                }
              >
                <h2>
                  {t.title} <span>{rows.length}</span>
                </h2>
                <div className="camp-scroll" tabIndex={0}>
                  <table>
                    <thead>
                      <tr>
                        {t.columns.map((col) => (
                          <th key={col}>{col}</th>
                        ))}
                        {hasFiles && <th>Attachments</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(({ r, links }, i) => (
                        <tr key={i}>
                          {r.map((s, j) => (
                            <td key={j}>
                              {s.startsWith("https://") &&
                              t.columns[j] === "Link" ? (
                                <a
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  href={s}
                                >
                                  Open resource
                                </a>
                              ) : (
                                s || "—"
                              )}
                            </td>
                          ))}
                          {hasFiles && (
                            <td>
                              {links.map((f) => (
                                <div key={f.id}>
                                  <button
                                    onClick={() =>
                                      download(
                                        f.name,
                                        "&file=" + encodeURIComponent(f.id),
                                      )
                                    }
                                  >
                                    {f.name}
                                  </button>
                                  {/\.(txt|png|jpe?g)$/i.test(f.name) && (
                                    <button
                                      onClick={() => previewFile(f.id, f.name)}
                                    >
                                      Preview
                                    </button>
                                  )}
                                </div>
                              ))}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </article>
            );
          })}
          {!groups.size &&
            !v.tables.some((t) =>
              t.rows.some((r) => match(t.title + " " + r.join(" "))),
            ) && (
              <p className="camp-empty">
                {query
                  ? "No matches. Try a different term."
                  : "No records are available for this role and date."}
              </p>
            )}
        </section>
      </div>
      <dialog
        ref={viewer}
        onClose={() => show(undefined)}
        aria-label="Attachment preview"
      >
        <div className="camp-tools">
          <strong>{preview?.name}</strong>
          <button onClick={() => viewer.current?.close()}>Close</button>
        </div>
        {preview?.image ? (
          <div
            role="img"
            aria-label={preview.name}
            style={{
              height: "65vh",
              background:
                "center / contain no-repeat url(" + preview.body + ")",
            }}
          />
        ) : (
          <pre style={{ whiteSpace: "pre-wrap" }}>{preview?.body}</pre>
        )}
      </dialog>
      <dialog
        ref={dialog}
        onClose={() => {
          choose(undefined);
          setNote(undefined);
          setSecret("");
        }}
        aria-labelledby="camp-title"
      >
        {chosen && (
          <form onSubmit={submit} key={chosen.id}>
            <div className="camp-tools">
              <h2 id="camp-title">{chosen.title}</h2>
              <button
                aria-label="Close"
                type="button"
                onClick={() => dialog.current?.close()}
              >
                <X size={18} />
              </button>
            </div>
            <p>{chosen.group}</p>
            {chosen.id.startsWith("import:") && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    download("results-template.xlsx", "&xlsx=1&template=1")
                  }
                >
                  Download Excel template
                </button>
                <label>
                  Load a worksheet to preview
                  <input
                    type="file"
                    accept=".xlsx,.csv"
                    onChange={(e) => {
                      const file = e.target.files?.[0],
                        form = e.target.form;
                      if (file && form)
                        void run(async () => {
                          const r = await get(api, {
                            preview: true,
                            command: chosen.id,
                            format: file.name.split(".").at(-1)?.toLowerCase(),
                            data: await encode(file),
                          });
                          const dest = form.elements.namedItem(
                            "rows",
                          ) as HTMLTextAreaElement;
                          dest.value = (await r.json()).rows;
                          say("Review all rows before saving drafts.");
                        });
                    }}
                  />
                </label>
              </>
            )}
            {chosen.fields.map((f) =>
              f.type === "multiple" ? (
                <fieldset key={f.key}>
                  <legend>{f.label}</legend>
                  <div className="camp-picks">
                    {f.options?.map(([id, s]) => (
                      <label key={id}>
                        <input
                          type="checkbox"
                          name={f.key}
                          value={id}
                          aria-label={s}
                        />
                        {s}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : (
                <label key={f.key}>
                  {f.label}
                  {f.optional ? " (optional)" : ""}
                  {f.type === "secret" ? (
                    <>
                      <input
                        readOnly
                        autoComplete="off"
                        name="token"
                        value={secret}
                        onFocus={(e) => e.target.select()}
                      />
                      <small>
                        Keep the full code private. It cannot be recovered.
                      </small>
                      <span>
                        <input
                          aria-label="I saved the code"
                          type="checkbox"
                          required
                          style={{ width: "auto" }}
                        />{" "}
                        I saved the code
                      </span>
                    </>
                  ) : f.options ? (
                    <select
                      aria-label={f.label}
                      name={f.key}
                      required={!f.optional}
                      defaultValue={note && f.key === "slot" ? note.slot : ""}
                    >
                      <option value="">Choose…</option>
                      {f.options.map(([id, s]) => (
                        <option value={id} key={id}>
                          {s}
                        </option>
                      ))}
                    </select>
                  ) : f.type === "textarea" ? (
                    <textarea
                      name={f.key}
                      rows={4}
                      required={!f.optional}
                      defaultValue={f.initial}
                    />
                  ) : f.type === "file" ? (
                    <>
                      <input
                        multiple
                        type="file"
                        name="files"
                        accept=".pdf,.png,.jpg,.jpeg,.txt,.docx,.pptx"
                        required={!f.optional}
                      />
                      <small>
                        Up to 3 files · 512 KiB each · PDF, images, text, DOCX
                        or PPTX
                      </small>
                    </>
                  ) : (
                    <input
                      type={f.type}
                      step={f.type === "number" ? "any" : undefined}
                      name={f.key}
                      required={!f.optional}
                      defaultValue={f.initial}
                    />
                  )}
                </label>
              ),
            )}
            {status}
            <button className="camp-save" disabled={busy}>
              Confirm and save
            </button>
          </form>
        )}
      </dialog>
    </main>
  );
}
