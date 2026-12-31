import type { offlineWeek } from "@/shared/offline";
import type { Draft } from "@/shared/attendance-sync";
export type { Draft } from "@/shared/attendance-sync";
export type DiaryNote = {
  id: string;
  expires: number;
  slot: string;
  label: string;
  hours: string;
  notes: string;
};
type Envelope = {
  id: string;
  expires: number;
  iv: Uint8Array<ArrayBuffer>;
  cipher: ArrayBuffer;
};
const name = "siet-attendance-v1";
async function transaction<T>(work: (s: IDBObjectStore) => IDBRequest<T>, store = "queue") {
  const open = indexedDB.open(name, 2);
  return new Promise<T>((resolve, reject) => {
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains("queue"))
        open.result.createObjectStore("queue", { keyPath: "id" });
      open.result.createObjectStore("kit");
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction(store, "readwrite"),
        request = work(tx.objectStore(store));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
// Do not decrypt names or marks just to warn before a destructive session change.
export async function hasOfflineWork() {
  if (!("indexedDB" in globalThis)) return false;
  const [pending, notes, saved] = await Promise.all([
    transaction(s => s.count()),
    transaction(s => s.count(IDBKeyRange.bound("diary:", "diary;")), "kit"),
    transaction(s => s.get("selected"), "kit"),
  ]);
  return Boolean(pending || notes || (saved?.hasDraft && saved.expires > Date.now()));
}
export async function clearAttendance() {
  if (typeof BroadcastChannel !== "undefined") {
    const bus = new BroadcastChannel(name);
    bus.postMessage("clear");
    bus.close();
  }
  await Promise.allSettled([
    transaction((s) => s.clear()),
    transaction((s) => s.clear(), "kit"),
  ]);
}
export function onClear(fn: () => void) {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const bus = new BroadcastChannel(name);
  bus.onmessage = fn;
  return () => bus.close();
}
export function vault(secret: string, expires: number) {
  const enc = new TextEncoder();
  // The high-entropy session secret is never written to browser storage.
  async function key(encryptOnly = false) {
    return crypto.subtle.importKey(
      "raw",
      await crypto.subtle.digest("SHA-256", enc.encode(name + secret)),
      "AES-GCM",
      false,
      encryptOnly ? ["encrypt"] : ["encrypt", "decrypt"],
    );
  }
  const aad = (id: string, end: number) => enc.encode(id + "|" + end);
  const remove = (id: string) => transaction((s) => s.delete(id));
  return {
    remove,
    async discardNote(id: string) {
      if (!id.startsWith("diary:")) throw Error("Invalid note");
      await transaction(s => s.delete(id), "kit");
    },
    async notes() {
      const records: Envelope[] = await transaction(
        s => s.getAll(IDBKeyRange.bound("diary:", "diary;")), "kit");
      const items: DiaryNote[] = [];
      for (const r of records) {
        if (Date.now() >= r.expires) {
          await transaction(s => s.delete(r.id), "kit");
          continue;
        }
        const bytes = await crypto.subtle.decrypt(
          { name:"AES-GCM", iv:r.iv, additionalData:aad(r.id,r.expires) },
          await key(), r.cipher,
        );
        items.push({ ...JSON.parse(new TextDecoder().decode(bytes)), id:r.id, expires:r.expires });
      }
      return items;
    },
    async prepare(data: ReturnType<typeof offlineWeek>, passphrase: string) {
      if (passphrase.trim().length < 12 || Date.now() >= expires) throw Error("Unavailable");
      const previous = await transaction(s => s.get("selected"), "kit");
      if (previous && previous.expires > Date.now() &&
          !window.confirm("Replace this device’s offline week? Any unqueued offline drafts will be lost. Queued submissions are kept."))
        return false;
      const registration = await navigator.serviceWorker.register("/offline-attendance/sw.js", {
        scope: "/offline-attendance/",
      });
      const worker = registration.installing ?? registration.waiting ?? registration.active;
      if (!worker) throw Error("Offline page unavailable");
      if (worker.state !== "activated") await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(reject, 20000);
        worker.addEventListener("statechange", () => {
          if (worker.state === "activated" || worker.state === "redundant") {
            clearTimeout(timer);
            if (worker.state === "activated") resolve();
            else reject();
          }
        });
      });
      const id = crypto.randomUUID();
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const material = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
      const rosterKey = await crypto.subtle.deriveKey(
        { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
        material, { name: "AES-GCM", length: 256 }, false, ["encrypt"],
      );
      const cipher = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: aad(id, expires) },
        rosterKey, enc.encode(JSON.stringify(data)),
      );
      const writer = await key(true);
      if (Date.now() >= expires) throw Error("Expired");
      await transaction(s => {
        const check = s.get("selected");
        check.onsuccess = () => {
          if (check.result?.id !== previous?.id || check.result?.revision !== previous?.revision)
            s.transaction.abort();
          else s.put({ id, expires, salt, iv, cipher, writer, revision: 0 }, "selected");
        };
        return check;
      }, "kit");
      return true;
    },
    async hold(d: Draft) {
      await this.put(d, d.op.key);
    },
    async put(d: Draft, previous?: string) {
      if (Date.now() >= expires) throw Error("Expired");
      const iv = crypto.getRandomValues(new Uint8Array(12)),
        id = d.op.key;
      const cipher = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: aad(id, expires) },
        await key(),
        enc.encode(JSON.stringify(d)),
      );
      await transaction((s) => {
        if (!previous) return s.add({ id, iv, cipher, expires });
        // A different tab may already have sent, replaced or discarded this draft.
        const current = s.get(previous);
        current.onsuccess = () => {
          if (!current.result || current.result.expires !== expires || Date.now() >= expires)
            return s.transaction.abort();
          if (previous !== id) {
            s.delete(previous);
            s.add({ id, iv, cipher, expires });
          } else s.put({ id, iv, cipher, expires });
        };
        return current;
      });
    },
    async list() {
      return (await this.scan()).items;
    },
    async scan() {
      const records: Envelope[] = await transaction((s) => s.getAll());
      const items: Draft[] = [], unreadable: string[] = [];
      if (!records.length) return { items, unreadable };
      const sessionKey = await key();
      for (const r of records) {
        if (r.expires <= Date.now()) {
          await remove(r.id);
          continue;
        }
        try {
          const data = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: r.iv, additionalData: aad(r.id, r.expires) },
            sessionKey, r.cipher,
          );
          const draft: Draft = JSON.parse(new TextDecoder().decode(data));
          if (!draft.op || draft.op.key !== r.id || r.expires !== expires ||
              (draft.send && draft.op.action !== "submit")) throw Error("Invalid draft");
          items.push(draft);
        } catch {
          // Keep damaged or inaccessible entries for an explicit decision.
          unreadable.push(r.id);
        }
      }
      return { items, unreadable };
    },
  };
}
