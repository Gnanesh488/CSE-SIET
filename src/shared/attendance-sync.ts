import type { AttendanceView, Operation } from "./attendance";

export type Draft = {
  op: Operation;
  label: string;
  send: boolean;
  error?: string;
  correction?: boolean;
};
export type SyncView = AttendanceView & { expires: number };
export class EndedSession extends Error {}
export class RetryLater extends Error {}

// A redirected sign-in page, proxy error or incomplete reply is never a receipt.
export async function acknowledgement(response: Response, session: Pick<SyncView, "mode" | "expires">) {
  if (response.status === 401 || response.status === 403) throw new EndedSession();
  if ([408, 425, 429, 503].includes(response.status)) throw new RetryLater();
  if (!response.ok && ![400, 409, 422].includes(response.status)) throw Error("Retry");
  const data = await response.json();
  if (!response.ok) {
    if (typeof data?.error !== "string" || !data.error.trim()) throw Error("Missing reason");
    return data.error as string;
  }
  const view = data?.view;
  if (!["applied", "duplicate"].includes(data?.result) || !view ||
      !Array.isArray(view.sheets) || !Array.isArray(view.tickets) || !Number.isFinite(view.now))
    throw Error("Missing receipt");
  if (view.mode !== session.mode || view.expires !== session.expires) throw new EndedSession();
  return view as SyncView;
}

// Save reviewable rejections, leave ambiguous writes intact and never change a
// submitted key. One invalid item must not prevent unrelated classes syncing.
export async function drain(
  items: Draft[],
  send: (op: Operation) => Promise<string>,
  queue: { remove: (key: string) => Promise<unknown>; hold: (draft: Draft) => Promise<unknown> },
  active: () => boolean,
) {
  let completed = 0, held = 0;
  const waiting = items.filter(d => d.send && !d.correction && d.op.action === "submit");
  for (const draft of waiting) {
    if (!active()) throw new EndedSession();
    try {
      const rejection = await send(draft.op);
      if (!active()) throw new EndedSession();
      if (rejection) {
        await queue.hold({ ...draft, send: false, error: rejection });
        held++;
      } else {
        await queue.remove(draft.op.key);
        completed++;
      }
    } catch (err) {
      if (err instanceof EndedSession) throw err;
      if (err instanceof RetryLater) break;
    }
  }
  return { completed, held, retry: waiting.length - completed - held };
}
