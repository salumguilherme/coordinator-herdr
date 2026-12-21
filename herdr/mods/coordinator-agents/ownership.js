// Which open space owns a directory (the one rule behind every grouping and every move of a terminal).
//
// A directory P belongs to the open space whose folder F equals P, or is an ancestor of P where no
// directory below F, down to P (P included), is a git repository. When several spaces qualify, the
// deepest F wins; two spaces at the same F: the one that has had an agent, then the earlier one.
// A directory is a git repository when "test -e <dir>/.git" succeeds. Each answer is asked once and kept
// for a while; a directory not answered yet makes the owner "not ready", never a guess.

import { exec } from "herdr";

// How long a git answer is trusted (ms), and how long before a failed ask is made again.
const GIT_FOR = 30000;
const RETRY_FOR = 15000;

// A folder compared without trailing slashes; "" when there is none.
export const norm = (f) => (typeof f === "string" && f ? f.replace(/\/+$/, "") || "/" : "");
export const parent = (dir) => dir.replace(/\/[^/]*$/, "") || "/";
export const base = (dir) => norm(dir).split("/").pop();
// The machine a terminal address ("vps/t7") is on; null for this computer.
export const machineOf = (address) => (String(address).includes("/") ? String(address).split("/")[0] : null);

export class Owners {
  constructor() {
    this.git = new Map(); // [machine, dir] -> { yes, at, failed }
    this.asking = new Set();
    this.cx = null; // the view that draws, so an answer redraws it
  }

  // true / false once known; undefined while it is being asked.
  isGit(dir, machine) {
    const key = JSON.stringify([machine ?? null, dir]);
    const known = this.git.get(key);
    const age = known ? Date.now() - known.at : Infinity;
    if (!known || age > (known.failed ? RETRY_FOR : GIT_FOR)) this.ask(key, dir, machine);
    return known && !known.failed ? known.yes : undefined;
  }

  ask(key, dir, machine) {
    if (this.asking.has(key) || !this.cx) return;
    this.asking.add(key);
    this.cx.spawn(async (cx) => {
      try {
        const r = await exec("test", ["-e", (dir === "/" ? "" : dir) + "/.git"], { on: machine });
        this.git.set(key, { yes: r.code === 0, at: Date.now() });
      } catch {
        this.git.set(key, { yes: false, at: Date.now(), failed: true });
      }
      this.asking.delete(key);
      cx.notify();
    });
  }

  // The space that owns "dir" among "candidates" ([{ space, folder, rank }]; for equal folders the lower rank wins).
  // { ready: false } while a git answer is missing; else { ready: true, space } (space null: no space owns it).
  of(dir, machine, candidates) {
    const at = norm(dir);
    if (!at) return { ready: true, space: null };
    const byFolder = new Map();
    for (const c of candidates) {
      const f = norm(c.folder);
      if (f && (f === at || at.startsWith(f === "/" ? "/" : f + "/"))) byFolder.set(f, [...(byFolder.get(f) ?? []), c]);
    }
    for (let d = at; ; d = parent(d)) {
      const here = byFolder.get(d);
      if (here) return { ready: true, space: here.sort((a, b) => a.rank - b.rank)[0].space };
      if (!byFolder.size || d === "/") return { ready: true, space: null };
      const repo = this.isGit(d, machine);
      if (repo === undefined) return { ready: false, space: null };
      if (repo) return { ready: true, space: null };
    }
  }
}
