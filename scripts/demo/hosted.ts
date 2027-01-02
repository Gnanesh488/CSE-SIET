import {academicDemo} from "./academics";
import {populateCampus} from "./campus";
import {populateTools} from "./tools";
import {reconcile} from "@/server/auth/recovery";
import type {State} from "@/server/auth/policy";

// Never import a user's local data or reuse a password from another instance.
export function hostedFixture(now: number) {
  const campus = populateCampus(academicDemo(now,"college"));
  const parentCodes = populateTools(campus);
  const state: State = JSON.parse(JSON.stringify(campus.state));
  state.audit.push({at:now,actor:"demo",subject:"CSE",action:"demo.hosted",reason:"Fictional hosted workspace"});
  const counts = reconcile(state);
  if (counts.students!==50 || counts.people!==60 || counts.accounts!==65 ||
      campus.credentials.length!==65 || Object.keys(parentCodes).length!==50)
    throw Error("Incomplete fictional roster.");
  return {state,credentials:campus.credentials,parentCodes,counts};
}
