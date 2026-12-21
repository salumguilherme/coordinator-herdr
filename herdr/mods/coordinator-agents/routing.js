// Space routing (SR1-SR6). One router, in this mod, issues every action that follows from where a terminal is:
// naming a space after its first agent, moving a terminal to the space that owns its directory, making a space
// for a directory no space owns, folding a duplicate new space into the open one, and forgetting a kept entry
// whose directory an open space owns. Who owns a directory is ownership.js's one rule.
//
// It acts from render() (the host's tick is not relied on) and only on changes between two renders: a plain
// terminal that now has an agent, a terminal that left focus, a space that is new and holds an agent. A change
// waiting for a git answer is held and decided on a later render. Each action is asked once.
//
// shared keys (written here): "routing.folders" { spaceId: folder recorded from its first agent },
// "routing.seen" { spaceId: 1 } (the space has had an agent). Read: "routing.auto" { spaceId: name } (the name
// spaces.js gave it by default; the space counts as unnamed only while it still has that name), "spaces.kept", "spaces.revive". Written for the spaces
// list to apply: "spaces.forget" { spaceId: ms }.

import { agents, terminals, panes, spaces, focused, run, hc, shared, setShared } from "herdr";
import { Owners, base, machineOf, norm } from "./ownership.js";
import { spaceOf } from "./membership.js";

const FOLDERS = "routing.folders";
const SEEN = "routing.seen";
const AUTO = "routing.auto";
const KEPT = "spaces.kept";
const FORGET = "spaces.forget";
const REVIVE = "spaces.revive";
// How long a held change, or a space asked for, is waited on.
const HELD_FOR = 60000;
const MADE_FOR = 30000;

