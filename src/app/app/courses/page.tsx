import { redirect } from "next/navigation";
import { getStore, sessionToken } from "@/server/auth/runtime";
import Courses from "./courses";
import "../records/records.css";
import "./courses.css";
export const dynamic = "force-dynamic";
export default async function CoursesPage() {
  const store = await getStore(),
    token = await sessionToken(),
    session = store?.read(token);
  if (!store || !session) redirect("/login");
  const view = store.courses(token);
  if (!view) redirect("/app");
  return <Courses session={session} initial={view} key={session.csrf} />;
}
