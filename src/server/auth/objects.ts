import { createClient } from "@supabase/supabase-js";
import { createHmac } from "node:crypto";

export interface ObjectStorage {
  assertPrivate(): Promise<void>;
  put(path: string, bytes: Buffer): Promise<void>;
  get(path: string): Promise<Buffer>;
}

export function privateBucket(url: string, token: string, bucket: string): ObjectStorage {
  if (!/^[a-z0-9][a-z0-9-]{2,62}$/.test(bucket)) throw Error("Invalid preview bucket.");
  const storage = createClient(url, token, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, {
      ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30000),
    }) },
  }).storage;
  const files = storage.from(bucket);
  return {
    async assertPrivate() {
      const { data, error } = await storage.getBucket(bucket);
      if (error || data?.public !== false) throw Error("A private preview bucket is required.");
    },
    async put(path, bytes) {
      const { error } = await files.upload(path, bytes, {
        contentType: "application/octet-stream", upsert: false, cacheControl: "0",
      });
      if (error) throw Error("Object upload could not be confirmed.");
    },
    async get(path) {
      const { data, error } = await files.download(path);
      if (error || !data) throw Error("Object unavailable.");
      return Buffer.from(await data.arrayBuffer());
    },
  };
}

type Cipher = (label: string, value: string) => string;
export function objectMapper(secret: Buffer, seal: Cipher, open: Cipher, storage?: ObjectStorage) {
  const known = new Set<string>();
  const identify = (content: string) => createHmac("sha256",secret)
    .update("siet-object-v1/").update(content).digest("hex");
  return async function map(rows: Record<string, string>, direction: "read" | "write") {
    let checked = false;
    const downloaded = new Map<string,string>();
    for (const ref of Object.keys(rows)) {
      const field = ref.startsWith("attachment:") ? "bytes" : ref.startsWith("person:") ? "photo" : null;
      if (!field) continue;
      const item = JSON.parse(rows[ref]);
      const value = item[field];
      if (!value || (direction === "read" && typeof value === "string")) continue;
      if (direction === "write" && typeof value !== "string") throw Error("Invalid attachment.");
      if (!storage) {
        if (direction === "read") throw Error("This workspace requires its private file bucket.");
        continue;
      }
      const id = direction === "write" ? identify(value) : value.sietFile;
      if (typeof id !== "string" || !/^[0-9a-f]{64}$/.test(id)) throw Error("Invalid file reference.");
      const path = "v1/" + id + ".bin";
      if (!checked) { await storage.assertPrivate(); checked = true; }
      if (direction === "write" && !known.has(id)) {
        // An existing object or a lost upload response is safe only after
        // authenticated readback. Never overwrite an earlier version.
        try { await storage.put(path, Buffer.from(seal(path, value), "base64")); }
        catch { /* Verify the existing object below. */ }
      }
      if (direction === "read" || !known.has(id)) {
        if (!downloaded.has(id)) {
          const bytes = await storage.get(path);
          const content = open(path, bytes.toString("base64"));
          if (identify(content) !== id) throw Error("Attachment integrity check failed.");
          downloaded.set(id, content);
          known.add(id);
        }
      }
      item[field] = direction === "read" ? downloaded.get(id) : { sietFile: id };
      rows[ref] = JSON.stringify(item);
    }
  };
}
