import {redirect} from "next/navigation";
import {getStore,sessionToken} from "@/server/auth/runtime";
import type {Tool} from "@/shared/tools";
import Panel from "./panel";
import "./tools.css";

export default async function Page({searchParams}:{searchParams:Promise<{view?:string}>}){
  const store=await getStore(),token=await sessionToken(),session=store?.read(token);
  if(!store||!session)redirect("/login");
  const view=store.tool(token,session.csrf,(await searchParams).view as Tool);
  if(!view)redirect("/app");
  return <Panel key={session.csrf+view.tool} initial={view} csrf={session.csrf}/>;
}
