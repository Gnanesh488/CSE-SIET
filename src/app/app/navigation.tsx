/* eslint-disable @next/next/no-location-assign-relative-destination -- clear the previous account's browser state */
"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Bell, ChevronDown, GraduationCap, LogOut, Menu, X } from "lucide-react";
import { type PublicSession, ROLE_LABELS } from "@/server/auth/domain";
import type { Overview } from "@/server/integration/overview";
import { destinations, type Capabilities, type Destination } from "@/shared/navigation";
import { responsibilityLabel } from "@/shared/responsibilities";
import { notifySessionChange } from "./session-events";
import { clearAttendance, hasOfflineWork } from "./attendance/vault";

const subscribe = () => () => {};
export function initials(name:string) {
  return name.trim().replace(/^(Dr|Prof)\.?\s+/i,"").split(/\s+/).map(w=>w[0]).slice(0,2).join("").toUpperCase();
}

function Alerts({csrf}:{csrf:string}) {
  const [data,set]=useState<Overview|null>();
  useEffect(()=>{
    let live=true;
    fetch("/api/v1/overview",{cache:"no-store",headers:{"x-csrf-token":csrf},signal:AbortSignal.timeout(15000)})
      .then(r=>r.ok?r.json():null).then(v=>{if(live)set(v);}).catch(()=>{if(live)set(null);});
    return ()=>{live=false;};
  },[csrf]);
  if (!data) return <p role="status">{data===null?"Updates unavailable. Try again.":"Loading updates…"}</p>;
  return <>
    <strong>Notifications</strong>
    {data.circulars.map(c=><a href="/app/campus?area=notices" key={c.id}>{c.title}</a>)}
    {data.tasks.map(t=><a key={t.label} href={t.path}>{t.label} · {t.count}</a>)}
    {!data.tasks.length && !data.circulars.length && <p>No pending updates.</p>}
  </>;
}
type Props={session:PublicSession;caps:Capabilities};
export default function Navigation(props:Props) {
  const path=usePathname();
  const params=useSearchParams(),area=params.get("area"),view=params.get("view");
  const current=path==="/app/tools" && view ? path+"?view="+view : path==="/app/campus" && area ? path+"?area="+area : path;
  return <Bar {...props} key={current} current={current}/>;
}

