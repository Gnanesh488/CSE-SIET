// Send a signal only. Account details, cookies and CSRF values stay private.
// Reuse the channel so the initiating window does not receive its own event.
let channel: BroadcastChannel | undefined;
function sessionChannel() {
  if (typeof BroadcastChannel === "undefined") return;
  return channel ??= new BroadcastChannel("siet-session-change");
}

export function notifySessionChange() {
  sessionChannel()?.postMessage("changed");
}

export function onSessionChange(close: () => void) {
  const bus = sessionChannel();
  bus?.addEventListener("message", close);
  return () => bus?.removeEventListener("message", close);
}
