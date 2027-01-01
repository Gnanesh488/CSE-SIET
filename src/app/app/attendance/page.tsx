import { redirect } from "next/navigation";
import { getStore, sessionToken } from "@/server/auth/runtime";
import Register from "./register";
import "../records/records.css";
import "./attendance.css";
export const dynamic = "force-dynamic";
export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const store = await getStore(),
    token = await sessionToken(),
    session = store?.read(token);
  if (!store || !session) redirect("/login");
  const initial = store.attendance(token);
  if (!initial) redirect("/app");
  const requests = (await searchParams).tab === "requests";
  return <Register linked={store.external} initial={initial} csrf={session.csrf} requests={requests}
    key={session.csrf + String(requests)} />;

}
