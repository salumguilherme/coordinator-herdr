// The spaces list keeps every space it has seen. Herdr closes a space when its last
// tab closes, but a person may want it back, so it stays in "spaces.kept" until they
// remove it by hand or its folder is gone. The list and the right-click popup are
// separate copies of the mod, so they talk through shared() only.
//
// shared keys: "spaces.kept" [{ id, name, named, folder, machine, index, color, icon }],
// "space.colors" and "space.icons" ({ spaceId: value }), "spaces.forget" ({ spaceId: ms }:
// removals the list still has to apply), "spaces.revive" (the space being opened again),
// "spaces.iconRequest" (the popup asking the list to open the file chooser).

import { shared, setShared, run, exec, hc, terminals, panes, pickFiles, appHome, notify } from "herdr";

const KEPT = "spaces.kept";
const FORGET = "spaces.forget";
const REVIVE = "spaces.revive";
const IMAGES = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico", "tif", "tiff", "heic"]);
// A removal of a live space waits for the person to confirm the close; if they say no, it lapses.
const FORGET_FOR = 120000;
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

// One space per place. A new space at the same machine and folder as one already in the list
// does not stay: it opens that space again (a closed one) or its terminals move under the live
// one. Herdr has no "move a tab to another space" command (tab.move only reorders inside one
// space), so a terminal is moved the way Herdr adopts one: by its labels, herdr.space and
// herdr.tab (see AGENTS.md, "A terminal with those labels shows up there").
const MOVE_GIVE_UP = 20000;
// New spaces being folded into another: { [newId]: { to, at, closed } }. Lives in this copy of
// the mod only, as the list does the work.
const moving = new Map();
const gaveUp = new Set();
let primed = false;

// A folder compared without trailing slashes; "" when there is none.
const norm = (f) => (typeof f === "string" && f ? f.replace(/\/+$/, "") || "/" : "");
// Remote ids carry "machine/"; labels on that machine leave it off.
const bare = (id) => String(id).replace(/^[^/]+\//, "");
const machineOf = (address) => { const i = String(address).indexOf("/"); return i > 0 ? String(address).slice(0, i) : null; };
const newTabId = () => `tb${Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("")}`;

// Moves every terminal of space `from` under space `to`, one new tab per old tab.
function moveTerminals(from, to) {
  const tabs = new Map();
  for (const t of terminals()) {
    if (!t.address || (machineOf(t.address) ?? null) !== (from.machine ?? null)) continue;
    if (t.labels?.["herdr.space"] !== bare(from.id)) continue;
    const oldTab = t.labels["herdr.tab"] ?? "";
    if (!tabs.has(oldTab)) tabs.set(oldTab, newTabId());
    hc(["label", t.address, `herdr.space=${bare(to.id)}`, `herdr.tab=${tabs.get(oldTab)}`]).catch(() => {});
  }
}

// True while a live terminal still carries space `s`'s label.
const holds = (s) => terminals().some((t) => t.state === "live" && (machineOf(t.address) ?? null) === (s.machine ?? null) && t.labels?.["herdr.space"] === bare(s.id));
// True while space `s` still holds a terminal or a pane with one.
function occupied(s) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return panes().some((p) => tabs.has(p.tab) && p.terminal) || holds(s);
}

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
  const gone = () => list.filter((e) => !live.has(e.id));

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

  // A space opened again from its row: the first new space on that machine is it.
  const revive = shared(REVIVE);
  if (revive && now - revive.at > REVIVE_FOR) setShared(REVIVE, null);
  else if (revive) {
    const born = sp.find((s) => !(revive.before ?? []).includes(s.id) && (s.machine ?? null) === revive.machine && !list.some((e) => e.id === s.id));
    const entry = list.find((e) => e.id === revive.id && !live.has(e.id));
    if (born && entry) {
      adopt(entry, born.id);
      setShared(REVIVE, null);
    }
  }

  // A space folded into another earlier: closed once it is empty (never while it holds a
  // terminal), forgotten once gone, and left alone as an ordinary space if the move never took.
  for (const [id, m] of [...moving]) {
    const s = sp.find((x) => x.id === id);
    if (!s) { moving.delete(id); continue; }
    if (m.closed) continue;
    if (now - m.at > 2000 && !occupied(s)) { m.closed = true; run("space.close", { id }); }
    else if (now - m.at > MOVE_GIVE_UP) { moving.delete(id); gaveUp.add(id); }
  }

  // One space per place. A new space that matches one already in the list (same machine, same
  // folder) is not kept as a second one. The first pass after the mod loads only learns the
  // spaces, so ones that were already side by side are never merged.
  const established = sp.filter((s) => list.some((e) => e.id === s.id) && !moving.has(s.id));
  const fresh = sp.filter((s) => !forget[s.id] && !list.some((e) => e.id === s.id) && !moving.has(s.id) && !gaveUp.has(s.id))
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  for (const s of fresh) {
    const folder = norm(folderOf(s)), machine = s.machine ?? null;
    const atPlace = (e) => (e.machine ?? null) === machine && norm(e.folder) === folder;
    // Live: the terminals go under it, and the empty space closes once they have.
    const live = primed && folder ? established.find((x) => (x.machine ?? null) === machine && norm(folderOf(x)) === folder) : null;
    if (live) {
      if (!holds(s)) continue;
      moveTerminals(s, live);
      moving.set(s.id, { to: live.id, at: now, closed: false });
      if (s.active) run("space.select", { id: live.id });
      continue;
    }
    // Closed: the same space again, with its colour and picture. Same name first, else the same folder.
    const old = gone().filter(atPlace);
    const twin = old.find((e) => e.name === s.name) ?? (folder ? old[0] : undefined);
    if (twin) {
      adopt(twin, s.id);
      if (twin.named && s.name !== twin.name) run("space.rename", { id: s.id, name: twin.name });
    }
    established.push(s);
  }
  primed = true;

  for (const s of sp) {
    if (forget[s.id] || moving.has(s.id)) continue;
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

// Kept spaces Herdr no longer reports, in their old order. `ready(machine)`: that
// machine's spaces were read, so a space missing from it is really closed.
export function closed(sp, ready) {
  const live = new Set(sp.map((s) => s.id));
  return kept().filter((e) => !live.has(e.id) && ready(e.machine)).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
}

// "Remove from list": forgets the space, closing it first when it is live. The list
// does the forgetting (see sync), once the space is really gone.
export function forgetSpace(id, live) {
  setShared(FORGET, { ...map(FORGET), [id]: Date.now() });
  if (live) run("space.close", { id });
}

// A closed space's row, clicked: a new space at its folder, which sync then takes for it.
export function reopen(entry, sp) {
  setShared(REVIVE, { id: entry.id, machine: entry.machine ?? null, before: sp.map((s) => s.id), at: Date.now() });
  run("space.new", { machine: entry.machine ?? "", ...(entry.folder ? { folder: entry.folder } : {}), ...(entry.named ? { name: entry.name } : {}) });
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