const bare = (id) => String(id).replace(/^[^/]+\//, "");
// A tab id in the format Herdr's own are (see newTabId in coordinator-spaces/keep.js).
const newTabId = () => "tb" + Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const map = (key) => (shared(key) && typeof shared(key) === "object" && !Array.isArray(shared(key)) ? { ...shared(key) } : {});
// The default name for a directory: "vault-app" becomes "Vault App".
export const titled = (name) => String(name).split(/[-_\s]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

export class Router {
  constructor() {
    this.owners = new Owners();
    this.prev = null; // what the last render saw
    this.jobs = []; // changes waiting on an answer
    this.closing = new Set(); // new spaces folded into another, to close once empty
    this.asked = new Map(); // terminal -> the space it was last asked to move to
    this.tabs = new Map(); // [old tab, target space] -> the new tab id its terminals take
    this.c = null; // this render's reading of the shared maps
  }

  // Called at the start of each render, by every copy that draws a list.
  attach(cx) {
    this.owners.cx = cx;
    this.fresh();
  }

  // Forget this render's reading: the next question reads the spaces again.
  fresh() {
    this.c = null;
  }

  // This render's view of the spaces and the maps routing keeps; read once.
  ctx() {
    if (this.c) return this.c;
    const sp = spaces();
    const folders = map(FOLDERS), seen = map(SEEN), auto = map(AUTO);
    this.c = {
      sp, folders, seen, auto,
      folderOf: (s) => folders[s.id] ?? s.folder,
      // Herdr's own name for it (a + space), or still the default name spaces.js gave it.
      unnamed: (s) => s.named === false || auto[s.id] === s.name,
    };
    return this.c;
  }

  // The owner of a directory among the open spaces on a machine, leaving out space "except".
  ownerOf(dir, machine, except = null) {
    const { sp, seen, folderOf, unnamed } = this.ctx();
    // A fresh + space (no agent has run in it and it is still unnamed) owns no directory: it is not a target.
    const candidates = sp
      .map((s, i) => ({ space: s, folder: folderOf(s), rank: (seen[s.id] ? 0 : 1000) + i }))
      .filter((c) => c.space.id !== except && (seen[c.space.id] || !unnamed(c.space)) && (c.space.machine ?? null) === (machine ?? null) && c.folder);
    return this.owners.of(dir, machine, candidates);
  }

  // Where a tab with no agent is listed: { space } under that space, { space: null } under Other tabs,
  // { pending } while the answer is not in (Other tabs for now), { legacy } when it has no directory to go by.
  // The tab on screen stays under the space it is in, whatever its directory does.
  listing(tab, lead, space) {
    if (focused()?.tab === tab.id) return { space };
    if (!lead?.cwd) return { space, legacy: true };
    const o = this.ownerOf(lead.cwd, lead.terminal ? machineOf(lead.terminal) : space.machine ?? null);
    return o.ready ? { space: o.space } : { space: null, pending: true };
  }

  // What is on now: terminals with no agent, their directories and spaces.
  read() {
    const sp = spaces(), all = terminals(), ps = panes();
    const agentSet = new Set(agents().map((a) => a.address));
    const paneOf = new Map(ps.filter((p) => p.terminal).map((p) => [p.terminal, p]));
    const container = new Map(sp.flatMap((s) => (s.tabs ?? []).map((t) => [t.id, s.id])));
    const cwd = new Map(), plain = new Map();
    for (const t of all) {
      const p = paneOf.get(t.address);
      if (!p) continue;
      cwd.set(t.address, p.cwd ?? t.cwd ?? null);
      if (!agentSet.has(t.address)) plain.set(t.address, { cwd: cwd.get(t.address) });
    }
    const member = (address) => spaceOf(all, address) ?? container.get(paneOf.get(address)?.tab) ?? null;
    return { sp, all, agentSet, paneOf, cwd, plain, member, ids: new Set(sp.map((s) => s.id)), focus: focused()?.terminal ?? null };
  }

  run(cx) {
    this.attach(cx);
    const n = this.read();
    const c = this.ctx();
    const st = { seen: c.seen, folders: c.folders, auto: c.auto, hold: new Set() };
    // A move that has taken is no longer "asked": the terminal may be moved to that space again later.
    for (const [addr, id] of [...this.asked]) if (n.member(addr) === id || !n.paneOf.has(addr)) this.asked.delete(addr);
    if (this.prev) this.detect(n, st);
    this.jobs = this.jobs.filter((job) => Date.now() - job.at < HELD_FOR && this.work(job, n, st));
    this.close(n);
    this.mark(n, st);
    this.sweep(n);
    this.save(n, st);
    this.prev = { plain: new Set(n.plain.keys()), focus: n.focus, ids: n.ids };
  }

  // Changes since the last render become held jobs; a new space holding an agent is folded at once.
  detect(n, st) {
    const has = (kind, addr) => this.jobs.some((j) => j.kind === kind && j.addr === addr);
    for (const addr of n.agentSet) if (this.prev.plain.has(addr) && !has("start", addr)) this.jobs.push({ kind: "start", addr, at: Date.now() });
    const left = this.prev.focus;
    if (left && left !== n.focus && this.prev.plain.has(left) && n.plain.has(left) && !has("left", left)) this.jobs.push({ kind: "left", addr: left, at: Date.now() });
    for (const s of n.sp) if (!this.prev.ids.has(s.id)) this.fold(s, n, st);
  }

  // A new space that holds an agent, at the folder of an open space that has had one: its terminals go there and
  // it closes once empty. A space with no agent (made with +) is left alone.
  fold(s, n, st) {
    const mine = n.all.filter((t) => n.paneOf.has(t.address) && n.member(t.address) === s.id);
    if (!mine.some((t) => n.agentSet.has(t.address))) return;
    const { sp, folderOf } = this.ctx();
    const at = norm(folderOf(s));
    const home = sp.find((o) => o.id !== s.id && this.prev.ids.has(o.id) && st.seen[o.id] && (o.machine ?? null) === (s.machine ?? null) && at && norm(folderOf(o)) === at);
    if (!home) return;
    st.hold.add(s.id);
    for (const t of mine) this.move(t.address, home, n);
    this.closing.add(s.id);
  }

  // A held job: true while it still waits.
  work(job, n, st) {
    if (job.kind === "left") return this.left(job, n);
    return this.start(job, n, st);
  }

  // Left focus: a plain terminal goes to the space that owns its directory now.
  left(job, n) {
    const t = n.plain.get(job.addr);
    if (!t?.cwd || n.focus === job.addr) return false;
    const o = this.ownerOf(t.cwd, machineOf(job.addr));
    if (!o.ready) return true;
    if (o.space) this.move(job.addr, o.space, n);
    return false;
  }

  // An agent started in a terminal that was plain.
  start(job, n, st) {
    const dir = n.cwd.get(job.addr);
    // A sub-agent (it has a parent terminal) stays in its parent's space (ADR 0001): an agent start does not place it.
    if (n.all.find((t) => t.address === job.addr)?.parent) return false;
    const here = n.sp.find((s) => s.id === n.member(job.addr));
    if (!n.agentSet.has(job.addr) || !dir || !here) return false;
    const machine = machineOf(job.addr);
    if (job.made) return this.made(job, n, machine);
    const first = !st.seen[here.id];
    const o = this.ownerOf(dir, machine, first ? here.id : null);
    if (!o.ready) {
      if (first) st.hold.add(here.id);
      return true;
    }
    if (first) {
      if (o.space) {
        this.move(job.addr, o.space, n);
        // A space made for this agent (Herdr gave it the folder of an open space that has had an agent): it is a duplicate
        // of that space, so it closes once empty. A + space at another folder gives way (SR5(d)) but stays.
        const { folderOf } = this.ctx();
        if (st.seen[o.space.id] && norm(folderOf(here)) && norm(folderOf(here)) === norm(folderOf(o.space))) this.closing.add(here.id);
        return false;
      }
      // The space's first agent: its folder is this directory, and it is named after it unless the person named it.
      st.folders[here.id] = norm(dir);
      st.seen[here.id] = 1;
      const name = titled(base(dir));
      if (this.ctx().unnamed(here) && name && name !== here.name) run("space.rename", { id: here.id, name });
      return false;
    }
    if (o.space) {
      if (o.space.id !== here.id) this.move(job.addr, o.space, n);
      return false;
    }
    // No open space owns it: one is made for it, and the terminal moves in once Herdr shows it.
    job.name = titled(base(dir));
    job.dir = norm(dir);
    job.before = n.sp.map((s) => s.id);
    job.made = true;
    job.at = Date.now();
    run("space.new", { machine: here.machine ?? "", folder: dir, name: job.name });
    return true;
  }

  made(job, n, machine) {
    if (Date.now() - job.at > MADE_FOR) return false;
    const { folderOf } = this.ctx();
    const born = n.sp.find((s) => !job.before.includes(s.id) && (s.machine ?? null) === machine && norm(folderOf(s)) === job.dir);
    if (!born) return true;
    this.move(job.addr, born, n);
    return false;
  }

  // Moves a terminal to a space the way Herdr adopts one (it has no command to move a tab across spaces): by
  // its labels herdr.space and herdr.tab, a new tab id, the same for terminals that shared an old tab.
  // Asked once until it takes.
  move(address, space, n) {
    if (n.member(address) === space.id) {
      this.asked.delete(address);
      return;
    }
    if (this.asked.get(address) === space.id) return;
    this.asked.set(address, space.id);
    const old = n.paneOf.get(address)?.tab ?? n.all.find((t) => t.address === address)?.labels?.["herdr.tab"] ?? address;
    const key = JSON.stringify([old, space.id]);
    if (!this.tabs.has(key)) this.tabs.set(key, newTabId());
    Promise.resolve(hc(["label", address, "herdr.space=" + bare(space.id), "herdr.tab=" + this.tabs.get(key)])).catch(() => {});
  }

  // A folded space closes once no terminal is in it.
  close(n) {
    for (const id of [...this.closing]) {
      if (!n.ids.has(id)) this.closing.delete(id);
      else if (!n.all.some((t) => n.paneOf.has(t.address) && n.member(t.address) === id)) {
        this.closing.delete(id);
        run("space.close", { id });
      }
    }
  }

  // A space that holds an agent has had one (but not while its first agent is still being placed).
  mark(n, st) {
    for (const s of n.sp) {
      if (st.seen[s.id] || st.hold.has(s.id)) continue;
      if ([...n.agentSet].some((a) => n.member(a) === s.id)) st.seen[s.id] = 1;
    }
  }

  // A kept (closed) entry whose directory an open space owns is forgotten for good; the spaces list applies it.
  sweep(n) {
    const list = shared(KEPT);
    if (!Array.isArray(list)) return;
    const forget = map(FORGET);
    let changed = false;
    for (const e of list) {
      if (n.ids.has(e.id) || forget[e.id] || shared(REVIVE)?.id === e.id || !e.folder) continue;
      const o = this.ownerOf(e.folder, e.machine ?? null);
      if (o.ready && o.space) {
        forget[e.id] = Date.now();
        changed = true;
      }
    }
    if (changed) setShared(FORGET, forget);
  }

  save(n, st) {
    const keep = new Set([...n.ids, ...(Array.isArray(shared(KEPT)) ? shared(KEPT) : []).map((e) => e.id)]);
    const only = (m) => Object.fromEntries(Object.entries(m).filter(([id]) => keep.has(id)));
    if (!same(only(st.folders), map(FOLDERS))) setShared(FOLDERS, only(st.folders));
    if (!same(only(st.seen), map(SEEN))) setShared(SEEN, only(st.seen));
  }
}
