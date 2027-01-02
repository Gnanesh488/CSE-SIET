import { version } from "../../../package.json";
import { redirect } from "next/navigation";
import { hosted, demoMode, getSession, getStore } from "@/server/auth/runtime";
import { accountChoices } from "@/shared/demo-roster";
import LoginForm from "./login-form";
export const dynamic = "force-dynamic";
import {
  GraduationCap,
  ShieldCheck,
  BookOpen,
  CalendarDays,
} from "lucide-react";
export default async function LoginPage() {
  if (await getSession()) redirect("/app");
  const store = await getStore();
  return (
    <main className="login-shell">
      <aside className="brand-pane">
        <div className="wordmark">
          <span className="logo">
            <GraduationCap size={28} />
          </span>
          <span>
            SIET <small>DEPARTMENT MANAGEMENT</small>
          </span>
        </div>
        <div className="brand-content">
          <p className="eyebrow">COMPUTER SCIENCE & ENGINEERING</p>
          <h1>
            One place for
            <br />
            your department.
          </h1>
          <p>
            Academic records, teaching workflows and departmental administration
            — together in a unified workspace.
          </p>
          <div className="brand-features">
            <span>
              <BookOpen size={20} /> Academic management
            </span>
            <span>
              <CalendarDays size={20} /> Teaching coordination
            </span>
            <span>
              <ShieldCheck size={20} /> Role-based access
            </span>
          </div>
        </div>
        <p className="brand-footer">SIET · CSE Department</p>
      </aside>
      <section className="login-content">
        <div className="login-card">
          <div className="status-chip">
            <span /> {!store ? "SERVICE UNAVAILABLE" : hosted ? "HOSTED DEMO · FICTIONAL RECORDS" : demoMode ? "LOCAL DEMO · FICTIONAL RECORDS" : "DEVELOPMENT PREVIEW"}
          </div>
          <h2>Sign in</h2>
          <p className="muted">
            {!store ? "The department workspace is unavailable." : hosted ? "CSE only. Use the demo credentials supplied by the organiser. Changes are shared across devices." : demoMode ? "50 students · 10 faculty · CSE only. Use the password from the local terminal. Changes stay on this computer." : store?.external
              ? "Use your linked Supabase sandbox credentials."
              : "Use your locally generated synthetic identifier and password."}
          </p>
          <LoginForm
            hosted={hosted} demo={demoMode || hosted}
            choices={demoMode || hosted ? accountChoices() : []}
            enabled={Boolean(store)}
            external={!!store?.external}
          />
          <div className="privacy-note">
            <ShieldCheck size={19} />
            <span>
              This preview uses synthetic accounts only. Do not enter
              institutional credentials or real student data.
            </span>
          </div>
        </div>
        <footer>SIET Department Management System · v{version}</footer>
      </section>
    </main>
  );
}
