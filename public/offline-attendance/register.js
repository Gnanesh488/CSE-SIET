// Only the session-bound encryption handle is available here. Server credentials
// and the ability to decrypt submitted drafts remain in the signed-in app.
const byId = id => document.getElementById(id);
const unlock = byId("unlock"), sheet = byId("sheet"), marks = byId("marks");
const notice = text => { byId("notice").textContent = text; };
const enc = new TextEncoder();
const name = "siet-attendance-v1";
const lesson = byId("lesson");
let selected, roster, week, reader, timer, dirty = false, epoch = 0;
let debounce, editVersion = 0, saving = Promise.resolve();
function progress() {
  const cells = marks.querySelectorAll("fieldset select");
  const filled = Array.from(cells).filter(cell => cell.value).length;
  byId("progress").textContent = filled + " of " + cells.length + " attendance marks entered";
}
function changed() {
  dirty = true;
  editVersion++;
  progress();
  clearTimeout(debounce);
  notice("Saving draft on this device…");
  debounce = setTimeout(() => schedule("auto"), 400);
}
const stamp = ms => new Date(ms).toLocaleString("en-IN", {timeZone:"Asia/Kolkata"});
const open = data => data.roster && data.opens <= Date.now() && (data.correction || Date.now() < data.due);
function status(data) {
  if (data.review) return "Transferred for review";
  if (data.queued) return "Queued on this device";
  if (!data.roster) return "View only";
  if (data.correction) return "Correction draft";
  if (Date.now() >= data.due) return "Deadline passed";
  if (Date.now() < data.opens) return "Upcoming";
  return data.draft ? "Draft saved" : "Ready";
}