function Bar({session,caps,current}:Props & {current:string}) {
  const {main,more}=destinations(session.active,caps);
  const [panel,open]=useState<"profile"|"alerts"|"more"|"mobile"|null>(null);
  const [term,filter]=useState("");
  const root=useRef<HTMLElement>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const ready=useSyncExternalStore(subscribe,()=>true,()=>false);
  const label=ROLE_LABELS[session.active.role];
  useEffect(()=>{
    if (!panel) return;
    function outside(e:Event) {
      if (!root.current?.contains(e.target as Node)) open(null);
    }
    function escape(e:KeyboardEvent) {
      if(e.key==="Escape"){
        root.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();
        open(null);
      }
    }
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);
    document.addEventListener("keydown",escape);
    return ()=>{
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("focusin",outside);
      document.removeEventListener("keydown",escape);
    };
  },[panel]);
  function toggle(which:NonNullable<typeof panel>) {
    return {disabled:!ready,"aria-expanded":panel===which,"aria-controls":"siet-"+which,
      onClick:()=>{
        filter("");
        open(panel===which?null:which);
      }};
  }
  async function action(path: "switch-context" | "logout", grantId?: string) {
    setBusy(true);
    setError("");
    try {
      const pending = await hasOfflineWork().catch(() => true);
      if (pending && !window.confirm(
        "Changing roles or signing out clears local attendance and diary drafts. Cancel to sync or review them first. Continue and clear local work?",
      )) return;
      const response = await fetch("/api/v1/auth/" + path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": session.csrf,
        },
        body: JSON.stringify(grantId ? { grantId } : {}),
      });
      if (response.status === 401) {
        window.location.assign("/login");
        return;
      }
      if (!response.ok) {
        setError("Request could not be completed. Refresh and try again.");
        return;
      }
      notifySessionChange();
      await clearAttendance();
      if (path === "logout") {
        window.location.assign("/login");
        return;
      }
      window.location.replace("/app");
    } catch {
      setError("Unable to reach the local server.");
    } finally {
      setBusy(false);
    }
  }


  function item(link:Destination) {
    return <a key={link.id} href={link.href} aria-current={current===link.href?"page":undefined}
      onClick={()=>open(null)}>{link.label}</a>;
  }
  const dashboard={id:"home",label:"Dashboard",group:"",href:"/app"};
  const links=panel==="mobile"?[dashboard,...main,...more]:more;
  const visible=links.filter(i=>(i.label+" "+i.group).toLowerCase().includes(term.trim().toLowerCase()));
  return <header className="siet-bar" ref={root}>
    <nav className="siet-nav" aria-label="Main navigation">
      <a href="/app" className="siet-brand" aria-label="SIET CSE home"><GraduationCap size={32}/>SIET <span>CSE</span></a>
      <div className="siet-desktop">
        {item(dashboard)}{main.map(item)}
        {!!more.length && <button {...toggle("more")} className={more.some(m=>m.href===current)?"has-current":""}>
          More <ChevronDown size={15}/></button>}
      </div>
      <div className="siet-actions">
        <button aria-label="Notifications" {...toggle("alerts")}><Bell size={21}/></button>
        <button aria-label="Account and role" className="siet-profile" {...toggle("profile")}>
          <span className="siet-avatar">{initials(session.name)}</span>
          <span className="siet-role">{label}</span><ChevronDown size={15}/>
        </button>
        <button aria-label="Menu" className="siet-mobile" {...toggle("mobile")}>
          {panel==="mobile"?<X/>:<Menu/>}
        </button>
      </div>
      {(panel==="more" || panel==="mobile") && <div className="siet-pop siet-links" id={"siet-"+panel}>
        {links.length>6&&<input type="search" aria-label="Find a tool" placeholder="Find a tool" value={term} onChange={e=>filter(e.target.value)}/>}
        <div className="siet-groups">
          {panel==="mobile"&&<div>{visible.filter(i=>!more.includes(i)).map(item)}</div>}
          {[...new Set(more.map(i=>i.group))].map(g=>{
            const group=visible.filter(i=>more.includes(i)&&i.group===g);
            return group.length?<div key={g}><strong>{g}</strong>{group.map(item)}</div>:null;
          })}
          {!visible.length&&<p>No matching tools.</p>}
        </div>
      </div>}
      {panel==="alerts" && <div className="siet-pop siet-alerts" id="siet-alerts">
        <Alerts csrf={session.csrf}/>
      </div>}
      {panel==="profile" && <div className="siet-pop siet-account" id="siet-profile">
        <strong>{session.name}</strong>
        <p>{session.identifier} · {session.active.department?.name ?? "Institution"}</p>
        {session.active.scope && <p>{responsibilityLabel(session.active.role,session.active.scope)}</p>}
        {session.active.expires && <p>Assignment ends {new Date(session.active.expires).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p>}
        <label htmlFor="role-context">Role context</label>
        
                <select
                  id="role-context"
                  value={session.active.id}
                  disabled={!ready || busy || session.grants.length === 1}
                  onChange={(e) => action("switch-context", e.target.value)}
                >
                  {session.grants.map((grant) => (
                    <option key={grant.id} value={grant.id}>
                      {ROLE_LABELS[grant.role]} ·{" "}
                      {grant.department?.code ?? "Institution"}
                      {session.grants.filter((g) => g.role === grant.role)
                        .length > 1 && grant.scope
                        ? " · " + responsibilityLabel(grant.role,grant.scope)
                        : ""}
                    </option>
                  ))}
                </select>

        {error && <p role="alert">{error}</p>}
        <button className="secondary" onClick={()=>action("logout")} disabled={busy || !ready}>
          <LogOut size={17}/> Sign out
        </button>
      </div>}
    </nav>
  </header>;
}
