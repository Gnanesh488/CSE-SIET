import { redirect } from "next/navigation";
import { hosted, demoMode, getStore, sessionToken } from "@/server/auth/runtime";
import Workspace from "./workspace";
export const dynamic = "force-dynamic";

export default async function WorkspacePage() {
  const store = await getStore();
  const token = await sessionToken();
  const session = store?.read(token);
  if (!store || !session) redirect("/login");
  const dashboard = store.overview(token, session.csrf);
  const notices = store.weekUpdates(token) ?? [];
  return <Workspace demo={demoMode} hosted={hosted} initial={session} external={store.external}
    attendanceEnabled={store.hasAttendance(token)} dashboard={dashboard} notices={notices} />;
}
