import type { Connected } from "../auth/connected";
import { normalizeIdentifier } from "../auth/domain";

export function testAccount(raw: unknown) {
  const row = raw as Record<string,unknown> | null;
  if (!row || !row.identifier || typeof row.identifier !== "string" || normalizeIdentifier(row.identifier) !== row.identifier ||
      typeof row.password !== "string" || !row.password || row.password.length > 128 ||
      (row.role !== "student" && row.role !== "hod" && row.role !== "faculty" && row.role !== "coordinator") ||
      ((row.role === "hod" || row.code !== undefined) &&
       (typeof row.code !== "string" || !/^\d{6}$/.test(row.code))))
    throw Error("Invalid synthetic sign-in input.");
  return { identifier:row.identifier, password:row.password, role:row.role, code:row.code };
}

// The caller supplies a fresh connection restricted to a pinned identity.
// Never return a token, identifier, personal record or provider error.
export async function verifySession(app: Connected, input: unknown, attendance=false, studentProgress=true, assessment=false) {
  const account = testAccount(input);
  if ((account.role==="faculty" && !attendance && !assessment) ||
      (account.role==="coordinator" && !assessment)) throw Error("Register binding required.");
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
        summary.unlinked.length || app.records(token) || app.directory(token))
      throw Error("Unexpected dashboard access.");
    const book=app.assessments(token);
    const mode=account.role==="hod" || account.role==="coordinator" ? "review" : account.role;
    if (assessment ? !book || book.mode!==mode || !book.courses.length : book!==null)
      throw Error("Unexpected assessment access.");
    if (book?.mode==="student" && book.courses.some(c=>c.students.length!==1 ||
        c.components.some(t=>Object.keys(t.rows).some(id=>id!==c.students[0].id) ||
          Object.values(t.rows).some(row=>row.draft || row.history.some(h=>h.by || h.reason || h.source)))))
      throw Error("Unexpected assessment projection.");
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
    if (!ended || app.read(token) || app.assessments(token) || app.attendance(token) || app.overview(token,csrf) || app.studentStatement(token,csrf))
      throw Error("Session remained active.");
  }
  return {role:account.role, subjects,...(assessment ? {assessmentRead:true}:{}),...(attendance ? {attendanceRead:true}:{}), signIn:true, restrictedAccess:true, logout:true};
}
