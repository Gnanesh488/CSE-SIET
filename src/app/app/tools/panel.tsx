"use client";
import {useState,useRef,useEffect,useCallback,useSyncExternalStore,type FormEvent} from "react";
import {RefreshCw,X} from "lucide-react";
import {features,type Action,type Card,type ToolPage} from "@/shared/tools";
import type {Input} from "@/shared/campus";
import Questions from "./questions";

const subscribe=()=>()=>{};

function Field({f}:{f:Input}){
  const common={"aria-label":f.label,name:f.key,required:!f.optional,defaultValue:f.initial};
  if(f.type==="choice"||f.type==="multiple")return <fieldset className="question">
    <legend>{f.label}</legend>
    {f.options?.map(([value,label])=><label className="tool-option" key={value}>
      <input type={f.type==="multiple"?"checkbox":"radio"} required={f.type==="choice"} name={f.key} value={value}/>{label}</label>)}
  </fieldset>;
  return <label>{f.label}
    {f.options?<select {...common}>
      <option value="" disabled>Choose</option>
      {f.options.map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select>:f.type==="textarea"?<textarea {...common} rows={3} maxLength={2500}/>:
    <input {...common} type={f.type} maxLength={360}/>}
  </label>;
}
type Open={action:Action;title?:string;ends?:number};
function Group({cards,label,open,busy}:{cards:Card[];label:string;open:(selection:Open)=>void;busy:boolean}){
  const [all,expand]=useState(false);
  if(!cards.length)return null;
  return <section>
    <h2>{label} {cards.length>1&&<small>{cards.length}</small>}</h2>
    {(all?cards:cards.slice(0,5)).map((c,i)=><article key={c.key??c.title+i} className="tool-box">
      <div className="tool-line"><h3>{c.title}</h3>{c.status&&<span className="tool-status">{c.status}</span>}</div>
      {c.sub&&<p>{c.sub}</p>}
      {c.bars?.map(([k,n],j)=><div className="tool-bar" key={j}>
        <span>{k}</span><progress value={n} max={Math.max(1,c.bars!.reduce((v,b)=>v+b[1],0))}/><b>{n}</b>
      </div>)}
      {!!c.details?.length&&<details><summary>View details</summary>
        {c.details.map((s,j)=><p key={j}>{s}</p>)}</details>}
      {!!c.actions?.length&&<div className="tool-line tool-buttons">
        {c.actions.map(a=><button key={a.id} disabled={busy} className={a.id.startsWith("take:")?"fill":""}
          onClick={()=>open({action:a,title:c.title,ends:c.ends})}>{a.label}</button>)}
      </div>}
    </article>)}
    {cards.length>5&&<button onClick={()=>expand(!all)}>{all?"Show fewer":"Show all "+cards.length}</button>}
  </section>;
}

function Clock({end,offset}:{end:number;offset:number}){
  const [left,set]=useState<number>();
  useEffect(()=>{
    const tick=()=>set(Math.max(0,Math.ceil((end-Date.now()-offset)/1000)));
    tick();const timer=setInterval(tick,1000);return ()=>clearInterval(timer);
  },[end,offset]);
  return left===undefined?null:<b role="timer">{left?Math.floor(left/60)+" min "+left%60+" s left":"Submission closed"}</b>;
}

export default function Panel({initial,csrf}:{initial:ToolPage;csrf:string}){
  const ready=useSyncExternalStore(subscribe,()=>true,()=>false);
  const [page,set]=useState(initial),[query,find]=useState(""),[busy,wait]=useState(false);
  const [error,fail]=useState(""),[notice,say]=useState(""),[editing,edit]=useState<Open>();
  const [denied,deny]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null),lock=useRef<"read"|"write"|null>(null),serial=useRef(0);
  const [offset,adjust]=useState(0);
  const {tool,groups}=page;
  const load=useCallback(async (action?:Action,values:Record<string,string>={},silent=false)=>{
    if(lock.current==="write"||(!action&&lock.current))return;
    lock.current=action?"write":"read";
    const request=++serial.current;
    if(!silent){wait(true);fail("");say("");}
    try{
      const path="/api/v1/tools?view="+tool;
      const r=await fetch(path,{method:action?"POST":"GET",cache:"no-store",signal:AbortSignal.timeout(20000),
        headers:{"x-csrf-token":csrf,"Content-Type":"application/json"},
        body:action?JSON.stringify({tool,id:action.id,values,key:crypto.randomUUID()}):undefined});
      if(request!==serial.current)return;
      if(r.status===403){deny(true);return;}
      const next=await r.json();
      if(request!==serial.current)return;
      if(!r.ok){fail(next.error);return;}
      adjust(next.now-Date.now());
      set(next);
      if(action){edit(undefined);find("");say("Saved.");}
      if(!action&&!silent)say("Up to date.");
    }catch{if(request===serial.current)fail("Could not confirm the latest records. Reconnect and refresh.");}
    finally{if(request===serial.current){lock.current=null;if(!silent)wait(false);}}
  },[tool,csrf]);
  useEffect(()=>{
    if(editing||denied||page.secret)return;
    const read=()=>{if(!document.hidden&&navigator.onLine)void load(undefined,{},true);};
    const timer=setInterval(read,tool==="classroom"?4000:tool==="online"?15000:60000);
    document.addEventListener("visibilitychange",read);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",read);};
  },[editing,denied,page.secret,tool,load]);
  useEffect(()=>{if(editing)dialog.current?.showModal();else dialog.current?.close();},[editing]);
  function open(item:Open){
    fail("");say("");
    if(!item.action.fields.length&&!item.action.confirm)void load(item.action);
    else edit(item);
  }
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(!editing)return;
    const form=new FormData(e.currentTarget);
    const values=Object.fromEntries(editing.action.fields.map(f=>[f.key,form.getAll(f.key).join(",")]));
    if(editing.action.fields.some(f=>f.type==="multiple"&&!values[f.key])){fail("Choose at least one answer per question.");return;}
    void load(editing.action,values);
  }
  if(denied)return <main className="simple"><p>Access has changed. Return to your dashboard.</p></main>;
  const shown=groups.map(g=>({...g,cards:g.cards.filter(c=>!query||
    [c.title,c.sub,c.status].join(" ").toLowerCase().includes(query.trim().toLowerCase()))}));
  return <main className="simple">
    <div className="tool-line"><h1>{features[tool][0]}</h1><button aria-label="Refresh" onClick={()=>load()} disabled={!ready||busy}><RefreshCw size={17}/></button></div>
    <p>{page.intro}</p>
    {!!page.actions.length&&<div className="tool-line tool-buttons">
      {page.actions.map((a,i)=><button key={a.id} className={i?"":"fill"} onClick={()=>open({action:a})} disabled={!ready||busy}>{a.label}</button>)}
    </div>}
    {!editing&&error&&<p role="alert">{error}</p>}
    <p role="status">{notice}</p>
    {page.secret&&<section className="tool-box"><h2>Private parent sign-in</h2>
      <p>Copy this code now. It will not be shown again.</p><code>{page.secret}</code>
      <button onClick={()=>set({...page,secret:undefined})}>Hide code</button></section>}
    {!!page.stats.length&&<div className="tool-stats">{page.stats.map(([label,value])=>
      <div key={label} className="tool-box">{label}<strong>{value}</strong></div>)}</div>}
    {groups.some(g=>g.cards.length>4)&&<input aria-label="Search records" type="search" placeholder="Search records" value={query} onChange={e=>find(e.target.value)}/>}
    {shown.map(g=><Group {...g} key={g.label} busy={!ready||busy} open={open}/>)}
    {!shown.some(g=>g.cards.length)&&<p className="tool-box">{query?"No matches.":"Nothing to show yet."}</p>}
    <dialog ref={dialog} aria-labelledby="task-title" onCancel={e=>{e.preventDefault();if(!busy)edit(undefined);}}>
      {editing&&<form onSubmit={submit}>
        <div className="tool-line"><h2 id="task-title">{editing.action.label}</h2>
          <button type="button" aria-label="Close" onClick={()=>edit(undefined)} disabled={!ready||busy}><X size={18}/></button></div>
        {editing.title&&<p>{editing.title}</p>}
        {editing.ends&&<Clock end={editing.ends} offset={offset}/>}
        {editing.action.confirm&&<p>{editing.action.confirm}</p>}
        {editing.action.fields.map(f=>f.key==="paper"?<Questions key={f.key} bank={page.bank??[]}/>:<Field key={f.key} f={f}/>)}
        {error&&<p role="alert">{error}</p>}
        <button className="fill" disabled={!ready||busy}>{editing.action.id.startsWith("take:")?"Submit exam":editing.action.confirm?"Confirm":"Save"}</button>
      </form>}
    </dialog>
  </main>;
}
