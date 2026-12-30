import { redirect } from "next/navigation";
import { getStore, sessionToken } from "@/server/auth/runtime";
import Timetable from "./timetable";
import "../records/records.css";
import "./timetable.css";
export const dynamic = "force-dynamic";
export default async function TimetablePage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const store = await getStore(),
    token = await sessionToken(),
    session = store?.read(token);
  if (!store || !session) redirect("/login");
  const { week } = await searchParams;
  const valid =
    typeof week === "string" &&
    /^(19|20|21)\d\d-\d\d-\d\d$/.test(week) &&
    Number.isFinite(Date.parse(week)) &&
    new Date(week).toISOString().slice(0, 10) === week;
  const view = store.schedule(token, valid ? week : undefined);
  if (!view) redirect("/app");
  return (
    <Timetable
      session={session}
      initial={view}
      key={session.csrf + view.week}
    />
  );
}
