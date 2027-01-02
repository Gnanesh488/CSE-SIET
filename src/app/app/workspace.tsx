import type { PublicSession } from "@/server/auth/domain";
import type { Overview } from "@/server/integration/overview";
import type { Notice } from "@/shared/timetable";
import { Access } from "./access";
import OverviewPanel from "./overview";
import "./overview.css";
import "./dashboard.css";

export default function Workspace({initial,dashboard,external,demo,hosted,notices,attendanceEnabled}:{
  initial:PublicSession; dashboard:Overview|null; external:boolean; demo:boolean; hosted:boolean;
  notices:Notice[]; attendanceEnabled:boolean;
}) {
  const {active,csrf}=initial;
  return <main className="dashboard">
    {dashboard ? <OverviewPanel initial={dashboard} csrf={csrf} readOnly={external}
      hour={Number(new Intl.DateTimeFormat("en-GB",{hour:"2-digit",timeZone:"Asia/Kolkata"}).format(new Date()))} name={initial.name} grant={active} notices={notices} attendanceEnabled={attendanceEnabled}/>
      : <section className="dash-panel"><h1>Welcome, {initial.name}</h1>
          <p>No academic overview is available for this account.</p></section>}
    {!external && ["admin","hod"].includes(active.role) &&
      <div id="accounts"><Access key={active.id} csrf={csrf}/></div>}
    <footer className="demo-caption">{hosted ? "HOSTED DEMO / FICTIONAL RECORDS" : demo ? "LOCAL DEMO / FICTIONAL RECORDS" :
      external ? "Linked sandbox · 5-minute session · Synthetic records only" :
      "Local preview · Synthetic records only"}</footer>
  </main>;
}
