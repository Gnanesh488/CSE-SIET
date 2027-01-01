import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { splitState, joinState } from "./entities";
import { objectMapper, privateBucket, type ObjectStorage } from "./objects";
import type { State, Delivery } from "./policy";

type Rpc = (method: string, args: Record<string, unknown>) => Promise<unknown>;
type Manifest = Record<string, string>;
const digest = (s: string) => createHash("sha256").update(s).digest("hex");

export function database(env: Record<string, string | undefined>) {
  const url = env.SIET_SUPABASE_URL, token = env.SIET_STORAGE_SERVICE_KEY;
  if (!url || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || !token)
    throw Error("Missing dedicated Supabase preview configuration.");
  return storageConnection(url,token,env.SIET_STORAGE_KEY_HEX,env.SIET_STORAGE_BUCKET);
}

// The disposable integration runner uses the same REST and object transports.
// Application configuration continues to require a hosted HTTPS project.
export function storageConnection(url:string, token:string, secret?:string, bucket?:string) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) && url !== "http://127.0.0.1:54321")
    throw Error("Unsupported storage origin.");
  const rpc: Rpc = async (method, args) => {
    const response = await fetch(url + "/rest/v1/rpc/siet_preview_" + method, {
      method: "POST", redirect: "error", cache: "no-store",
      signal: AbortSignal.timeout(20000),
      headers: {
        apikey: token, "Content-Type": "application/json",
        ...(token.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + token }),
      },
      body: JSON.stringify(args),
    });
    if (!response.ok) throw Error("Storage unavailable or revision changed.");
    return response.json();
  };
  return repository(rpc, secret, bucket ? privateBucket(url, token, bucket) : undefined);
}

export function repository(rpc: Rpc, secret?: string, storage?: ObjectStorage) {
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) throw Error("Missing storage encryption key.");
  const key = Buffer.from(secret, "hex");
  let revision = -1;
  let manifest: Manifest = {};
  function seal(label: string, value: string) {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", key, iv);
    c.setAAD(Buffer.from("siet-preview-v1/" + label));
    return Buffer.concat([iv, c.update(value, "utf8"), c.final(), c.getAuthTag()]).toString("base64");
  }
  function open(label: string, value: string) {
    const b = Buffer.from(value, "base64");
    const c = createDecipheriv("aes-256-gcm", key, b.subarray(0,12));
    c.setAAD(Buffer.from("siet-preview-v1/" + label));
    c.setAuthTag(b.subarray(-16));
    return Buffer.concat([c.update(b.subarray(12,-16)), c.final()]).toString("utf8");
  }
  const files = objectMapper(key, seal, open, storage);
  let linkedCapable = false, linked = false;
  return {
    async assertPrivateStorage() {
      if (!storage) throw Error("Private object storage required.");
      await storage.assertPrivate();
    },
    get linked() { return linked; },
    get linkedCapable() { return linkedCapable; },
    get revision() { return revision; },
    async read(): Promise<State | null | undefined> {
      const r = await rpc("read", { known_revision: revision }) as {
        revision: number; linked?: boolean; manifest: string; parts: Record<string,string>;
      };
      if (!Number.isSafeInteger(r?.revision) || r.revision < 0) throw Error("Invalid storage revision.");
      linkedCapable = typeof r.linked === "boolean";
      if (storage && !linkedCapable) throw Error("Apply migration 016 before enabling private objects.");
      if (revision === r.revision) return undefined;
      if (r.revision === 0) {
        if (revision !== -1 || r.parts || r.manifest) throw Error("Unexpected storage reset.");
        revision = 0;
        return null;
      }
      const hashes: Manifest = JSON.parse(open("manifest/" + r.revision, r.manifest));
      const parts = Object.fromEntries(Object.entries(hashes).map(([name, hash]) => {
        const text = open(name, r.parts[name]);
        if (digest(text) !== hash) throw Error("Inconsistent storage snapshot.");
        return [name, text];
      })) as Record<string, string>;
      if (r.linked) await files(parts, "read");
      const state = r.linked ? joinState(parts) : Object.fromEntries(
        Object.entries(parts).map(([k,v]) => [k, JSON.parse(v)]),
      ) as State;
      if (!Array.isArray(state.audit) || !Array.isArray(state.accounts) || !state.accounts.length)
        throw Error("Incomplete identity snapshot.");
      manifest = hashes;
      revision = r.revision;
      linked = !!r.linked;
      return state;
    },
    async save(state: State, messages: Delivery[]) {
      if (revision < 0) throw Error("Read before writing.");
      const hashes: Manifest = {}, changes: Record<string,string> = {};
      const parts = linkedCapable ? splitState(state, key) : Object.fromEntries(
        Object.entries(state).filter(([, v]) => v !== undefined).map(([k,v]) => [k, JSON.stringify(v)]),
      );
      if (linkedCapable) await files(parts, "write");
      for (const [name, text] of Object.entries(parts)) {
        hashes[name] = digest(text);
        if (manifest[name] !== hashes[name]) changes[name] = seal(name, text);
      }
      const next = revision + 1;
      const encoded = seal("manifest/" + next, JSON.stringify(hashes));
      try {
        const saved = await rpc("save", {
          expected_revision: revision, new_manifest: encoded,
          changes: linkedCapable ? {
            upsert: changes,
            remove: linked ? Object.keys(manifest).filter(k => !Object.hasOwn(hashes,k)).map(k => k.split(":")[2]) : [],
          } : changes,
          delivery: messages.length ? seal("delivery/" + next, JSON.stringify(messages)) : null,
        });
        if (saved !== next) throw Error("Storage did not acknowledge this revision.");
      } catch (error) {
        // The response can be lost after commit. Only acknowledge this exact
        // randomized manifest, never a competing writer at the same revision.
        const observed = await rpc("read", { known_revision: revision }) as {
          revision: number; manifest?: string;
        };
        if (observed?.revision !== next || observed.manifest !== encoded) throw error;
      }
      manifest = hashes;
      revision = next;
      linked = linkedCapable;
    },
    async delivery(n: number): Promise<Delivery[]> {
      if (!Number.isSafeInteger(n) || n < 1) throw Error("Provide a positive revision.");
      const value = await rpc("delivery", { requested_revision: n });
      return typeof value === "string" ? JSON.parse(open("delivery/" + n, value)) : [];
    },
  };
}
