/* eslint-disable @next/next/no-location-assign-relative-destination -- Full navigation clears old authentication context and router cache. */
"use client";
import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { Overview } from "@/server/integration/overview";
import type { Notice } from "@/shared/timetable";
import OverviewPanel from "./overview";
import "./overview.css";
import { ScheduleUpdates } from "./timetable/updates";
import { timetableAccess } from "@/shared/timetable";
import { allowed,qualityAreas } from "@/shared/campus";
import { notifySessionChange } from "./session-events";
import { responsibilityLabel } from "@/shared/responsibilities";
import { clearAttendance, hasOfflineWork } from "./attendance/vault";
import { courseAccess } from "@/shared/courses";
import { academicAccess } from "@/shared/academics";
import { access } from "@/shared/records";
import { Access } from "./access";
import {
  GraduationCap,
  ShieldCheck,
  LogOut,
  LayoutDashboard,
  UserRound,
  Building2,
  CircleCheck,
  ChevronDown,
} from "lucide-react";
import { ROLE_LABELS, type PublicSession } from "@/server/auth/domain";
// Avoid accepting role changes before the browser binds the change handler.
const subscribe = () => () => {};
export default function Workspace({
  initial,
  dashboard,
  studentProgress,
  assessmentsEnabled,
  attendanceEnabled,
  notices,
  demo,
  external,
}: {
  demo?: boolean;
  initial: PublicSession;
  dashboard: Overview | null;
  studentProgress: boolean;
  assessmentsEnabled: boolean;
  attendanceEnabled: boolean;
  notices: Notice[];
  external: boolean;
}) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const session = initial;
  const quality=qualityAreas.find(key=>allowed(session.active).includes(key))
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function action(path: "switch-context" | "logout", grantId?: string) {
    setBusy(true);
    setError("");
    try {
      const pending = await hasOfflineWork().catch(() => true);
      if (pending && !window.confirm(
        "Changing roles or signing out clears local attendance and diary drafts. Cancel to sync or review them first. Continue and clear local work?",
      )) return;
      const response = await fetch("/api/v1/auth/" + path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": session.csrf,
        },
        body: JSON.stringify(grantId ? { grantId } : {}),
      });
      if (response.status === 401) {
        window.location.assign("/login");
        return;
      }
      if (!response.ok) {
        setError("Request could not be completed. Refresh and try again.");
        return;
      }
      notifySessionChange();
      await clearAttendance();
      if (path === "logout") {
        window.location.assign("/login");
        return;
      }
      window.location.replace("/app");
    } catch {
      setError("Unable to reach the local server.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="workspace">
      <aside className="sidebar">
        <div className="wordmark">
          <span className="logo">
            <GraduationCap size={26} />
          </span>
          <span>
            SIET<small>CSE DEPARTMENT</small>
          </span>
        </div>
        <div className="nav-current">
          <LayoutDashboard size={20} /> Workspace
        </div>
        <div className="side-bottom">
          <ShieldCheck size={18} /> Synthetic development
        </div>
      </aside>
      <main className="workspace-main">
        <header className="topbar">
          {!external && access(session.active) ? (
            <Link className="secondary" prefetch={false} href="/app/records">
              {access(session.active) === "own"
                ? "My record"
                : "Records directory"}
            </Link>
          ) : (
            <span>Department workspace</span>
          )}
          <button
            className="secondary"
            onClick={() => action("logout")}
            disabled={!ready || busy}
          >
            <LogOut size={17} /> Sign out
          </button>
        </header>
        <div className="workspace-body">
          <p className="eyebrow dark">{demo ? "LOCAL DEMO / FICTIONAL RECORDS" : "WORKSPACE / OVERVIEW"}</p>
          <h1>Welcome, {session.name}</h1>
          <p className="muted">
            Manage your active role and department context.
          </p>
          <nav className="hub-nav" aria-label="Academic modules">
            {studentProgress && (
              <Link className="secondary" style={{ width: "fit-content", marginTop: 16 }}
                prefetch={false} href="/app/progress">My semester record</Link>
            )}
            {!external && (
              <Link className="secondary" style={{ width: "fit-content", marginTop: 16 }}
                prefetch={false} href="/app/reports">Reports and automation</Link>
            )}
            {" "}
            {!external && academicAccess(session.active) && (
              <Link
                className="secondary"
                style={{ width: "fit-content", marginTop: 16 }}
                prefetch={false}
                href="/app/academics"
              >
                {academicAccess(session.active) === "send"
                  ? "First-year handovers"
                  : "Academic structure"}
              </Link>
            )}
            {!external && courseAccess(session.active) && (
              <Link
                className="secondary"
                style={{ width: "fit-content", marginTop: 12 }}
                prefetch={false}
                href="/app/courses"
              >
                Subjects and teaching
              </Link>
            )}
            {!external && allowed(session.active).length > 0 && (
              <Link
                className="secondary"
                style={{ width: "fit-content", marginTop: 12 }}
                prefetch={false}
                href="/app/campus"
              >
                Academic services
              </Link>
            )}
            {!external && allowed(session.active).includes("notices") && (
              <Link
                className="secondary"
                style={{ width: "fit-content", marginTop: 12 }}
                prefetch={false}
                href={
                  "/app/campus?area=" +
                  (session.active.role === "lab"
                    ? "inventory"
                    : session.active.scope === "budget:manage"
                      ? "budget"
                      : session.active.scope === "inventory:manage"
                        ? "inventory"
                        : session.active.scope === "documents:manage"
                          ? "documents"
                          : "notices")
                }
              >
                Department administration
              </Link>
            )}
            {!external && quality && <Link className="secondary" style={{width:"fit-content",marginTop:12}} prefetch={false} href={"/app/campus?area="+quality}>{session.active.role==="student"?"Outcomes and surveys":"Accreditation and outcomes"}</Link>}
            {assessmentsEnabled && (
              <Link
                className="secondary"
                style={{ width: "fit-content", marginTop: 12 }}
                prefetch={false}
                href="/app/assessments"
              >
                Internal assessments
              </Link>
            )}
            {attendanceEnabled && (
              <Link
                className="secondary"
                style={{ width: "fit-content", marginTop: 12 }}
                prefetch={false}
                href="/app/attendance"
              >
                Attendance
              </Link>
            )}
            {!external && timetableAccess(session.active) && (
              <Link
                className="secondary"
                style={{ width: "fit-content", marginTop: 12 }}
                prefetch={false}
                href="/app/timetable"
              >
                Timetable
              </Link>
            )}
          </nav>
          {dashboard && (
            <OverviewPanel
              initial={dashboard}
              readOnly={external}
              key={"overview-" + session.active.id}
              csrf={session.csrf}
              role={session.active.role}
            />
          )}{" "}
          {!external &&
            ["student", "faculty"].includes(session.active.role) && (
              <ScheduleUpdates initial={notices} csrf={session.csrf} key={"schedule-" + session.active.id} />
            )}
          <div className="preview-banner">
            <CircleCheck size={23} />
            <div>
              <strong>
                {external
                  ? assessmentsEnabled ? "Linked academic sandbox · 5 minutes" : attendanceEnabled ? "Linked attendance sandbox · 5 minutes" : dashboard ? "Read-only linked sandbox · 5 minutes" : "Supabase sandbox session · 5 minutes"
                  : "Local synthetic session active"}
              </strong>
              <p>
                Synthetic data only. Production accounts and institutional
                records are disconnected.
              </p>
            </div>
          </div>
          <div className="context-grid">
            <section className="info-card">
              <div className="card-icon">
                <UserRound size={22} />
              </div>
              <h2>Active role</h2>
              <p className="card-value">{ROLE_LABELS[session.active.role]}</p>
              <p className="muted">Identifier: {session.identifier}</p>
            </section>
            <section className="info-card">
              <div className="card-icon">
                <Building2 size={22} />
              </div>
              <h2>Access context</h2>
              <p className="card-value">
                {session.active.department?.code ?? "Institution"}
              </p>
              <p className="muted">
                {session.active.department?.name ??
                  "Synthetic institution-level context"}
              </p>
            </section>
            <section className="info-card context-card">
              <div className="card-icon">
                <ShieldCheck size={22} />
              </div>
              <h2>Assigned contexts</h2>
              {session.active.scope && <p>{responsibilityLabel(session.active.role, session.active.scope)}</p>}
              {session.active.expires && <p>Assignment ends {new Date(session.active.expires).toLocaleString("en-IN", {timeZone:"Asia/Kolkata"})} IST</p>}
              <p className="muted">
                {session.grants.length === 1
                  ? "One assigned role."
                  : "Switch between your assigned roles."}
              </p>
              <label htmlFor="role-context">Role context</label>
              <div className="select-wrap">
                <select
                  id="role-context"
                  value={session.active.id}
                  disabled={!ready || busy || session.grants.length === 1}
                  onChange={(e) => action("switch-context", e.target.value)}
                >
                  {session.grants.map((grant) => (
                    <option key={grant.id} value={grant.id}>
                      {ROLE_LABELS[grant.role]} ·{" "}
                      {grant.department?.code ?? "Institution"}
                      {session.grants.filter((g) => g.role === grant.role)
                        .length > 1 && grant.scope
                        ? " · " + responsibilityLabel(grant.role,grant.scope)
                        : ""}
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} />
              </div>
            </section>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {!external && ["admin", "hod"].includes(session.active.role) && (
            <Access key={session.active.id} csrf={session.csrf} />
          )}
          <section className="info-card release-card">
            <h2>Current release</h2>
            <p>
              {external
                ? "Identity verification uses your linked Supabase sandbox. Account changes are disabled in this mode."
                : "Use your assigned role to access the department workspace. Account management is available to the HOD and Super Admin."}
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
