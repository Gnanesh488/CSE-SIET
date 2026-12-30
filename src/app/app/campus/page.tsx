import { redirect } from "next/navigation";
import { sessionToken, getStore } from "@/server/auth/runtime";
import { allowed, type Area } from "@/shared/campus";
import Desk from "./desk";
import "./campus.css";
export const dynamic = "force-dynamic";
export default async function AcademicServices({
  searchParams,
}: {
  searchParams: Promise<{ area?: string }>;
}) {
  const token = await sessionToken(),
    store = await getStore(),
    s = store?.read(token);
  if (!store || !s) redirect("/login");
  const area = (await searchParams).area as Area,
    areas = allowed(s.active);
  if (!areas.length || store.external) redirect("/app");
  const v = store.campus(token, s.csrf, areas.includes(area) ? area : areas[0]);
  if (!v) redirect("/app");
  return (
    <Desk
      initial={v.screen}
      csrf={s.csrf}
      key={s.csrf}
      name={s.name}
      role={s.active.role}
    />
  );
}
