"use client";
import { useState, type FormEvent } from "react";
import { availableResponsibilities, expiryIST, responsibilityLabel } from "@/shared/responsibilities";
import { ROLE_LABELS, type Role } from "@/server/auth/domain";
import type { Directory, DirectoryFilter } from "@/server/auth/policy";

export function Access({ csrf }: { csrf: string }) {
  const [data, setData] = useState<Directory>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [ending, setEnding] = useState(false);
  const [selected, setSelected] = useState("");
  const [action, setAction] = useState("grant");
  const target = data?.accounts.find((a) => a.identifier === selected);
  const [selectedRole, setRole] = useState<Role>();
  const role = selectedRole && target?.options.includes(selectedRole) ? selectedRole : target?.options[0];
  const options = role && target ? availableResponsibilities(role, target.roles) : [];
  const until = (n: number) => new Date(n).toLocaleString("en-IN", {timeZone:"Asia/Kolkata"}) + " IST";
  const expiring = data?.accounts.flatMap(person => person.roles.flatMap(g =>
    g.expires !== undefined && g.expires <= data.asOf + 7 * 86400000
      ? [{person,grant:g,expires:g.expires}] : []
  )).sort((a,b) => a.expires - b.expires) ?? [];
  function selectAccount(identifier:string) {
    setSelected(identifier);
    setRole(undefined);
    setAction("grant");
    setNotice("");
    setError("");
  }
  const removable =
    target?.roles.filter((g) => g.role !== "student" && g.role !== "faculty") ??
    [];
  async function update(event?: FormEvent<HTMLFormElement>, filter?: DirectoryFilter) {
    event?.preventDefault();
    const form = event?.currentTarget;
    const input = form ? Object.fromEntries(new FormData(form)) : undefined;
    const body = filter ? { action: "search", ...filter } : input && {
      ...input,
      action: target ? action : "provision",
      revision: target?.revision,
      identifier: target?.identifier ?? input.identifier,
      expires: input.expires ? expiryIST(String(input.expires)) : undefined,
    };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await fetch("/api/v1/accounts", {
        method: body ? "POST" : "GET",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(body),
        cache: "no-store",
      });
      const payload = await result.json();
      if (!result.ok) {
        setError(payload.error);
        if (!body) setData(undefined);
        return;
      }
      setData(payload);
      setQuery(payload.query);
      setEnding(payload.ending);
      if (filter) {
        setSelected("");
        setRole(undefined);
        setAction("grant");
      }
      if (
        !form &&
        selected &&
        !payload.accounts.some(
          (a: { identifier: string }) => a.identifier === selected,
        )
      )
        setSelected("");
      if (form) {
        form.reset();
        setSelected("");
        setNotice(
          "Change recorded. Any setup credentials are in the private development outbox.",
        );
      }
    } catch {
      setError("Could not reach the directory. Refresh before retrying.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="info-card release-card access">
      <div className="access-heading">
        <h2>Access management</h2>
        <button className="secondary" disabled={busy} onClick={() => update(undefined, data ? {query:data.query, page:data.page, ending:data.ending} : undefined)}>
          {data ? "Refresh" : "Open directory"}
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {data && (
        <>
          <p>
            Privileged changes require an administrator sign-in within the last
            five minutes.
          </p>
          <form role="search" onSubmit={e => {
            e.preventDefault();
            void update(undefined, { page: 1, query, ending });
          }}>
            <label htmlFor="directory-search">Find by name or identifier</label>
            <input type="search" id="directory-search" maxLength={100} value={query}
              disabled={busy} onChange={e => setQuery(e.target.value)} />
            <label>
              <input type="checkbox" disabled={busy} checked={ending}
                onChange={e => setEnding(e.target.checked)} /> Roles ending within 7 days
            </label>
            <button className="secondary" disabled={busy}>Search directory</button>
            <button className="secondary" type="button" disabled={busy}
              onClick={() => update(undefined, { page: 1, query: "", ending: false })}>Clear filters</button>
          </form>
          <p role="status">{data.total} matching {data.total === 1 ? "account" : "accounts"} · Page {data.page} of {data.pages}</p>
          {data.pages > 1 && <div>
            {[-1, 1].map(delta => <button key={delta} type="button" className="secondary"
              disabled={busy || data.page + delta < 1 || data.page + delta > data.pages}
              onClick={() => update(undefined, { page: data.page + delta, query: data.query, ending: data.ending })}>
              {delta < 0 ? "Previous page" : "Next page"}
            </button>)}
          </div>}
          {expiring.length > 0 && <details>
            <summary>Assignments ending within 7 days on this page ({expiring.length})</summary>
            <ul>
              {expiring.map(({person,grant,expires}) => <li key={grant.id}>
                <button type="button" className="secondary" disabled={busy}
                  onClick={() => selectAccount(person.identifier)}>{person.identifier}</button>{" "}
                {ROLE_LABELS[grant.role]} · {grant.scope && responsibilityLabel(grant.role,grant.scope)} · {until(expires)}
              </li>)}
            </ul>
          </details>}
          <label htmlFor="person">Account</label>
          <select
            id="person"
            value={selected}
            disabled={busy}
            onChange={e => selectAccount(e.target.value)}
          >
            <option value="">Create a synthetic account</option>
            {data.accounts.map((a) => (
              <option key={a.identifier} value={a.identifier}>
                {a.name} · {a.identifier}
                {a.disabled ? " · Inactive" : ""}
              </option>
            ))}
          </select>
          {target && (
            <ul>
              {target.roles.map((g) => (
                <li key={g.id}>
                  {ROLE_LABELS[g.role]} · {g.department?.code ?? "Institution"}{" "}
                  {g.scope && " · " + responsibilityLabel(g.role,g.scope)}{" "}
                  {g.expires &&
                    " · Until " + until(g.expires)}
                </li>
              ))}
            </ul>
          )}
          {(!target || target.editable) && (
            <form key={selected + action} onSubmit={update}>
              {target ? (
                <label>
                  Action
                  <select
                    value={action}
                    onChange={(e) => setAction(e.target.value)}
                  >
                    <option value="grant">Assign temporary role</option>
                    {removable.length > 0 && target.roles.length > 1 && (
                      <option value="revoke">Revoke role</option>
                    )}
                    <option value="reset">Issue temporary password</option>
                    <option value="deactivate">Deactivate account</option>
                  </select>
                </label>
              ) : (
                <>
                  <label>
                    Identifier
                    <input
                      required
                      name="identifier"
                      pattern="[a-zA-Z0-9\-]+"
                      maxLength={64}
                    />
                  </label>
                  <label>
                    Display name
                    <input required name="name" maxLength={80} />
                  </label>
                  <label>
                    Base role
                    <select name="role">
                      <option value="student">Student</option>
                      <option value="faculty">Faculty</option>
                    </select>
                  </label>
                </>
              )}
              {target &&
                action === "grant" &&
                (target.options.length ? (
                  <>
                    <label>
                      Role
                      <select aria-label="Role" name="role" value={role} onChange={e => setRole(e.target.value as Role)}>
                        {target.options.map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABELS[role]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label key={role}>
                      {options.length ? "Responsibility" : "Appointment label"}
                      {options.length ? (
                        <select aria-label="Responsibility" name="scope" required defaultValue="">
                          <option value="">Choose a responsibility</option>
                          {options.map(([code, description]) =>
                            <option key={code} value={code}>{description}</option>)}
                        </select>
                      ) : <input name="scope" required maxLength={100} />}
                    </label>
                    {role === "mentor" && <p>Assign students separately in the workspace.</p>}
                    {role === "lab" && <p>Access to equipment requires a laboratory assignment.</p>}
                    <label>
                      Expires at (IST)
                      <input name="expires" type="datetime-local" required />
                    </label>
                  </>
                ) : (
                  <p>No additional roles are available for this account.</p>
                ))}
              {target && action === "revoke" && (
                <label>
                  Role to revoke
                  <select name="grantId" required>
                    {removable.map((g) => (
                      <option key={g.id} value={g.id}>
                        {ROLE_LABELS[g.role]}
                        {g.scope ? " · " + responsibilityLabel(g.role,g.scope) : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {(!target || action !== "grant" || target.options.length > 0) && (
                <>
                  <label>
                    Reason
                    <input
                      name="reason"
                      required
                      minLength={3}
                      maxLength={200}
                    />
                  </label>
                  {action === "deactivate" && target && (
                    <label>
                      <input type="checkbox" required /> I confirm this account
                      should lose access.
                    </label>
                  )}
                  <button className="primary" disabled={busy}>
                    {target ? "Apply change" : "Create account"}
                  </button>
                </>
              )}
            </form>
          )}
          <h3>Recent access changes</h3>
          {data.audit.length === 0 && <p>No changes recorded.</p>}
          {data.audit.map((e, i) => (
            <p key={i}>
              {until(e.at)} · {e.actor} · {e.action} ·{" "}
              {e.subject}{e.role && " · " + ROLE_LABELS[e.role]}
              {e.scope && e.role && " · " + responsibilityLabel(e.role,e.scope)}
              {e.expires && " · Until " + until(e.expires)} · {e.reason}
            </p>
          ))}
        </>
      )}
    </section>
  );
}
