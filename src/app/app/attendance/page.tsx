import { redirect } from "next/navigation";
import { getStore, sessionToken } from "@/server/auth/runtime";
import Register from "./register";
import "../records/records.css";
import "./attendance.css";
export const dynamic = "force-dynamic";
export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[]; session?: string }>;
}) {
  const store = await getStore(),
    token = await sessionToken(),
    session = store?.read(token);
  if (!store || !session) redirect("/login");
  const initial = store.attendance(token);
  if (!initial) redirect("/app");
  const query = await searchParams;
  const requests = query.tab === "requests";
  const selected = initial.mode==="faculty" ? initial.sheets.find(s=>s.id===query.session)?.id : undefined;
  return <Register linked={store.external} initial={initial} csrf={session.csrf} requests={requests}
    selected={selected} key={session.csrf + String(requests) + (selected ?? "")} />;

}
