import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { Account } from "./domain";

export type HostedLogin = (account: Account, password: string, replacing: boolean) => Promise<string | null>;

// Called only after the encrypted directory's password, grants and (where
// required) TOTP pass. The Supabase subject is pinned on first successful
// login. Neither an Auth signup nor email ownership grants a department role.
export function hostedLogin(admin: SupabaseClient, client: () => SupabaseClient): HostedLogin {
  return async (account, password, replacing) => {
    const email = "cse-" + account.id + "@example.com";
    const binding = account.hosted;
    const matches = (user: User | null) => user && user.email === email &&
      user.app_metadata.siet_account === account.id &&
      (!binding || user.id === binding.subject);
    const {auth} = client();
    try {
      if (!binding) {
        const result = await admin.auth.admin.createUser({
          email, password, email_confirm: true, app_metadata: { siet_account: account.id },
        });
        // If the first commit was interrupted, require an independently
        // authenticated user with matching admin-controlled metadata below.
        if (result.error && result.error.code !== "email_exists" &&
            result.error.code !== "user_already_exists") return null;
      } else if (replacing || binding.salt !== account.salt) {
        // Only the existing first-login and recovery workflows authorize rotation.
        const existing = await admin.auth.admin.getUserById(binding.subject);
        if (existing.error || !matches(existing.data.user)) return null;
        const change = await admin.auth.admin.updateUserById(binding.subject,{password});
        if (change.error && change.error.code !== "same_password") return null;
      }
      const result = await auth.signInWithPassword({email,password});
      if (result.error || !result.data.session) return null;
      const verified = await auth.getUser(result.data.session.access_token);
      const user = verified.data.user;
      if (verified.error || !user?.email_confirmed_at || !matches(user) ||
          user.factors?.some(f=>f.status === "verified")) return null;
      return user.id;
    } catch {
      return null;
    } finally {
      try { await auth.signOut({scope:"local"}); } catch { /* discard the isolated client */ }
    }
  };
}
