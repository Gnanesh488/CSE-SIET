import { redirect } from "next/navigation";
import { getStore, sessionToken } from "@/server/auth/runtime";
import Centre from "./centre";
import "./reports.css";
export const dynamic = "force-dynamic";
export default async function Reports() {
  const store = getStore(),
    token = await sessionToken(),
    session = store?.read(token);
  if (!session || !store) redirect("/login");
  if (store.external) redirect("/app");
  return <Centre key={session.csrf} csrf={session.csrf} initial={store.reportCentre(token, session.csrf)} name={session.name} role={session.active.role} />;
}
