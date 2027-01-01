"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Notice } from "@/shared/timetable";
export function ScheduleUpdates({initial,csrf}:{initial:Notice[];csrf:string}) {
  const [updates, set] = useState(initial);
  useEffect(() => {
    let live = true;
    let pending = false;
    async function read() {
      if (pending || !live || document.hidden || !navigator.onLine) return;
      pending = true;
      try {
        const res = await fetch("/api/v1/timetable?updates=1", {
          cache: "no-store",
          headers: {"x-csrf-token":csrf},
          signal: AbortSignal.timeout(10000),
        });
        const items = res.ok ? await res.json() : [];
        if (live) set(items);
      } catch {
        // Retain the last known publication until the next successful refresh.
      } finally { pending=false; }
    }
    window.addEventListener("online", read);
    document.addEventListener("visibilitychange", read);
    const timer = setInterval(read, 15000);
    return () => {
      live = false;
      window.removeEventListener("online", read);
      document.removeEventListener("visibilitychange", read);
      clearInterval(timer);
    };
  }, [csrf]);
  if (!updates.length) return null;
  return (
    <details>
      <summary>Timetable updates ({updates.length})</summary>
      {updates.map((u) => (
        <p key={u.week} style={{ marginTop: 10 }}>
          <Link
            className="text-action"
            prefetch={false}
            href={"/app/timetable?week=" + u.week}
          >
            Timetable updated · Week of {u.week} · v{u.version}
          </Link>
        </p>
      ))}
    </details>
  );
}