function lock(message) {
  epoch++;
  clearTimeout(debounce);
  byId("progress").textContent = "";
  byId("late").hidden = true;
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
  clearTimeout(debounce);
  roster = data;
  dirty = false;
  clearTimeout(timer);
  const remaining = selected.expires - Date.now();
  if (remaining <= 0) return lock("Session expired. Return online.");
  const boundary = data.roster && !data.correction && (Date.now() < data.opens ? data.opens : data.due);
  timer = setTimeout(() => {
    if (Date.now() >= selected.expires) {
      lock("Session expired. Return online.");
      void storage(() => null).catch(() => {});
    } else if (dirty && data.roster && Date.now() >= data.due) {
      // Preserve the last edits as a local draft even across the deadline.
      byId("entry").hidden = true;
      byId("late").hidden = false;
      notice("Deadline passed. Transfer for review before session expiry.");
      timer = setTimeout(() => lock("Session expired. Return online."), selected.expires - Date.now());
      schedule("auto");
    } else render(roster);
  }, boundary > Date.now() ? Math.min(remaining, boundary - Date.now()) : remaining);
  lesson.replaceChildren(...week.lessons.map(l => new Option(status(l) + " · " + l.label, l.session)));
  lesson.value = data.session;
  byId("snapshot").textContent = (week.prepared ? "Saved " + stamp(week.prepared) + " IST. " : "") +
    "Access expires " + stamp(selected.expires) + " IST. Check online for changes.";
  const container = byId("students");
  container.replaceChildren();
  byId("title").textContent = data.label;
  byId("timing").textContent = status(data) + (data.roster ?
    " · Sync by " + stamp(data.correction ? selected.expires : Math.min(data.due,selected.expires)) + " IST" : "");
  unlock.hidden = true;
  sheet.hidden = false;
  byId("hours").value = data.notes?.hours ?? "";
  byId("topics").value = data.notes?.notes ?? "";
  byId("correction").hidden = !data.correction;
  byId("reason").value = data.reason ?? "";
  byId("diary").hidden = !!data.correction;
  byId("present").hidden = !!data.correction;
  byId("queue").textContent = data.correction ? "Transfer correction for review" : "Queue attendance";
  byId("late").hidden = !(!data.correction && data.roster && data.draft && Date.now() >= data.due);
  byId("entry").hidden = !open(data);
  if (!byId("late").hidden) return notice("Deadline passed. Transfer the saved draft for review.");
  if (!open(data)) return notice("Select another class or return online to refresh.");
  notice(data.correction ? "Your draft stays local until you review it online." : "Edits autosave on this device. Queue completed attendance to sync online.");
  for (const [i, pupil] of data.roster.entries()) {
    const group = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = pupil.usn + " · " + pupil.name;
    group.append(legend);
    for (const [j, period] of data.periods.entries()) {
      const label = document.createElement("label");
      label.textContent = period;
      const select = document.createElement("select");
      select.required = !data.correction;
      select.append(new Option(data.correction ? "No change" : "Select",""),new Option("Present","P"),new Option("Absent","A"));
      select.value = data.draft?.[i]?.[j] ?? "";
      label.append(select);
      group.append(label);
    }
    container.append(group);
  }
  progress();
}
function discard() {
  return !dirty || confirm("Discard unsaved marks? Saved drafts will be kept.");
}
lesson.onchange = () => {
  if (!discard()) lesson.value = roster.session;
  else render(week.lessons.find(item => item.session === lesson.value));
};
marks.oninput = marks.onchange = changed;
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
  for (const select of marks.querySelectorAll("select")) select.value = "P";
  changed();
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
function schedule(mode) {
  clearTimeout(debounce);
  const active = epoch, session = roster?.session;
  if (mode !== "auto") busy(true);
  saving = saving.then(async () => {
    if (!selected || active !== epoch || roster?.session !== session) return;
    if (mode === "auto" && !dirty) return;
    await save(mode);
  }).catch(() => {
    if (active === epoch) notice("Could not save. Check device storage and retry before leaving.");
  }).finally(() => {
    if (mode !== "auto") busy(false);
  });
}
async function save(mode) {
  const row = selected, data = roster, version = editVersion;
  const transfer = mode === "review" || (mode === "submit" && data?.correction), submit = mode === "submit" && !transfer;
  if (!row || !data?.roster || Date.now() >= row.expires)
    return lock("Expired. Return online to review.");
  if (submit && !open(data)) return notice("Deadline passed. Transfer the draft for review.");
  const entered = Array.from(marks.querySelectorAll("fieldset"), group =>
    Array.from(group.querySelectorAll("select"), s => s.value));
  // A reopened late class has no editable controls. Use only the saved version.
  const values = entered.length ? entered : data.draft;
  if (!values || values.length !== data.roster.length ||
      values.some(group => group.length !== data.periods.length))
    return notice("Roster changed. Unlock the register again.");
  const reason = byId("reason").value;
  if (transfer && data.correction && !values.some(group => group.some(Boolean))) {
    if (dirty) await save("draft");
    return notice("Select at least one period to correct.");
  }
  const hours = byId("hours").value;
  const notes = byId("topics").value;
  if (submit && values.some(group => group.includes(""))) return notice("Mark every period.");
  if (submit && !!hours !== !!notes.trim()) {
    if (dirty) await save("draft");
    return notice("Fill in both diary fields or leave both empty.");
  }
  const next = structuredClone(week);
  next.selected = data.session;
  const item = next.lessons.find(l => l.session === data.session);
  let envelope, diary;
  if (submit || transfer) {
    const op = {session:data.session,base:data.base,key:data.key,action:data.correction ? "request" : "submit",reason,
      marks:Object.fromEntries(data.roster.map((p,i) => [p.id,values[i].map(v => v || "-").join("")]))};
    envelope = {id:data.key, expires:row.expires};
    const draft = {op,label:data.label,send:submit};
    if (data.correction) {
      draft.correction = true;
      draft.error = "Correction draft. Review the proposed periods and reason before submitting online.";
    } else if (transfer) draft.error = "Deadline passed. Complete any missing marks and request HOD approval online.";
    Object.assign(envelope, await seal(envelope,row.writer,draft));
    if (hours || notes.trim()) {
      diary = {id:"diary:" + data.key, expires:row.expires};
      Object.assign(diary, await seal(diary,row.writer,
        {slot:data.session,label:data.label,hours,notes:notes.trim()}));
    }
    item.queued = submit;
    item.review = transfer;
    delete item.notes;
    delete item.reason;
    delete item.roster;
    delete item.draft;
  } else {
    item.draft = values;
    item.reason = reason;
    item.notes = {hours,notes};
  }
  const updated = {...row, revision:(row.revision ?? 0)+1,
    hasDraft:next.lessons.some(l => !!l.draft), ...await seal(row,reader,next)};
  const added = await storage((current, kit, queue) => {
    if (selected !== row || roster !== data || current.id !== row.id ||
        current.revision !== row.revision || (submit && !open(data))) return false;
    if (envelope) queue.add(envelope);
    if (diary) kit.add(diary,diary.id);
    kit.put(updated,"selected");
    return true;
  });
  if (row !== selected || roster !== data) return;
  if (!added) return lock("Register changed or expired. Unlock again to review.");
  selected = updated;
  week = next;
  roster = item;
  if (transfer || submit) {
    lock(submit ? "Attendance queued on this device. Unlock for another class or reconnect to sync." :
      "Draft transferred. Open Attendance online and choose Review draft. No marks have been submitted.");
    void pending(false);
    return;
  }
  // Autosaving must not interrupt typing or replace the focused input.
  if (editVersion === version) {
    dirty = false;
    if (!item.correction && Date.now() >= item.due) render(item);
    else lesson.selectedOptions[0].textContent = status(item) + " · " + item.label;
    notice(item.correction ? "Correction draft saved. Transfer it for review before expiry." : Date.now() >= item.due ? "Deadline passed. Transfer the saved draft for review." :
      "Draft saved on this device. Queue it before the deadline.");
  }
}
byId("save").onclick = () => schedule("draft");
byId("recover").onclick = () => schedule("review");
marks.onsubmit = event => { event.preventDefault(); schedule("submit"); };
if ("BroadcastChannel" in window) {
  const bus = new BroadcastChannel(name);
  bus.onmessage = () => {
    byId("pending").hidden = true;
    lock("Session ended. Return online to sign in.");
  };
}
// Read only envelope metadata. A fresh offline page has no in-memory queue flag.
async function pending(reconnect) {
  const attempt = epoch;
  try {
    const request = await storage((_,kit,queue) => queue.getAll());
    if (attempt !== epoch) return;
    const count = request?.result.filter(r => r.expires > Date.now()).length ?? 0;
    byId("pending").hidden = !count;
    byId("pending").textContent = count + " local attendance item" +
      (count === 1 ? "" : "s") + ". Return to Attendance online to sync or review before expiry.";
    if (count && reconnect && navigator.onLine && !selected) location.replace("/app/attendance");
  } catch { /* An absent or cleared database has no accessible queue. */ }
}
window.addEventListener("beforeunload", event => {
  if (dirty) { event.preventDefault(); event.returnValue = true; }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && dirty) schedule("auto");
  if (!document.hidden && selected && Date.now() >= selected.expires) lock("Session expired. Return online.");
});
window.addEventListener("pagehide", () => lock("Register locked."));
window.addEventListener("pageshow", () => void pending(false));
window.addEventListener("online", () => void pending(true));
