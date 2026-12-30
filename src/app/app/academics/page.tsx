import { redirect } from "next/navigation";
import { getStore, sessionToken } from "@/server/auth/runtime";
import Academics from "./academics";
import "../records/records.css";
import "./academics.css";
export const dynamic = "force-dynamic";
export default async function AcademicPage() {
  const store = await getStore(),
    token = await sessionToken(),
    session = store?.read(token);
  if (!store || !session) redirect("/login");
  const view = store.academicView(token);
  if (!view) redirect("/app");
  return <Academics session={session} initial={view} key={session.csrf} />;
}
