// The spaces list keeps every space it has seen. Herdr closes a space when its last
// tab closes, but a person may want it back, so it stays in "spaces.kept" until they
// remove it by hand or its folder is gone. The list and the right-click popup are
// separate copies of the mod, so they talk through shared() only.
//
// shared keys: "spaces.kept" [{ id, name, named, folder, machine, index, color, icon }],
// "space.colors" and "space.icons" ({ spaceId: value }), "spaces.forget" ({ spaceId: ms }:
// removals the list still has to apply), "spaces.revive" (the space being opened again),
// "spaces.iconRequest" (the popup asking the list to open the file chooser).

import { shared, setShared, run, exec, pickFiles, appHome, notify } from "herdr";

const KEPT = "spaces.kept";
const FORGET = "spaces.forget";
const REVIVE = "spaces.revive";
const IMAGES = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico", "tif", "tiff", "heic"]);
// A removal of a live space waits for the person to confirm the close; if they say no, it lapses.
const FORGET_FOR = 120000;
// How long an explicit reopen waits for Herdr to show its new space before it counts as failed.
const REVIVE_FOR = 30000;
// A folder or picture is looked at no more than this often, and a few at a time.
const AUDIT_EVERY = 60000;
const AUDIT_BATCH = 4;

export const kept = () => (Array.isArray(shared(KEPT)) ? shared(KEPT) : []);
const map = (key) => ({ ...(shared(key) ?? {}) });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const iconsDir = () => `${appHome().replace(/\/+$/, "")}/data/coordinator-spaces/icons`;
// Only copies this mod made are ever deleted.
const owned = (path) => typeof path === "string" && path.startsWith(`${iconsDir()}/`);
const dropFile = (path) => { if (owned(path)) exec("rm", ["-f", path]).catch(() => {}); };

// A folder compared without trailing slashes; "" when there is none.
const norm = (f) => (typeof f === "string" && f ? f.replace(/\/+$/, "") || "/" : "");

// Space membership is explicit (ADR 0001): a terminal changes space only by an explicit move. Spaces are not
// merged by this file; the routing in coordinator-agents/routing.js (SR6) is what folds a duplicate new space
// into the open one at its folder and forgets a kept entry that an open space owns. A kept space comes back only
// through an explicit reopen, and only when exactly one new space can be tied to that request.

// Brings the kept list in line with the live spaces `sp`, and applies pending
// removals and a pending "open again". `folderOf(s)`: where the space is now.
// Runs before colours are handed out, so an adopted space keeps its colour.
export function sync(sp, folderOf) {
  const now = Date.now();
  let list = kept().map((e) => ({ ...e }));
  const colors = map("space.colors"), icons = map("space.icons");
  const forget = map(FORGET);
  const live = new Set(sp.map((s) => s.id));

  const adopt = (entry, id) => {
    for (const store of [colors, icons]) {
      if (entry.id in store) store[id] = store[entry.id];
      delete store[entry.id];
    }
    entry.id = id;
  };

  for (const [id, at] of Object.entries(forget)) {
    if (live.has(id)) {
      if (now - at > FORGET_FOR) delete forget[id];
      continue;
    }
    list = list.filter((e) => e.id !== id);
    dropFile(icons[id]);
    delete colors[id];
    delete icons[id];
    delete forget[id];
  }

  // A space opened again from its row. The request recorded the machine, folder and name it asked
  // Herdr for; the one new space that carries them is the restored space. Two such spaces are
  // ambiguous and none before REVIVE_FOR is a failure: either way kept A stays as it is.
  const revive = shared(REVIVE);
  if (revive) {
    const entry = list.find((e) => e.id === revive.id && !live.has(e.id));
    const matches = (s) => (s.machine ?? null) === (revive.machine ?? null)
      && (!revive.folder || norm(folderOf(s)) === norm(revive.folder))
      && (!revive.name || s.name === revive.name);
    const born = sp.filter((s) => !(revive.before ?? []).includes(s.id) && !list.some((e) => e.id === s.id) && matches(s));
    if (!entry) setShared(REVIVE, null);
    else if (born.length === 1) {
      adopt(entry, born[0].id);
      revived.add(born[0].id);
      setShared(REVIVE, null);
    } else if (born.length > 1) {
      setShared(REVIVE, null);
      reviveFailed(entry, "Herdr made more than one matching space, so it can't tell which is this one.");
    } else if (now - revive.at > REVIVE_FOR) {
      setShared(REVIVE, null);
      reviveFailed(entry, "Herdr did not make a new space in time.");
    }
  }

  for (const s of sp) {
    if (forget[s.id]) continue;
    const at = list.findIndex((e) => e.id === s.id);
    const entry = {
      id: s.id, name: s.name, named: Boolean(s.named), folder: folderOf(s), machine: s.machine ?? null, index: s.index,
      ...(colors[s.id] ? { color: colors[s.id] } : {}), ...(icons[s.id] ? { icon: icons[s.id] } : {}),
    };
    // A colour or picture the maps lost (another mod's cleanup) comes back from here.
    if (!colors[s.id] && at >= 0 && list[at].color) colors[s.id] = list[at].color;
    if (!icons[s.id] && at >= 0 && list[at].icon) icons[s.id] = list[at].icon;
    if (at >= 0) list[at] = entry; else list.push(entry);
  }

  if (!same(list, kept())) setShared(KEPT, list);
  if (!same(colors, shared("space.colors") ?? {})) setShared("space.colors", colors);
  if (!same(icons, shared("space.icons") ?? {})) setShared("space.icons", icons);
  if (!same(forget, shared(FORGET) ?? {})) setShared(FORGET, forget);
}

