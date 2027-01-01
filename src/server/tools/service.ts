import {requireThat as check,type Actor} from "../records/register";
import type {State} from "../auth/policy";
import {hash,inputs} from "../campus/core";
import {toolsFor,type Tool} from "@/shared/tools";
import {workspace} from "./base";
import {incidents,staff,evaluation} from "./people";
import {classroom,online} from "./teaching";
import {families} from "./family";
const builders={staff,incidents,evaluation,classroom,online,families};

export function buildTool(state:State,a:Actor,now:number,tool:Tool){
  const space=workspace(state,a,now,tool);
  builders[tool](space);
  return space;
}
export function changeTool(state:State,a:Actor,now:number,b:Record<string,unknown>){
  const tool=b.tool as Tool;
  check(toolsFor(a.active).includes(tool)&&typeof b.key==="string"&&/^[\w-]{16,80}$/.test(b.key)&&typeof b.id==="string");
  const id=hash(["tools",a.active.id,a.account.id,b.key]);
  const signature=hash(b);
  const {commands,page}=buildTool(state,a,now,tool);
  const prior=state.campus?.receipts[id];
  if(prior){check(signature===prior);return page;}
  const command=commands.get(b.id);
  check(command,"This action has expired or changed. Refresh to see the latest records.");
  command.run(inputs(command.fields,b.values,[]));
  const store=state.campus;
  check(store);
  store.receipts[id]=signature;
  state.audit.push({actor:a.account.identifier,at:now,department:a.active.department!.id,role:a.active.role,
    action:tool+"."+b.id.split(":")[0],subject:store.events.at(-1)!.id,reason:"Department action recorded"});
  check(Buffer.byteLength(JSON.stringify(state))<=200*1024*1024,"Local storage limit reached.");
  return {...buildTool(state,a,now,tool).page,secret:page.secret};
}
