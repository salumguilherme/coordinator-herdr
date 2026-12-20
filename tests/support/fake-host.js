// A fake Herdr host for the coordinator mods. It loads a mod's real main.js, gives it
// controlled snapshots (spaces, panes, terminals, agents, focus, shared state), triggers its real
// entry points (init, render, click handlers, popups) and records every action it takes.
// See tests/README.md. Nothing here changes a file under herdr/.
import * as nodeModule from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { state, resetState } from "./state.js";
import { hostWindow, isElement } from "./fake-gpui-kit.js";

// registerHooks (Node 22.15+) runs in this thread; older Nodes get the same hooks through register().
if (typeof nodeModule.registerHooks === "function") nodeModule.registerHooks({ resolve: (await import("./loader-hooks.js")).resolve });
else nodeModule.register("./loader-hooks.js", import.meta.url);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MODS = path.join(ROOT, "herdr", "mods");
const realNow = Date.now;
let generation = 0;

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
};
globalThis.window = hostWindow;

// ---- reading what a mod drew ----------------------------------------------------------

export function walk(el, visit) {
  if (!isElement(el)) return;
  visit(el);
  for (const kid of el.$kids) walk(kid, visit);
}

export function textOf(el) {
  if (!isElement(el)) return el?.$text ?? "";
  return el.$kids.map(textOf).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

export function findAll(tree, test) {
  const found = [];
  walk(tree, (el) => { if (test(el)) found.push(el); });
  return found;
}

export const findById = (tree, id) => findAll(tree, (el) => el.$id === id)[0] ?? null;

// ---- a running view ---------------------------------------------------------------------

export class Instance {
  constructor(mod, View, props) {
    this.mod = mod;
    this.props = props;
    this.dirty = true;
    this.tree = null;
    this.timers = [];
    this.view = new View();
    const self = this;
    this.cx = {
      notify() { self.dirty = true; },
      spawn(fn) {
        const task = Promise.resolve()
          .then(() => self.invoke(fn, self.cx))
          .catch((e) => { state.errors.push(e); })
          .finally(() => state.tasks.delete(task));
        state.tasks.add(task);
        return task;
      },
      timer: {
        every(ms, fn) { self.timers.push({ ms, fn }); },
        after(ms, fn) { self.timers.push({ ms, fn, once: true }); },
      },
      focus_handle() { return { focus() {} }; },
      stop_propagation() {},
      write_to_clipboard(text) { state.clipboard = text; },
    };
    this.invoke(() => this.view.init?.(props, this.cx));
  }

  // Runs mod code as this view, so props() answers for it.
  invoke(fn, ...args) {
    const before = state.current;
    state.current = this;
    try { return fn(...args); } finally { state.current = before; }
  }

  render() {
    this.tree = this.invoke(() => this.view.render(this.cx));
    this.dirty = false;
    return this.tree;
  }

  get current() { return this.tree ?? this.render(); }

  find(id) { return findById(this.current, id); }

  findAll(test) { return findAll(this.current, test); }

  ids() { return this.findAll((el) => el.$id).map((el) => el.$id); }

  text(id) { return textOf(id ? this.find(id) : this.current); }

  // Fire the handler of one kind on the element `id`, as the host would, then let work started by it finish.
  async fire(id, type, event = {}, button) {
    const el = this.find(id);
    if (!el) throw new Error(`no element with id "${id}" in ${this.mod}; ids: ${this.ids().join(", ")}`);
    const handler = el.$handlers.find((h) => h.type === type && (button === undefined || h.button === button));
    if (!handler) throw new Error(`element "${id}" has no ${type}${button ? ` (${button})` : ""} handler`);
    const before = state.current;
    state.current = this;
    try {
      await handler.fn({ modifiers: { alt: false, shift: false }, position: { x: 0, y: 0 }, ...event }, this.cx);
      await host.settle();
    } finally { state.current = before; }
  }

  click(id, event) { return this.fire(id, "click", event); }

  mouseDown(id, button = "left") { return this.fire(id, "mouse_down", {}, button); }

  rightClick(id) { return this.mouseDown(id, "right"); }

  // A key pressed in a view that handles keys (menus, the jumper).
  async press(key) {
    const el = this.findAll((e) => e.$handlers.some((h) => h.type === "key_down"))[0];
    if (!el) throw new Error(`no key handler in ${this.mod}`);
    const before = state.current;
    state.current = this;
    try { await el.$handlers.find((h) => h.type === "key_down").fn({ key }, this.cx); await host.settle(); } finally { state.current = before; }
  }

  // Runs every timer the view set once (the real host runs them on a clock).
  async tick() {
    for (const t of [...this.timers]) {
      if (t.once) this.timers.splice(this.timers.indexOf(t), 1);
      await this.invoke(t.fn, this.cx);
    }
    await host.settle();
  }
}

state.createInstance = (mod, props) => {
  const View = state.mods.get(mod);
  if (!View) throw new Error(`mod "${mod}" is not loaded: call host.loadMod("${mod}") first`);
  return new Instance(mod, View, props);
};

function parseHcRun(argv) {
  const out = { name: null, cwd: null, labels: {}, parent: undefined, noParent: false, outliveParent: false, argv: [] };
  const valued = new Set(["--on", "--timeout"]);
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { out.argv = argv.slice(i + 1); break; }
    if (a === "--name") out.name = argv[++i];
    else if (a === "--cwd") out.cwd = argv[++i];
    else if (a === "--label") { const [k, ...v] = argv[++i].split("="); out.labels[k] = v.join("="); }
    else if (a === "--parent") out.parent = argv[++i];
    else if (a === "--no-parent") out.noParent = true;
    else if (a === "--outlive-parent") out.outliveParent = true;
    else if (valued.has(a)) i++;
    else if (a.startsWith("--")) continue;
    else { out.argv = argv.slice(i); break; }
  }
  return out;
}

