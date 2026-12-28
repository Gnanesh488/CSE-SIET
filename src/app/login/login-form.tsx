/* eslint-disable @next/next/no-location-assign-relative-destination -- Full navigation clears old authentication context and router cache. */
"use client";
import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
export default function LoginForm({ enabled }: { enabled: boolean }) {
  const [identifier,setIdentifier] = useState("");
  const [password,setPassword] = useState("");
  const [show,setShow] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/v1/auth/login", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({identifier,password}) });
      if (response.ok) { window.location.assign("/app"); return; }
      const result = await response.json(); setError(result.error ?? "Unable to sign in.");
    } catch { setError("Unable to reach the local server."); }
    finally { setBusy(false); }
  }
  if (!enabled) return <div className="configuration-note" role="status"><strong>Sign-in is disabled</strong><p>For local development, run <code>npm run setup:synthetic</code> and restart the development server. Production authentication is not configured.</p></div>;
  return <form onSubmit={submit} className="login-form">
    <label htmlFor="identifier">User identifier</label>
    <input id="identifier" name="identifier" autoComplete="username" placeholder="Enter synthetic identifier" required maxLength={64} value={identifier} onChange={e=>setIdentifier(e.target.value)}/>
    <label htmlFor="password">Password</label>
    <div className="password-input"><input id="password" name="password" autoComplete="current-password" type={show?"text":"password"} placeholder="Enter password" required maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" aria-label={show?"Hide password":"Show password"} onClick={()=>setShow(!show)}>{show?<EyeOff size={20}/>:<Eye size={20}/>}</button></div>
    {error && <p className="error" role="alert">{error}</p>}
    <button type="submit" className="primary" disabled={busy}>{busy?"Signing in…":"Sign in"}<ArrowRight size={18}/></button>
  </form>;
}
