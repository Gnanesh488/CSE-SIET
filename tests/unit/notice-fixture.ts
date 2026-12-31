import { hash } from "@/server/campus/core";
import type { State } from "@/server/auth/policy";

export function families(count = 12, channels = "SMS"): State {
  const state: State = {accounts:[],audit:[],register:{events:[],batches:[],people:[]},
    campus:{receipts:{},events:[]}};
  for(let i=0;i<count;i++) {
    const ref = "child-" + i;
    const contact = {guardian:"Test family " + i,guardianPhone:"0000000000"};
    state.register!.people.push({id:ref,kind:"student",revision:1,
      data:{semester:"3",status:"active"},contact,history:[]});
    const base = {ref,by:"hod",person:"",files:[],at:5};
    state.campus!.events.push(
      {...base,id:"consent-"+i,kind:"consent",v:{consent:"Granted",language:"English",channels,
        topics:"Announcements",snapshot:hash([contact.guardian,contact.guardianPhone])}},
      {...base,id:"notice-"+i,kind:"notice",v:{body:"Private synthetic academic summary " + i}},
    );
  }
  return state;
}
