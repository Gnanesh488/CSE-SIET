"use client";
import {useEffect,useState,type FormEvent} from "react";
import {GraduationCap, LogOut} from "lucide-react";
import type {FamilyPage} from "@/shared/tools";

async function send(body:object){
  return fetch("/api/v1/family",{method:"POST",headers:{"Content-Type":"application/json"},
    cache:"no-store",body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
}

export default function Family(){
  const [session,set]=useState<{token:string;page:FamilyPage}>();
  const [error,say]=useState(""),[busy,wait]=useState(false);
  const token=session?.token,until=session?.page.until;
  useEffect(()=>{
    if(!token||!until)return;
    let active=true;
    function expire(){if(active){set(undefined);say("Parent access ended. Please sign in again.");}}
    async function check(){
      if(document.hidden)return;
      try{
        const response=await send({token});
        if(!response.ok){expire();return;}
        const page:FamilyPage=await response.json();
        if(active)set(s=>s&&s.token===token?{token:s.token,page}:s);
      }catch{expire();}
    }
    const timer=setInterval(check,30000);
    const timeout=setTimeout(expire,Math.max(0,until-Date.now()));
    window.addEventListener("pageshow",check);
    document.addEventListener("visibilitychange",check);
    return ()=>{active=false;clearInterval(timer);clearTimeout(timeout);
      window.removeEventListener("pageshow",check);document.removeEventListener("visibilitychange",check);};
  },[token,until]);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();wait(true);say("");
    try{
      const r=await send(Object.fromEntries(new FormData(e.currentTarget)));
      const data=await r.json();
      if(r.ok)set(data);else say(data.error);
    }catch{say("Could not connect. Please retry.");}finally{wait(false);}
  }
  const page=session?.page;
  return <>
    <header className="family-head"><div><GraduationCap/> SIET CSE · Parents
      {token?<button onClick={()=>{set(undefined);void send({token,logout:true}).catch(()=>{});}}><LogOut size={16}/> Sign out</button>
        :<a href="/login">Back to sign in</a>}</div></header>
    <main className="simple family">
      {!page?<form className="tool-box family-login" onSubmit={submit}>
        <h1>Parent sign in</h1>
        <p>Use the private code issued for your student.</p>
        <label>Student ID<input name="identifier" autoComplete="username" required/></label>
        <label>Parent code<input name="code" type="password" autoComplete="current-password" required/></label>
        {error&&<p role="alert">{error}</p>}
        <button className="fill" disabled={busy}>Sign in</button>
      </form>:<>
        <h1>{page.name}</h1><p>Semester {page.semester} · Section {page.section} · Computer Science & Engineering</p>
        {!!page.courses.length&&<><h2>Academic progress</h2>{page.courses.map((c,i)=>
          <article className="tool-box" key={i}><h3>{c.title}</h3>
            {c.attendance&&<p>Adjusted attendance · {c.attendance}</p>}
            {c.marks?.map((m,j)=><p key={j}>{m}</p>)}</article>)}</>}
        <h2>Family updates</h2><section className="tool-box">
          {page.messages.length?page.messages.map((m,i)=><p key={i}>{m}</p>):<p>No current updates.</p>}
        </section><p>Only approved information is shown. This session ends after 15 minutes.</p>
      </>}
    </main>
  </>;
}