// ---- the host ---------------------------------------------------------------------------

export const host = {
  root: ROOT,

  // Clear everything between tests: snapshot, recorded actions, popups, loaded mods, clock.
  reset() {
    resetState();
    store.clear();
    Date.now = realNow;
  },

  // Replace the parts of the snapshot you give; `shared` is merged key by key (undefined deletes).
  set(patch) {
    for (const [key, value] of Object.entries(patch)) {
      if (key === "shared") {
        for (const [k, v] of Object.entries(value)) { if (v === undefined) delete state.snapshot.shared[k]; else state.snapshot.shared[k] = structuredClone(v); }
      } else state.snapshot[key] = structuredClone(value);
    }
    return host;
  },

  get snapshot() { return state.snapshot; },

  // Answer hc(argv) / exec(cmd, args, opts) calls: return { code, stdout, stderr } or undefined for the default.
  onHc(fn) { state.hc = fn; },
  onExec(fn) { state.exec = fn; },

  setNow(ms) { Date.now = () => ms; },

  async loadMod(name) {
    generation += 1;
    const url = `${pathToFileURL(path.join(MODS, name, "main.js")).href}?gen=${generation}`;
    const mod = await import(url);
    state.mods.set(name, mod.default);
    return mod;
  },

  // Load (once per reset) and start a mod's main view; props is what Herdr would pass as props().
  async mount(name, props = {}) {
    if (!state.mods.has(name)) await host.loadMod(name);
    return state.createInstance(name, props);
  },

  // Popups the mods opened, oldest first; `overlay()` is the latest one still open.
  get overlays() { return state.overlays.map((o) => ({ id: o.id, mod: o.mod, props: o.props, open: o.open, instance: o.instance })); },
  overlay() { return [...state.overlays].reverse().find((o) => o.open)?.instance ?? null; },

  // Let work the mods started (cx.spawn, awaited host calls) finish.
  async settle() {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setImmediate(resolve));
      while (state.tasks.size) await Promise.all([...state.tasks]);
    }
    if (state.errors.length) throw state.errors.shift();
  },

  // ---- what the mods did ----
  get actions() { return structuredClone(state.actions); },
  clearActions() { state.actions = []; },
  get notifications() { return state.actions.filter((a) => a.type === "notify").map(({ type, ...n }) => n); },
  get clipboard() { return state.clipboard; },

  // Agent launches, whether through the tab.new / terminal.run commands or through hc run.
  // { via, space, folder, name, argv, parent, noParent, outliveParent, labels }
  launches() {
    const out = [];
    for (const a of state.actions) {
      if (a.type === "run" && a.command === "tab.new") {
        out.push({ via: "tab.new", space: a.args.space, folder: a.args.folder, name: a.args.name, argv: a.args.argv, parent: undefined, noParent: false, outliveParent: false, labels: {} });
      } else if (a.type === "run" && a.command === "terminal.run") {
        const g = a.args;
        out.push({ via: "terminal.run", space: g.labels?.["herdr.space"], folder: g.cwd, name: g.name, argv: g.argv, parent: g.parent, noParent: Boolean(g.no_parent), outliveParent: Boolean(g.outlive_parent), labels: g.labels ?? {} });
      } else if (a.type === "hc" && a.argv[0] === "run") {
        const p = parseHcRun(a.argv);
        out.push({ via: "hc run", space: p.labels["herdr.space"], folder: p.cwd, name: p.name, argv: p.argv, parent: p.parent, noParent: p.noParent, outliveParent: p.outliveParent, labels: p.labels });
      }
    }
    return out;
  },

  // Close actions: { kind: "pane"|"tab"|"terminal", target }
  closes() {
    const out = [];
    for (const a of state.actions) {
      if (a.type === "run" && a.command === "pane.close") out.push({ kind: "pane", target: a.args.pane });
      else if (a.type === "run" && a.command === "tab.close") out.push({ kind: "tab", target: a.args.id });
      else if (a.type === "run" && a.command === "terminal.kill") out.push({ kind: "terminal", target: a.args.terminal });
      else if (a.type === "hc" && a.argv[0] === "kill") out.push({ kind: "terminal", target: a.argv[1] });
    }
    return out;
  },

  // Terminal moves between spaces, done by relabelling: { terminal, space, tab }
  moves() {
    return state.actions
      .filter((a) => a.type === "hc" && a.argv[0] === "label" && a.argv.some((x) => x.startsWith("herdr.space=")))
      .map((a) => {
        const kv = Object.fromEntries(a.argv.slice(2).map((x) => x.split(/=(.*)/s).slice(0, 2)));
        return { terminal: a.argv[1], space: kv["herdr.space"], tab: kv["herdr.tab"] };
      });
  },

  // space.close actions: { id }; other space actions (new, select, move, rename) by name.
  spaceCloses() { return state.actions.filter((a) => a.type === "run" && a.command === "space.close").map((a) => ({ id: a.args.id })); },
  spaceActions(command) { return state.actions.filter((a) => a.type === "run" && a.command === command).map((a) => a.args); },

  // ---- rows as drawn ----

  // Spaces list: [{ id, gone, text }] in drawn order (gone: a kept space shown dimmed).
  spaceRows(instance) {
    const skip = new Set(["space-new", "space-menu", "space-colours"]);
    return instance.findAll((el) => el.$id?.startsWith("space-") && !skip.has(el.$id))
      .map((el) => {
        const gone = el.$id.startsWith("space-gone-");
        return { id: el.$id.slice(gone ? "space-gone-".length : "space-".length), gone, text: textOf(el) };
      });
  },

  // Agents list in drawn order: headers, agent rows, nested sub-agent rows, tab rows.
  // { kind: "header"|"agent"|"sub"|"tab", id, group, parent?, depth, text }
  // group: the id of the header above the row; parent: the agent row a sub row hangs under.
  agentRows(instance) {
    const list = instance.find("ag-list");
    if (!list) return [];
    const rows = [];
    let group = null, lastAgent = null;
    for (const el of list.$kids) {
      const id = el.$id ?? "";
      const text = textOf(el);
      if (id.startsWith("ag-")) { lastAgent = id.slice(3); rows.push({ kind: "agent", id: lastAgent, group, depth: 0, text }); }
      else if (id.startsWith("sub-")) {
        const depth = el.$kids.filter((k) => isElement(k) && k.$calls.some(([n]) => n === "self_start")).length;
        rows.push({ kind: "sub", id: id.slice(4), group, parent: lastAgent, depth, text });
      } else if (id.startsWith("tab-") || id.startsWith("tabs-")) rows.push({ kind: "tab", id, group, depth: 0, text });
      else if (id) { group = id; rows.push({ kind: "header", id, group: id, depth: 0, text }); }
    }
    return rows;
  },
};
