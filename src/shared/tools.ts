import type {Grant, Role} from "@/server/auth/domain";
import type {Input} from "./campus";

export const features={
  classroom:["Live classroom","Academics"],
  online:["Online exams","Academics"],
  staff:["Staff attendance","Department"],
  incidents:["Incidents & trends","Student & staff services"],
  evaluation:["Faculty reviews","Quality & development"],
  families:["Parent access","Student & staff services"],
} as const;
export type Tool=keyof typeof features;
const roles: Record<Tool, Role[]>={
  classroom:["faculty","student"],online:["faculty","student"],
  staff:["faculty","office","coordinator","lab","mentor","hod"],
  incidents:["faculty","hod","mentor"],evaluation:["faculty","hod"],families:["hod"]
};
export function toolsFor(g:Grant){
  return g.department?.id==="synthetic-cse" ?
    (Object.keys(features) as Tool[]).filter(t=>roles[t].includes(g.role)) : [];
}
export type Question={type:"Choice"|"Multiple"|"True or false"|"Short answer";prompt:string;options:string[];answer:string;points:number};
export type Action={id:string;label:string;fields:Input[];confirm?:string};
export type Card={
  title:string;sub?:string;status?:string;details?:string[];actions?:Action[];
  bars?:[string,number][];ends?:number;key?:string
};
export type ToolPage={
  tool:Tool;today:string;intro:string;stats:[string,string|number][];actions:Action[];
  groups:{label:string;cards:Card[]}[];bank?:Question[];secret?:string;now:number;
};
export type FamilyPage={name:string;semester:string;section:string;until:number;
  courses:{title:string;attendance?:string;marks?:string[]}[];messages:string[]};
