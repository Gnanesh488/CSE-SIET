import { redirect } from "next/navigation";
import { getStore, sessionToken } from "@/server/auth/runtime";
import Register from "./register";
import "../records/records.css";
import "./attendance.css";
export const dynamic = "force-dynamic";
export default async function AttendancePage() {
  const store = await getStore(),
    token = await sessionToken(),
    session = store?.read(token);
  if (!store || !session) redirect("/login");
  const initial = store.attendance(token);
  if (!initial) redirect("/app");
  return <Register initial={initial} csrf={session.csrf} key={session.csrf} />;
}
