import { redirect } from "next/navigation";
import { getStore, sessionToken } from "@/server/auth/runtime";
import Centre from "./centre";
import "./reports.css";
export const dynamic = "force-dynamic";
export default async function Reports({ searchParams }: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const store = await getStore(),
    token = await sessionToken(),
    session = store?.read(token);
  if (!session || !store) redirect("/login");
  if (store.external) redirect("/app");
  const { tab } = await searchParams;
  const initialTab = tab === "history" ? "History" : tab === "schedules" ? "Schedules" : "Dashboard";
  return <Centre key={session.csrf + initialTab} initialTab={initialTab} csrf={session.csrf} initial={await store.reportCentre(token, session.csrf)} name={session.name} role={session.active.role} />;
}
