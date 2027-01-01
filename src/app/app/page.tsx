import { redirect } from "next/navigation";
import { demoMode, getStore, sessionToken } from "@/server/auth/runtime";
import Workspace from "./workspace";
export const dynamic = "force-dynamic";

export default async function WorkspacePage() {
  const store = await getStore();
  const token = await sessionToken();
  const session = store?.read(token);
  if (!store || !session) redirect("/login");
  const dashboard = store.overview(token, session.csrf);
  const notices = store.weekUpdates(token) ?? [];
  return <Workspace demo={demoMode} initial={session} external={store.external}
    assessmentsEnabled={store.hasAssessments(token)} attendanceEnabled={store.hasAttendance(token)} studentProgress={store.hasStudentProgress(token, session.csrf)} dashboard={dashboard} notices={notices} />;
}
