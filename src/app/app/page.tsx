import { redirect } from "next/navigation";
import { demoMode, getSession, getStore } from "@/server/auth/runtime";
import Workspace from "./workspace";
export const dynamic = "force-dynamic";
export default async function WorkspacePage() {
  const session = await getSession();
  if (!session) redirect("/login");
  return <Workspace demo={demoMode} initial={session} external={!!(await getStore())?.external} />;
}