// Ids of spaces this copy restored from a kept row: they keep the kept name, never a default one.
export const revived = new Set();

// Kept spaces Herdr no longer reports, alphabetical by name (case-insensitive). `ready(machine)`: that
// machine's spaces were read, so a space missing from it is really closed.
export function closed(sp, ready) {
  const live = new Set(sp.map((s) => s.id));
  return kept().filter((e) => !live.has(e.id) && ready(e.machine)).sort((a, b) => String(a.name).toLowerCase().localeCompare(String(b.name).toLowerCase()) || (a.index ?? 0) - (b.index ?? 0));
}

// "Remove from list": forgets the space, closing it first when it is live. The list
// does the forgetting (see sync), once the space is really gone.
export function forgetSpace(id, live) {
  setShared(FORGET, { ...map(FORGET), [id]: Date.now() });
  if (live) run("space.close", { id });
}

// A reopen that cannot be tied to one new space: kept A stays, nothing else is touched, and the person is told.
function reviveFailed(entry, why) {
  notify({ title: `Couldn't open ${entry.name} again`, body: `${why} The closed space stays in the list.`, level: "warning" });
}

// A closed space's row, clicked: asks Herdr for a new space at its folder and name, and records
// the request so sync can tell which new space is the answer.
export function reopen(entry, sp) {
  const args = { machine: entry.machine ?? "", ...(entry.folder ? { folder: entry.folder } : {}), ...(entry.named ? { name: entry.name } : {}) };
  setShared(REVIVE, { id: entry.id, machine: entry.machine ?? null, folder: args.folder ?? null, name: args.name ?? null, before: sp.map((s) => s.id), at: Date.now() });
  run("space.new", args);
}

export function setColor(id, value) {
  setShared("space.colors", { ...map("space.colors"), [id]: value });
}

export function clearIcon(id) {
  const icons = map("space.icons");
  dropFile(icons[id]);
  delete icons[id];
  setShared("space.icons", icons);
}

// The popup can't be sure to outlive a file chooser, so it asks the list to open it.
export function requestIcon(id) {
  setShared("spaces.iconRequest", { id, at: Date.now() });
}
export function takeIconRequest() {
  const request = shared("spaces.iconRequest");
  if (!request) return null;
  setShared("spaces.iconRequest", null);
  return Date.now() - request.at < 10000 ? request : null;
}

// Opens the file chooser, then keeps a copy of the picture in this mod's folder, so moving
// or deleting the original doesn't break the tile.
export async function chooseIcon(id, name) {
  const picked = await pickFiles({ prompt: "Use as icon" }).catch(() => null);
  const src = picked?.[0];
  if (!src) return;
  const ext = (src.split(".").pop() ?? "").toLowerCase();
  if (!IMAGES.has(ext)) {
    notify({ title: "That isn't a picture", body: `Choose a PNG, JPEG, GIF, WebP or SVG file for ${name}.`, level: "warning" });
    return;
  }
  const dir = iconsDir();
  // Ids of remote spaces hold a slash. The stamp makes each copy a new file, so a changed picture isn't served from a cache.
  const dest = `${dir}/${id.replace(/[^A-Za-z0-9_-]/g, "_")}-${Date.now()}.${ext}`;
  try {
    const made = await exec("mkdir", ["-p", dir]);
    const copy = made.code === 0 ? await exec("cp", ["-f", src, dest]) : made;
    if (copy.code !== 0) throw new Error(copy.stderr || "copy failed");
  } catch (e) {
    notify({ title: "Couldn't set the icon", body: String(e.message ?? e), level: "error" });
    return;
  }
  const icons = map("space.icons");
  dropFile(icons[id]);
  setShared("space.icons", { ...icons, [id]: dest });
}

// Looks, at most once a minute each, at the folder of every closed space and the file of every
// picture, and forgets what is gone. Only a plain "no" counts: an error (a machine away) is asked again later.
const checkedAt = new Map();
export async function audit(sp, ready) {
  const now = Date.now();
  const live = new Set(sp.map((s) => s.id));
  const due = [];
  for (const e of kept()) {
    if (!live.has(e.id) && e.folder && ready(e.machine)) due.push({ key: `dir:${e.id}`, id: e.id, test: "-d", path: e.folder, on: e.machine });
  }
  for (const [id, path] of Object.entries(shared("space.icons") ?? {})) {
    if (owned(path)) due.push({ key: `icon:${id}`, id, test: "-f", path, on: null, icon: true });
  }
  for (const item of due.filter((d) => now - (checkedAt.get(d.key) ?? 0) > AUDIT_EVERY).slice(0, AUDIT_BATCH)) {
    checkedAt.set(item.key, now);
    let result;
    try { result = await exec("test", [item.test, item.path], { on: item.on }); } catch { continue; }
    if (result.code !== 1) continue;
    if (item.icon) {
      const icons = map("space.icons");
      delete icons[item.id];
      setShared("space.icons", icons);
    } else forgetSpace(item.id, false);
  }
}
