import {checkOrigin,getStore,json,readBody,sessionToken} from "@/server/auth/runtime";
import {RecordError} from "@/server/records/register";
import type {Tool} from "@/shared/tools";

const denied=()=>json({error:"Access unavailable. Check your role and sign in again."},403);
export async function GET(request:Request){
  const store=await getStore();
  const page=store?.tool(await sessionToken(),request.headers.get("x-csrf-token")??"",
    new URL(request.url).searchParams.get("view") as Tool);
  return page?json(page):denied();
}
export async function POST(request:Request){
  try{
    const store=await getStore(),token=await sessionToken(),csrf=request.headers.get("x-csrf-token");
    if(!store||store.external||!checkOrigin(request)||!csrf||store.read(token)?.csrf!==csrf)return denied();
    const b=await readBody(request,64000);
    if(!b)return json({error:"Check the form size and try again."},400);
    return json(await store.updateTool(token,csrf,b));
  }catch(e){
    return e instanceof RecordError?json({error:e.message},400):json({error:"Update not confirmed. Please refresh."},503);
  }
}
