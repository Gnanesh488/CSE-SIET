"use client";
import { useEffect, useState } from "react";
import { onSessionChange } from "./session-events";

export default function SessionBoundary({ csrf, expires, children }: {
  csrf: string;
  expires: number;
  children: React.ReactNode;
}) {
  const [closed, close] = useState(false);
  useEffect(() => {
    let active = true;
    let checking = false;
    const stop = () => { if (active) close(true); };
    const verify = async () => {
      if (Date.now() >= expires) return stop();
      if (checking || !active || document.hidden || !navigator.onLine) return;
      checking = true;
      try {
        const response = await fetch("/api/v1/auth/session", {
          cache:"no-store", signal:AbortSignal.timeout(10000),
        });
        if (response.status === 401 || response.status === 403 ||
            (response.ok && (await response.json()).csrf !== csrf)) stop();
      } catch {
        // A network interruption must not erase local attendance drafts.
      } finally { checking = false; }
    };
    const unsubscribe = onSessionChange(stop);
    const expiry = window.setTimeout(stop, Math.max(0, expires - Date.now()));
    const interval = window.setInterval(verify, 60000);
    const restore = (event: PageTransitionEvent) => { if (event.persisted) stop(); };
    window.addEventListener("pageshow",restore);
    window.addEventListener("online", verify);
    window.addEventListener("focus", verify);
    document.addEventListener("visibilitychange", verify);
    void verify();
    return () => {
      active = false;
      unsubscribe();
      clearTimeout(expiry);
      clearInterval(interval);
      window.removeEventListener("pageshow",restore);
      window.removeEventListener("online", verify);
      window.removeEventListener("focus", verify);
      document.removeEventListener("visibilitychange", verify);
    };
  }, [csrf, expires]);
  if (closed) return <main className="workspace-main">
    <h1>Session changed or expired</h1>
    <p>Reopen the workspace to check your current role.</p>
    <a href="/app">Reopen workspace</a>
  </main>;
  return children;
}
