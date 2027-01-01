import type { Connected } from "../auth/connected";
import { normalizeIdentifier } from "../auth/domain";

export function testAccount(raw: unknown) {
  const row = raw as Record<string,unknown> | null;
  if (!row || !row.identifier || typeof row.identifier !== "string" || normalizeIdentifier(row.identifier) !== row.identifier ||
      typeof row.password !== "string" || !row.password || row.password.length > 128 ||
      (row.role !== "student" && row.role !== "hod" && row.role !== "faculty") ||
      ((row.role === "hod" || row.code !== undefined) &&
       (typeof row.code !== "string" || !/^\d{6}$/.test(row.code))))
    throw Error("Invalid synthetic sign-in input.");
  return { identifier:row.identifier, password:row.password, role:row.role, code:row.code };
}

// The caller supplies a fresh connection restricted to a pinned identity.
// Never return a token, identifier, personal record or provider error.
export async function verifySession(app: Connected, input: unknown, attendance=false, studentProgress=true) {
  const account = testAccount(input);
  if (account.role==="faculty" && !attendance) throw Error("Attendance binding required.");
  const auth = await app.login(account.identifier, account.password, account.code);
  if (!auth || typeof auth === "string") throw Error("Sign-in failed.");
  const {token,session} = auth;
  const {csrf} = session;
  let subjects = 0;
  try {
    if (session.active.role !== account.role || session.identifier !== account.identifier ||
        app.read(token)?.identifier !== account.identifier)
      throw Error("Unexpected identity.");
    const summary = app.overview(token,csrf);
    if (!summary || summary.students.length || summary.mentees.length || summary.mentors.length ||
        summary.unlinked.length || app.records(token) || app.assessments(token) || app.directory(token))
      throw Error("Unexpected dashboard access.");
    const register=app.attendance(token);
    if (attendance ? !register || register.mode!==account.role || !register.sheets.length :
        register!==null) throw Error("Unexpected attendance access.");
    const record = app.studentStatement(token,csrf);
    if (account.role === "student" && studentProgress) {
      subjects = record?.terms.reduce((sum,t)=>sum+t.subjects.length,0) ?? 0;
      if (!subjects) throw Error("Expected populated student record.");
    } else if (record) throw Error("Unexpected personal record.");
  } finally {
    const ended = await app.logout(token,csrf);
    if (!ended || app.read(token) || app.attendance(token) || app.overview(token,csrf) || app.studentStatement(token,csrf))
      throw Error("Session remained active.");
  }
  return {role:account.role, subjects,...(attendance ? {attendanceRead:true}:{}), signIn:true, restrictedAccess:true, logout:true};
}
