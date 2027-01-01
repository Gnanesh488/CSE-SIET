import type {State} from "../auth/policy";
import {activeGrant} from "../auth/policy";
import {requireThat as check, type Actor} from "../records/register";
import {context,type Context,type Values} from "../campus/core";
import {localDay} from "../academics/catalogue";
import {allowed,type Input} from "@/shared/campus";
import {toolsFor,type Action,type Card,type Tool,type ToolPage} from "@/shared/tools";

export function workspace(state:State,a:Actor,now:number,tool:Tool){
  check(activeGrant(a.account,a.active,now)&&toolsFor(a.active).includes(tool));
  const x=context(state,a,now,allowed(a.active)[0],localDay(now));
  const page:ToolPage={tool,today:x.today,intro:"",stats:[],actions:[],groups:[],now};
  const commands=new Map<string,{fields:Input[];run:(v:Values)=>void}>();
  function action(id:string,label:string,fields:Input[],run:(v:Values)=>void,confirm?:string):Action{
    check(!commands.has(id));
    commands.set(id,{fields,run});
    return {id,label,fields,confirm};
  }
  function add(label:string,card:Card){
    let group=page.groups.find(g=>g.label===label);
    if(!group){group={label,cards:[]};page.groups.push(group);}
    group.cards.push(card);
  }
  return {x,page,action,add,commands};
}
export type Space=ReturnType<typeof workspace>;

// One audience per authorized offering or practical group. Recheck membership on every read and write.
export function audiences(x:Context){
  return x.catalog.flatMap(({o,c,label,duties,roster})=>{
    if(o.closed || !c || !x.me || !roster.length)return [];
    const groups=x.faculty ? [...new Set(duties.map(d=>d.lab||""))]
      : x.student ? [...new Set(["",o.seats.find(s=>s.student===x.self)?.lab||""])] : [];
    return groups.flatMap(lab=>{
      const people=roster.filter(p=>!lab||o.seats.some(s=>s.student===p.id&&s.lab===lab));
      return people.length?[{id:o.id+"/"+lab,label:label+(lab?" · "+lab:""),people}]:[];
    });
  });
}
