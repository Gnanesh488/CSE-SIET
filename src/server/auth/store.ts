import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Account, PublicSession } from "./domain";
import { selectGrant, normalizeIdentifier } from "./domain";
const SESSION_MS = 8 * 60 * 60 * 1000;
const LIMIT_MS = 60 * 1000;
type Session = { accountId: string; grantId: string; csrf: string; expires: number };
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const opaque = () => randomBytes(32).toString("base64url");
function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password, salt, 64, (error, output) => error ? reject(error) : resolve(output)));
}
export class SyntheticStore {
  private sessions = new Map<string, Session>();
  private attempts = { count: 0, reset: 0 };
  constructor(private accounts: Account[], private clock = () => Date.now()) {}
  private prune() {
    for (const [key, session] of this.sessions) if (session.expires <= this.clock()) this.sessions.delete(key);
  }
  async login(identifier: unknown, password: unknown): Promise<{ token: string; session: PublicSession } | "rate-limit" | null> {
    if (this.clock() >= this.attempts.reset) this.attempts = { count: 0, reset: this.clock() + LIMIT_MS };
    if (this.attempts.count >= 12) return "rate-limit";
    this.attempts.count++;
    const normalized = normalizeIdentifier(identifier);
    if (!normalized || typeof password !== "string" || password.length < 1 || password.length > 128) return null;
    const account = this.accounts.find(x => x.identifier === normalized);
    const computed = await derive(password, account?.salt ?? "00000000000000000000000000000000");
    if (!account || !timingSafeEqual(computed, Buffer.from(account.hash, "hex"))) return null;
    this.prune();
    if (this.sessions.size >= 200) return "rate-limit";
    const token = opaque();
    this.sessions.set(hashToken(token), { accountId: account.id, grantId: account.grants[0].id, csrf: opaque(), expires: this.clock() + SESSION_MS });
    return { token, session: this.read(token)! };
  }
  private find(token: string | undefined): { key: string; session: Session; account: Account } | null {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const key = hashToken(token);
    const session = this.sessions.get(key);
    if (!session) return null;
    if (session.expires <= this.clock()) { this.sessions.delete(key); return null; }
    const account = this.accounts.find(x => x.id === session.accountId);
    return account ? { key, session, account } : null;
  }
  read(token: string | undefined): PublicSession | null {
    const auth = this.find(token);
    if (!auth) return null;
    const active = selectGrant(auth.account, auth.session.grantId);
    return active ? { name: auth.account.name, identifier: auth.account.identifier, active, grants: auth.account.grants, csrf: auth.session.csrf } : null;
  }
  switch(token: string | undefined, csrf: string, grantId: string): PublicSession | null {
    const auth = this.find(token);
    if (!auth || csrf !== auth.session.csrf || !selectGrant(auth.account, grantId)) return null;
    auth.session.grantId = grantId;
    auth.session.csrf = opaque();
    return this.read(token);
  }
  logout(token: string | undefined, csrf: string): boolean {
    const auth = this.find(token);
    if (!auth || csrf !== auth.session.csrf) return false;
    return this.sessions.delete(auth.key);
  }
}
