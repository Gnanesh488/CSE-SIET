import {checkOrigin,getStore,json,readBody} from "@/server/auth/runtime";
export async function POST(request:Request){
  const store=await getStore();
  const body=store&&!store.external&&checkOrigin(request)&&await readBody(request);
  const reply=body&&store?.family(body);
  return reply?json(reply):json({error:"Check the student ID and parent code, or ask the HOD for a new code."},403);
}
