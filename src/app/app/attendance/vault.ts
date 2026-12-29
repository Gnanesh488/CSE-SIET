import type { Operation } from "@/shared/attendance";
export type Draft = {
  op: Operation;
  label: string;
  send: boolean;
  error?: string;
};
type Envelope = {
  id: string;
  expires: number;
  iv: Uint8Array<ArrayBuffer>;
  cipher: ArrayBuffer;
};
const name = "siet-attendance-v1";
async function transaction<T>(work: (s: IDBObjectStore) => IDBRequest<T>) {
  const open = indexedDB.open(name, 1);
  return new Promise<T>((resolve, reject) => {
    open.onupgradeneeded = () =>
      open.result.createObjectStore("queue", { keyPath: "id" });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction("queue", "readwrite"),
        request = work(tx.objectStore("queue"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
export async function clearAttendance() {
  if (typeof BroadcastChannel !== "undefined") {
    const bus = new BroadcastChannel(name);
    bus.postMessage("clear");
    bus.close();
  }
  await transaction((s) => s.clear()).catch(() => {});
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
  async function key() {
    return crypto.subtle.importKey(
      "raw",
      await crypto.subtle.digest("SHA-256", enc.encode(name + secret)),
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    );
  }
  const aad = (id: string, end: number) => enc.encode(id + "|" + end);
  const remove = (id: string) => transaction((s) => s.delete(id));
  return {
    remove,
    async put(d: Draft) {
      if (Date.now() >= expires) throw Error("Expired");
      const iv = crypto.getRandomValues(new Uint8Array(12)),
        id = d.op.key;
      const cipher = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: aad(id, expires) },
        await key(),
        enc.encode(JSON.stringify(d)),
      );
      await transaction((s) => s.put({ id, iv, cipher, expires }));
    },
    async list() {
      const records: Envelope[] = await transaction((s) => s.getAll()),
        items: Draft[] = [];
      for (const r of records) {
        if (r.expires <= Date.now()) {
          await remove(r.id);
          continue;
        }
        const data = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: r.iv, additionalData: aad(r.id, r.expires) },
          await key(),
          r.cipher,
        );
        items.push(JSON.parse(new TextDecoder().decode(data)));
      }
      return items;
    },
  };
}
