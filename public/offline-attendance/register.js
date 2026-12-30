// Only the session-bound encryption handle is available here. Server credentials
// and the ability to decrypt submitted drafts remain in the signed-in app.
const byId = id => document.getElementById(id);
const unlock = byId("unlock"), sheet = byId("sheet"), marks = byId("marks");
const notice = text => { byId("notice").textContent = text; };
const enc = new TextEncoder();
const name = "siet-attendance-v1";
let selected, roster, timer, queued = false, epoch = 0;

function lock(message) {
  epoch++;
  selected = roster = undefined;
  clearTimeout(timer);
  byId("students").replaceChildren();
  byId("title").textContent = byId("timing").textContent = "";
  sheet.hidden = true;
  unlock.reset();
  unlock.hidden = queued;
  notice(message);
}
function storage(work) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 2);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(["kit","queue"], "readwrite");
      const kit = tx.objectStore("kit");
      const read = kit.get("selected");
      let result;
      read.onsuccess = () => {
        const row = read.result;
        if (row && row.expires <= Date.now()) kit.delete("selected");
        else if (row) result = work(row, kit, tx.objectStore("queue"));
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
function render(data) {
  const container = byId("students");
  byId("title").textContent = data.label;
  byId("timing").textContent = "Queue before " +
    new Date(Math.min(data.due,selected.expires)).toLocaleString("en-IN", {timeZone:"Asia/Kolkata"}) + " IST";
  for (const pupil of data.roster) {
    const group = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = pupil.usn + " · " + pupil.name;
    group.append(legend);
    for (const period of data.periods) {
      const label = document.createElement("label");
      label.textContent = period;
      const select = document.createElement("select");
      select.required = true;
      select.append(new Option("Select",""),new Option("Present","P"),new Option("Absent","A"));
      label.append(select);
      group.append(label);
    }
    container.append(group);
  }
  unlock.hidden = true;
  sheet.hidden = false;
  notice("Mark every period. Changes are saved only when queued.");
}
const aad = row => enc.encode(row.id + "|" + row.expires);
unlock.onsubmit = async event => {
  event.preventDefault();
  const attempt = ++epoch;
  const pass = unlock.querySelector("input").value;
  unlock.reset();
  try {
    const row = await storage(value => value);
    if (!row) return lock("No prepared class. Return online to prepare a register.");
    const material = await crypto.subtle.importKey("raw",enc.encode(pass),"PBKDF2",false,["deriveKey"]);
    const key = await crypto.subtle.deriveKey(
      {name:"PBKDF2",salt:row.salt,iterations:600000,hash:"SHA-256"},
      material,{name:"AES-GCM",length:256},false,["decrypt"]);
    const bytes = await crypto.subtle.decrypt(
      {name:"AES-GCM",iv:row.iv,additionalData:aad(row)},key,row.cipher);
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (attempt !== epoch) return;
    if (Date.now() < data.opens) return lock("This class has not started yet.");
    const remaining = Math.min(row.expires, data.due) - Date.now();
    if (remaining <= 0) return lock("This register has expired. Reconnect to review.");
    selected = row;
    roster = data;
    timer = setTimeout(() => {
      lock("This register has expired. Reconnect to review.");
      void storage(() => null).catch(() => {});
    },remaining);
    render(data);
  } catch {
    if (attempt === epoch) lock("Cannot unlock. Check the passphrase or prepare the roster again.");
  }
};
byId("present").onclick = () => {
  for (const select of marks.querySelectorAll("select")) select.value = "P";
};
byId("lock").onclick = () => lock("Register locked.");
marks.onsubmit = async event => {
  event.preventDefault();
  const row = selected, data = roster;
  if (!row || !data || Date.now() >= Math.min(row.expires, data.due))
    return lock("Expired. Return online to review.");
  byId("queue").disabled = true;
  try {
    const groups = marks.querySelectorAll("fieldset");
    const values = Object.fromEntries(data.roster.map((p,i) => [
      p.id, Array.from(groups[i].querySelectorAll("select"), s => s.value).join(""),
    ]));
    const op = {session:data.session,base:data.base,key:row.id,action:"submit",marks:values,reason:""};
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt(
      {name:"AES-GCM",iv,additionalData:aad(row)},row.writer,
      enc.encode(JSON.stringify({op,label:data.label,send:true})));
    const added = await storage((current, kit, queue) => {
      if (selected !== row || current.id !== row.id || Date.now() >= data.due) return false;
      queue.add({id:row.id,expires:row.expires,iv,cipher});
      kit.delete("selected");
      return true;
    });
    if (!added) return lock("Roster changed or expired. Recheck online.");
    queued = true;
    lock("Attendance queued on this device. Reconnect before session expiry to sync.");
  } catch {
    notice("Could not save. Check device storage and retry before leaving.");
  } finally {
    byId("queue").disabled = false;
  }
};
if ("BroadcastChannel" in window) {
  const bus = new BroadcastChannel(name);
  bus.onmessage = () => lock("Session ended. Return online to sign in.");
}
window.addEventListener("pagehide", () => lock("Register locked."));
window.addEventListener("online", () => {
  if (queued) location.replace("/app/attendance");
});
void storage(() => null).catch(() => {});
