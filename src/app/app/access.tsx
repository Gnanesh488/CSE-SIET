"use client";
import { useState, type FormEvent } from "react";
import { ROLE_LABELS } from "@/server/auth/domain";
import type { Directory } from "@/server/auth/policy";

export function Access({ csrf }: { csrf: string }) {
  const [data, setData] = useState<Directory>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState("");
  const [action, setAction] = useState("grant");
  const target = data?.accounts.find((a) => a.identifier === selected);
  const removable =
    target?.roles.filter((g) => g.role !== "student" && g.role !== "faculty") ??
    [];
  async function update(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const form = event?.currentTarget;
    const input = form ? Object.fromEntries(new FormData(form)) : undefined;
    const body = input && {
      ...input,
      action: target ? action : "provision",
      revision: target?.revision,
      identifier: target?.identifier ?? input.identifier,
      expires: input.expires ? Date.parse(String(input.expires)) : undefined,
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
        <button className="secondary" disabled={busy} onClick={() => update()}>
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
          <label htmlFor="person">Account</label>
          <select
            id="person"
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setAction("grant");
              setNotice("");
              setError("");
            }}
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
                  {g.scope && " · " + g.scope}{" "}
                  {g.expires &&
                    " · Until " + new Date(g.expires).toLocaleString()}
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
                      <select name="role">
                        {target.options.map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABELS[role]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Responsibility or activity
                      <input
                        name="scope"
                        list="grant-scopes"
                        required
                        maxLength={100}
                      />
                      <datalist id="grant-scopes">
                        {[
                          "reports:review", "obe:manage","audit:manage","nba:coordinate","naac:coordinate","budget:manage",
                          "inventory:manage",
                          "documents:manage",
                          "meetings:manage",
                          "notices:publish",
                          "calendar:manage",
                          "records:prepare",
                          "timetable:prepare",
                          "courses:prepare",
                          "academics:prepare",
                          "projects:manage",
                          "placements:manage",
                          "activities:manage",
                          "exams:manage",
                          "parents:verify",
                        ].map((s) => (
                          <option value={s} key={s} />
                        ))}
                      </datalist>
                    </label>
                    <label>
                      Expires at (local time)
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
                        {g.scope ? " · " + g.scope : ""}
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
              {new Date(e.at).toLocaleString()} · {e.actor} · {e.action} ·{" "}
              {e.subject} · {e.reason}
            </p>
          ))}
        </>
      )}
    </section>
  );
}
