"use client";
import { useEffect, useState } from "react";
import type { Form } from "@/shared/campus";
import { vault, onClear, type DiaryNote } from "../attendance/vault";

export function OfflineNotes({ csrf, forms, review }: {
  csrf: string;
  forms: Form[];
  review: (f: Form, note: DiaryNote) => void;
}) {
  const [items, set] = useState<DiaryNote[]>([]);
  const [error, warn] = useState(false);
  useEffect(() => {
    let active = true;
    const clear = onClear(() => { active = false; set([]); });
    vault(csrf, 0).notes().then(rows => {
      if (active) set(rows.filter(r => Date.now() < r.expires));
    }).catch(() => { if (active) warn(true); });
    return () => { active = false; clear(); };
  }, [csrf, forms]);
  useEffect(() => {
    if (!items.length) return;
    const expiry = Math.min(...items.map(i => i.expires));
    const timer = setTimeout(() => set(list => list.filter(i => i.expires > Date.now())),
      Math.max(0, expiry - Date.now()));
    return () => clearTimeout(timer);
  }, [items]);
  return <>
    {error && <p role="alert">Could not access offline notes. Check this browser’s storage.</p>}
    {items.map(note => {
      const available = forms.filter(f => f.id.startsWith("diary:") &&
        f.fields.some(t => t.key === "slot" && t.options?.some(([id]) => id === note.slot)));
      return <aside className="offline-diary" key={note.id}>
        <h2>Offline diary draft</h2>
        <p>{note.label} · {note.hours} h</p>
        <p>{note.notes}</p>
        {available.length ? <p>Review under an approved topic before confirming.</p> :
          <p>Sync attendance and check the approved lesson plan for this class. Then refresh.</p>}
        {available.map(form =>
          <button key={form.id} onClick={() => review(form, note)}>Review · {form.title}</button>)}
        <button onClick={async () => {
          if (!window.confirm("Discard this local diary draft?")) return;
          try {
            await vault(csrf, 0).discardNote(note.id);
            set(list => list.filter(i => i !== note));
          } catch { warn(true); }
        }}>Discard diary draft</button>
      </aside>;
    })}
  </>;
}
