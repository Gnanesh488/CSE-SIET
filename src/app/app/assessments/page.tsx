import { redirect } from "next/navigation";
import { getStore, sessionToken } from "@/server/auth/runtime";
import Assessments from "./assessments";
import "../records/records.css";
import "./assessments.css";
export const dynamic = "force-dynamic";
export default async function AssessmentsPage() {
  const store = await getStore(),
    token = await sessionToken(),
    session = store?.read(token);
  if (!store || !session) redirect("/login");
  const initial = store.assessments(token);
  if (!initial) redirect("/app");
  return (
    <Assessments initial={initial} csrf={session.csrf} key={session.csrf} />
  );
}
