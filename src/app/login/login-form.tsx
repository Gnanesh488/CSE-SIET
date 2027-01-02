/* eslint-disable @next/next/no-location-assign-relative-destination -- Clear router cache on authentication. */
"use client";
import { notifySessionChange } from "../app/session-events";
import { clearAttendance } from "../app/attendance/vault";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
// Avoid accepting input before the submit and identifier handlers are attached.
const subscribe = () => () => {};
export default function LoginForm({
  enabled,
  hosted = false,
  demo = false,
  choices = [],
  external,
}: {
  enabled: boolean;
  hosted?: boolean;
  demo?: boolean;
  choices?: {id:string;group:string;label:string}[];
  external: boolean;
}) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [mode, setMode] = useState<"login" | "request" | "complete">("login");
  const [identifier, setIdentifier] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mfa, setMfa] = useState(false);
  const [temporary, setTemporary] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  function change(next: typeof mode) {
    setMode(next);
    setShow(false);
    setMfa(false);
    setTemporary(false);
    setError("");
    setNotice("");
  }
  function choose(form: HTMLFormElement, id: string) {
    form.reset();
    change("login");
    setIdentifier(id);
    const password = form.elements.namedItem("password") as HTMLInputElement;
    password.value = "";
    password.focus();
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const body = Object.fromEntries(new FormData(e.currentTarget));
    setIdentifier(String(body.identifier));
    try {
      const response = await fetch(
        "/api/v1/auth/" + (mode === "login" ? "login" : "recovery/" + mode),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        if (result.step === "temporary") setTemporary(true);
        if (result.step === "mfa") setMfa(true);
        setError(result.error);
        return;
      }
      if (mode === "login") {
        notifySessionChange();
        await clearAttendance();
        window.location.assign("/app");
        return;
      }
      change(mode === "request" ? "complete" : "login");
      setNotice(result.message);
    } catch {
      setError("Unable to reach the server. Please retry.");
    } finally {
      setBusy(false);
    }
  }
  if (!enabled)
    return (
      <div className="configuration-note" role="status">
        <strong>Sign-in is disabled</strong>
        {process.env.NODE_ENV === "development" && (
          <p>Run <code>npm run setup:synthetic</code> and restart the development server for a local preview.</p>
        )}
      </div>
    );
  return (
    <form key={mode} className="login-form" onSubmit={submit}>
      {mode !== "login" && <strong>Recover your account</strong>}
      {demo && mode === "login" && (
        <fieldset className="demo-accounts" disabled={busy || !ready}>
          <legend>Demo account</legend>
          {["Faculty", "Student", "HOD", "Coordinator", "Office", "Lab", "Admin"].map((label) => {
            const id = "DEMO-" + label.toUpperCase();
            return <button type="button" key={id} aria-pressed={identifier === id}
              onClick={(e) => choose(e.currentTarget.form!, id)}>{label}</button>;
          })}
          <select aria-label="Student or faculty account"
            value={choices.some(c=>c.id===identifier) ? identifier : ""}
            onChange={e=>choose(e.currentTarget.form!,e.target.value)}>
            <option value="" disabled>Browse students and faculty</option>
            {[...new Set(choices.map(c=>c.group))].map(group=>
              <optgroup key={group} label={group}>
                {choices.filter(c=>c.group===group).map(c=>
                  <option value={c.id} key={c.id}>{c.label} · {c.id}</option>)}
              </optgroup>)}
          </select>
          <p>{identifier === "DEMO-HOD" || identifier === "DEMO-ADMIN"
            ? hosted ? "Use the authenticator set up with your demo organiser." : "Use the authenticator setup key from the terminal for this account."
            : "For Mentor, sign in as Faculty and switch roles."}</p>
        </fieldset>
      )}
      {mode==="login"&&!external&&<a href="/family" className="parent-entry">Parent sign in <ArrowRight size={16}/></a>}
      <label htmlFor="identifier">User identifier</label>
      <input
        id="identifier"
        name="identifier"
        autoComplete="username"
        required
        disabled={!ready}
        value={identifier}
        onChange={(e) => {
          setIdentifier(e.target.value);
          if (mode === "login") {
            setMfa(false);
            setTemporary(false);
            setError("");
          }
        }}
        placeholder="Enter synthetic identifier"
        maxLength={64}
      />
      {mode === "complete" && (
        <>
          <label htmlFor="token">Recovery code</label>
          <input id="token" name="token" required autoComplete="off" />
        </>
      )}
      {mode !== "request" && (
        <>
          <label htmlFor="password">
            {mode === "complete"
              ? "New password (15–128 characters)"
              : temporary
                ? "Temporary password"
                : "Password"}
          </label>
          <div className="password-input">
            <input
              id="password"
              disabled={!ready}
              name="password"
              autoComplete={
                mode === "complete" ? "new-password" : "current-password"
              }
              type={show ? "text" : "password"}
              placeholder="Enter password"
              required
              minLength={mode === "complete" ? 15 : 1}
              maxLength={128}
            />
            <button
              type="button"
              aria-label={show ? "Hide password" : "Show password"}
              onClick={() => setShow(!show)}
            >
              {show ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>
        </>
      )}
      {temporary && (
        <>
          <label htmlFor="replacement">New password (15–128 characters)</label>
          <input
            id="replacement"
            name="replacement"
            type="password"
            minLength={15}
            maxLength={128}
            required
            autoComplete="new-password"
          />
        </>
      )}
      {(mfa || mode === "complete") && (
        <>
          <label htmlFor="code">
            Authenticator code {mode === "complete" && "(HOD and Super Admin)"}
          </label>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            required={mfa}
            autoComplete="one-time-code"
            maxLength={6}
          />
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <button type="submit" className="primary" disabled={!ready || busy}>
        {busy
          ? "Please wait…"
          : mode === "request"
            ? "Request recovery code"
            : mode === "complete"
              ? "Reset password"
              : "Sign in"}{" "}
        <ArrowRight size={18} />
      </button>
      {!external && (
        <button
          type="button"
          className="text-action"
          disabled={busy}
          onClick={() => change(mode === "login" ? "request" : "login")}
        >
          {mode === "login" ? "Forgot password?" : "Back to sign in"}
        </button>
      )}
      {mode === "request" && (
        <button
          type="button"
          className="text-action"
          onClick={() => change("complete")}
        >
          I have a recovery code
        </button>
      )}
    </form>
  );
}
