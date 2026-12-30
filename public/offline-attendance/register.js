// Only the session-bound encryption handle is available here. Server credentials
// and the ability to decrypt submitted drafts remain in the signed-in app.
const byId = id => document.getElementById(id);
const unlock = byId("unlock"), sheet = byId("sheet"), marks = byId("marks");
const notice = text => { byId("notice").textContent = text; };
const enc = new TextEncoder();
const name = "siet-attendance-v1";
const lesson = byId("lesson");
let selected, roster, week, reader, timer, queued = false, dirty = false, epoch = 0;
const stamp = ms => new Date(ms).toLocaleString("en-IN", {timeZone:"Asia/Kolkata"});
const open = data => data.roster && data.opens <= Date.now() && Date.now() < data.due;
function status(data) {
  if (data.queued) return "Queued on this device";
  if (!data.roster) return "View only";
  if (Date.now() >= data.due) return "Deadline passed";
  if (Date.now() < data.opens) return "Upcoming";
  return data.draft ? "Draft saved" : "Ready";
}

function lock(message) {
  epoch++;
  selected = roster = week = reader = undefined;
  dirty = false;
  byId("snapshot").textContent = "";
  lesson.replaceChildren();
  clearTimeout(timer);
  byId("students").replaceChildren();
  byId("title").textContent = byId("timing").textContent = "";
  marks.reset();
  sheet.hidden = true;
  unlock.reset();
  unlock.hidden = false;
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
  roster = data;
  dirty = false;
  clearTimeout(timer);
  const remaining = selected.expires - Date.now();
  if (remaining <= 0) return lock("Session expired. Return online.");
  const boundary = data.roster && (Date.now() < data.opens ? data.opens : data.due);
  timer = setTimeout(() => {
    if (Date.now() >= selected.expires) {
      lock("Session expired. Return online.");
      void storage(() => null).catch(() => {});
    } else render(data);
  }, boundary > Date.now() ? Math.min(remaining, boundary - Date.now()) : remaining);
  lesson.replaceChildren(...week.lessons.map(l => new Option(status(l) + " · " + l.label, l.session)));
  lesson.value = data.session;
  byId("snapshot").textContent = (week.prepared ? "Saved " + stamp(week.prepared) + " IST. " : "") +
    "Access expires " + stamp(selected.expires) + " IST. Check online for changes.";
  const container = byId("students");
  container.replaceChildren();
  byId("title").textContent = data.label;
  byId("timing").textContent = status(data) + (data.roster ?
    " · Sync by " + stamp(Math.min(data.due,selected.expires)) + " IST" : "");
  unlock.hidden = true;
  sheet.hidden = false;
  byId("hours").value = data.notes?.hours ?? "";
  byId("topics").value = data.notes?.notes ?? "";
  byId("entry").hidden = !open(data);
  if (!open(data)) return notice("Select another class or return online to refresh.");
  notice("Save a draft before switching classes. Queue completed attendance to sync online.");
  for (const [i, pupil] of data.roster.entries()) {
    const group = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = pupil.usn + " · " + pupil.name;
    group.append(legend);
    for (const [j, period] of data.periods.entries()) {
      const label = document.createElement("label");
      label.textContent = period;
      const select = document.createElement("select");
      select.required = true;
      select.append(new Option("Select",""),new Option("Present","P"),new Option("Absent","A"));
      select.value = data.draft?.[i]?.[j] ?? "";
      label.append(select);
      group.append(label);
    }
    container.append(group);
  }
}
function discard() {
  return !dirty || confirm("Discard unsaved marks? Saved drafts will be kept.");
}
lesson.onchange = () => {
  if (!discard()) lesson.value = roster.session;
  else render(week.lessons.find(item => item.session === lesson.value));
};
marks.oninput = marks.onchange = () => { dirty = true; };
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
      material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
    const bytes = await crypto.subtle.decrypt(
      {name:"AES-GCM",iv:row.iv,additionalData:aad(row)},key,row.cipher);
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (attempt !== epoch) return;
    const current = await storage(value => value);
    if (attempt !== epoch) return;
    if (current?.id !== row.id || current.revision !== row.revision)
      return lock("Register changed. Unlock again.");
    selected = row;
    reader = key;
    // Accept a previously prepared single-class register during the upgrade.
    week = data.lessons ? data : {selected:data.session, lessons:[{...data,key:row.id}]};
    render(week.lessons.find(item => item.session === week.selected));
  } catch {
    if (attempt === epoch) lock("Cannot unlock. Check the passphrase or prepare the roster again.");
  }
};
byId("present").onclick = () => {
  dirty = true;
  for (const select of marks.querySelectorAll("select")) select.value = "P";
};
byId("lock").onclick = () => { if (discard()) lock("Register locked."); };
function busy(value) {
  for (const el of sheet.querySelectorAll("button,select,input,textarea")) el.disabled = value;
}
async function seal(row, key, payload) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    {name:"AES-GCM",iv,additionalData:aad(row)},key,enc.encode(JSON.stringify(payload)));
  return {iv,cipher};
}
async function save(submit) {
  const row = selected, data = roster;
  if (!row || !data || !open(data) || Date.now() >= row.expires)
    return lock("Expired. Return online to review.");
  const values = Array.from(marks.querySelectorAll("fieldset"), group =>
    Array.from(group.querySelectorAll("select"), s => s.value));
  if (submit && values.some(group => group.includes(""))) return notice("Mark every period.");
  const hours = byId("hours").value;
  const notes = byId("topics").value.trim();
  if (submit && !!hours !== !!notes) return notice("Fill in both diary fields or leave both empty.");
  busy(true);
  try {
    const next = structuredClone(week);
    next.selected = data.session;
    const item = next.lessons.find(l => l.session === data.session);
    let envelope, diary;
    if (submit) {
      const op = {session:data.session,base:data.base,key:data.key,action:"submit",reason:"",
        marks:Object.fromEntries(data.roster.map((p,i) => [p.id,values[i].join("")]))};
      envelope = {id:data.key, expires:row.expires};
      Object.assign(envelope, await seal(envelope,row.writer,{op,label:data.label,send:true}));
      if (hours && notes) {
        diary = {id:"diary:" + data.key, expires:row.expires};
        Object.assign(diary, await seal(diary,row.writer,
          {slot:data.session,label:data.label,hours,notes}));
      }
      item.queued = true;
      delete item.notes;
      delete item.roster;
      delete item.draft;
    } else {
      item.draft = values;
      item.notes = {hours,notes};
    }
    const updated = {...row, revision:(row.revision ?? 0)+1, ...await seal(row,reader,next)};
    const added = await storage((current, kit, queue) => {
      if (selected !== row || current.id !== row.id || current.revision !== row.revision ||
          !open(data)) return false;
      if (envelope) queue.add(envelope);
      if (diary) kit.add(diary,diary.id);
      kit.put(updated,"selected");
      return true;
    });
    if (row !== selected) return;
    if (!added) return lock("Register changed or expired. Unlock again to review.");
    selected = updated;
    week = next;
    render(item);
    if (submit) {
      queued = true;
      lock("Attendance queued on this device. Unlock for another class or reconnect to sync.");
    } else notice("Draft saved on this device. Queue it before the deadline.");
  } catch {
    if (selected === row) notice("Could not save. Check device storage and retry before leaving.");
  } finally { busy(false); }
}
byId("save").onclick = () => save(false);
marks.onsubmit = event => { event.preventDefault(); void save(true); };
if ("BroadcastChannel" in window) {
  const bus = new BroadcastChannel(name);
  bus.onmessage = () => lock("Session ended. Return online to sign in.");
}
window.addEventListener("pagehide", () => lock("Register locked."));
window.addEventListener("online", () => {
  if (queued && !selected) location.replace("/app/attendance");
});
void storage(() => null).catch(() => {});
