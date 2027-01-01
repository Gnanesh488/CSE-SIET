import {redirect} from "next/navigation";
import {getStore} from "@/server/auth/runtime";
import Family from "./family";
import "../app/tools/tools.css";

export default async function FamilyPage(){
  const store=await getStore();
  if(!store||store.external)redirect("/login");
  return <Family/>;
}
