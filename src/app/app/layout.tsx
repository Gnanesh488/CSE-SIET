import { redirect } from "next/navigation";
import { getStore, sessionToken } from "@/server/auth/runtime";
import SessionBoundary from "./session-boundary";
import Navigation from "./navigation";
import "./navigation.css";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const store=await getStore();
  const token=await sessionToken();
  const session=store?.read(token);
  if (!store || !session) redirect("/login");
  return <SessionBoundary key={session.csrf} csrf={session.csrf} expires={session.expires}>
    <Navigation session={session} caps={{
      external:store.external, attendance:store.hasAttendance(token), assessments:store.hasAssessments(token),
      progress:store.hasStudentProgress(token,session.csrf),
    }} />
    {children}
  </SessionBoundary>;
}
