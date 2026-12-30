import { redirect } from "next/navigation";
import { getStore, sessionToken } from "@/server/auth/runtime";
import Records from "./records";
import "./records.css";
export const dynamic = "force-dynamic";
export default async function RecordPage() {
  const store = await getStore(),
    token = await sessionToken(),
    session = store?.read(token);
  if (!store || !session) redirect("/login");
  const data = store.records(token);
  if (!data) redirect("/app");
  return <Records initial={data} session={session} key={session.csrf} />;
}
