type Env = Record<string, string | undefined>;

// This mode accepts a dedicated, explicitly seeded fictional workspace only.
// Never infer the trusted origin from Host or forwarded request headers.
export function hostedStorage(env: Env) {
  const secret = env.SIET_STORAGE_KEY_HEX ?? "";
  return /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SIET_SUPABASE_URL ?? "") &&
    /^sb_secret_[\w-]{20,}$/.test(env.SIET_STORAGE_SERVICE_KEY ?? "") &&
    /^sb_publishable_[\w-]{20,}$/.test(env.SIET_SUPABASE_PUBLISHABLE_KEY ?? "") &&
    /^[a-f0-9]{64}$/i.test(secret) && new Set(secret).size >= 8 &&
    env.SIET_STORAGE_BUCKET === "siet-cse-demo";
}

export function hostedOrigin(env: Env): string | null {
  const origin = env.RENDER_EXTERNAL_URL;
  if (env.NODE_ENV !== "production" || env.SIET_HOSTED_DEMO !== "cse-fictional-v1" ||
      !origin || !/^https:\/\/[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.onrender\.com$/.test(origin) ||
      env.SIET_SYNTHETIC_DEV === "1" || env.SIET_DEV_ORIGIN || env.SIET_DEMO_SESSION ||
      env.SIET_IDENTITY_MODE || env.SIET_STORAGE_MODE || env.SIET_REPORT_WORKER ||
      env.SIET_NOTICE_URL || env.SIET_NOTICE_TOKEN || (env.SIET_NOTICE_MODE ?? "simulate") !== "simulate" ||
      !hostedStorage(env)) return null;
  return origin;
}

// Confirm the public credential belongs to this project and public signups
// remain disabled. No user creation or sign-in is needed for the check.
export async function checkAuthSettings(env: Env) {
  if (!hostedStorage(env)) throw Error("Invalid hosted settings.");
  const response=await fetch(env.SIET_SUPABASE_URL+"/auth/v1/settings",{
    headers:{apikey:env.SIET_SUPABASE_PUBLISHABLE_KEY!},redirect:"error",cache:"no-store",
    signal:AbortSignal.timeout(10000),
  });
  if(!response.ok) throw Error("Supabase Auth unavailable.");
  const settings=await response.json();
  if(settings.disable_signup!==true || settings.external?.email!==true)
    throw Error("Enable email login and disable public signups.");
}
