"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Notice } from "@/shared/timetable";
export function ScheduleUpdates() {
  const [updates, set] = useState<Notice[]>([]);
  useEffect(() => {
    let live = true;
    async function read() {
      try {
        const res = await fetch("/api/v1/timetable?updates=1", {
          cache: "no-store",
        });
        const items = res.ok ? await res.json() : [];
        if (live) set(items);
      } catch {
        if (live) set([]);
      }
    }
    void read();
    const timer = setInterval(read, 15000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  return (
    <div role="status">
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
    </div>
  );
}
