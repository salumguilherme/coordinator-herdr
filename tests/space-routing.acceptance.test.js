// Acceptance tests: space routing (SR1-SR6). A space is named and given its folder by its first agent,
// plain terminals are listed by the directory they are in, a terminal moves only when it leaves focus or
// an agent starts in it, and one folder gets one space.
// Seams: the Coordinator spaces and agents mods mounted together through the fake Herdr host. Listing is read
// with host.spaceRows(view) and host.agentRows(view); moves with host.moves(); space actions with
// host.spaceActions("space.rename" | "space.new") and host.spaceCloses(); the .git test answers through
// host.onExec for exec("test", ["-e", "<dir>/.git"]); focus, cwd and agent changes go through host.set.
// Expected values are the literals of the agreed criteria (21/12/2026), not the code's output.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world, space } from "./support/snapshot.js";

const T0 = 1_000_000;
const CH = "/Users/guis/Claude/coordinator-herdr";
const VAULT = "/Users/guis/dz/vault-app";
const SRC = `${VAULT}/src`;
const LIB = `${VAULT}/packages/lib`;
const NEW_REPO = "/Users/guis/dz/new-repo";
const ELSEWHERE = "/Users/guis/dz/elsewhere";

// Directories with a .git entry; every other exec("test", ["-e", "<dir>/.git"]) answers "no" (exit 1).
const gitDirs = new Set([`${LIB}/.git`]);

let clock;
let applied;

// Herdr applies a relabel (a move) to the snapshot; the fake host only records it.
function onHc(argv) {
  if (argv[0] === "label" && argv.some((x) => x.startsWith("herdr.space="))) {
    const kv = Object.fromEntries(argv.slice(2).map((x) => x.split(/=(.*)/s).slice(0, 2)));
    const id = kv["herdr.space"];
    const owner = host.snapshot.spaces.find((s) => s.id === id);
    host.set({
      terminals: host.snapshot.terminals.map((t) => (t.address === argv[1] ? { ...t, labels: { ...t.labels, "herdr.space": id } } : t)),
      agents: host.snapshot.agents.map((a) => (a.address === argv[1] ? { ...a, space: id, space_name: owner?.name ?? id } : a)),
    });
  }
  return undefined;
}

beforeEach(() => {
  host.reset();
  clock = T0;
  applied = 0;
  host.setNow(clock);
  host.onExec((cmd, args) => (cmd === "test" && args[0] === "-e" && String(args[1]).endsWith("/.git") ? { code: gitDirs.has(args[1]) ? 0 : 1 } : undefined));
  host.onHc(onHc);
});

// Every terminal sits in a tab of its own inside its member space.
const tabId = (address) => `${address}-tab`;

// A snapshot: spaces (named true unless said), terminals (agent: false = a plain terminal) and focus.
function scene({ spaces, terminals = [], focus, kept }) {
  const ts = terminals.map((t) => ({ ...t, tab: tabId(t.address) }));
  const sp = spaces.map((s) => ({
    named: true,
    ...s,
    tabs: ts.filter((t) => t.space === s.id).map((t, i) => ({ id: t.tab, name: t.address, named: false, settled: false, index: i + 1 })),
  }));
  return world({ spaces: sp, terminals: ts, focus, kept });
}
const plain = (address, space, cwd) => ({ address, space, cwd, agent: false });
const agent = (address, space, cwd) => ({ address, space, cwd });

const mountBoth = async () => [await host.mount("coordinator-spaces"), await host.mount("coordinator-agents")];

// Runs the views for a while after a change: each step moves the clock and draws the views again.
async function step(views, ms) {
  clock += ms;
  host.setNow(clock);
  // Render only: the fake host's tick() runs coordinator-spaces' folder watch, which never finishes (tests/README.md).
  for (const v of views) v.render();
  await host.settle();
  for (const v of views) v.render();
  // Herdr closes a space it is asked to close.
  for (const c of host.spaceCloses().slice(applied)) host.set({ spaces: host.snapshot.spaces.filter((s) => s.id !== c.id) });
  applied = host.spaceCloses().length;
}
const settleAll = async (views) => { for (const ms of [100, 1500, 3500]) await step(views, ms); };
const clear = () => { host.clearActions(); applied = 0; };

const movesOf = () => host.moves().map(({ terminal, space }) => ({ terminal, space }));
const renames = () => host.spaceActions("space.rename");

// The header id a terminal's row is listed under ("sp-<space id>" or "other-tabs"), or null when it has no row.
// "Other tabs" is folded until opened, and a folded header says how many it holds: open it before reading.
async function groupOf(agentsView, address) {
  const header = host.agentRows(agentsView).find((r) => r.id === "other-tabs");
  if (header && /\d$/.test(header.text)) { await agentsView.click("other-tabs"); agentsView.render(); }
  const row = host.agentRows(agentsView).find((r) => r.id === address || r.id === `tab-${tabId(address)}`);
  return row ? row.group : null;
}

// A space S made with +, its plain terminal t1 (focused) in directory `cwd`, then an agent starts in t1.
// Returns the views, with the actions of the first agent start still recorded.
async function startFirstAgent(S, cwd) {
  const X = { id: "X", name: "Elsewhere", folder: ELSEWHERE };
  host.set(scene({ spaces: [S, X], terminals: [plain("t1", S.id, cwd)], focus: "t1" }));
  const views = await mountBoth();
  await settleAll(views);
  clear();
  host.set(scene({ spaces: [S, X], terminals: [agent("t1", S.id, cwd)], focus: "t1" }));
  await settleAll(views);
  return views;
}

// Once S has its folder, an unfocused plain terminal (a member of another space) in a sub-directory of it is listed under S.
async function listedUnderS(views, S, folderSub) {
  const X = { id: "X", name: "Elsewhere", folder: ELSEWHERE };
  host.set(scene({
    spaces: [S, X],
    terminals: [agent("t1", S.id, VAULT), plain("t3", "X", folderSub)],
    focus: "t1",
  }));
  await settleAll(views);
  return await groupOf(views[1], "t3");
}

test("SR1 first agent names a new space from its directory, does not move the terminal, and sets the space's folder", async () => {
  const S = { id: "S", name: "Coordinator Herdr", named: false, folder: CH };
  const views = await startFirstAgent(S, VAULT);
  assert.deepEqual(renames(), [{ id: "S", name: "Vault App" }]);
  assert.deepEqual(movesOf(), []);
  // Herdr applies the rename; S's folder is now the vault-app directory.
  const named = { ...S, name: "Vault App", named: true };
  assert.equal(await listedUnderS(views, named, SRC), "sp-S");
});

test("SR1b(a) the name is set once: a second agent in S, in a sub-directory, renames and moves nothing", async () => {
  const S = { id: "S", name: "Coordinator Herdr", named: false, folder: CH };
  const views = await startFirstAgent(S, VAULT);
  const named = { ...S, name: "Vault App", named: true };
  const X = { id: "X", name: "Elsewhere", folder: ELSEWHERE };
  host.set(scene({ spaces: [named, X], terminals: [agent("t1", "S", VAULT), plain("t2", "S", SRC)], focus: "t1" }));
  await settleAll(views);
  host.set(scene({ spaces: [named, X], terminals: [agent("t1", "S", VAULT), agent("t2", "S", SRC)], focus: "t1" }));
  await settleAll(views);
  assert.deepEqual(renames(), [{ id: "S", name: "Vault App" }]); // the one from the first agent only
  assert.deepEqual(movesOf(), []);
});

test("SR1b(b) a space the user named before any agent ran keeps its name, and its folder still becomes the agent's directory", async () => {
  const S = { id: "S", name: "My Thing", named: true, folder: CH };
  const views = await startFirstAgent(S, VAULT);
  assert.deepEqual(renames(), []);
  assert.deepEqual(movesOf(), []);
  assert.equal(await listedUnderS(views, S, SRC), "sp-S");
});

test("SR2 unfocused plain terminals are listed under the space that owns their directory, else under Other tabs, whatever space they are members of", async () => {
  const V = { id: "V", name: "Vault App", folder: VAULT };
  const X = { id: "X", name: "Elsewhere", folder: ELSEWHERE };
  host.set(scene({
    spaces: [V, X],
    terminals: [plain("p1", "X", VAULT), plain("p2", "V", SRC), plain("p3", "V", "/tmp"), plain("p4", "X", LIB)],
  }));
  const views = await mountBoth();
  await settleAll(views);
  const groups = {};
  for (const p of ["p1", "p2", "p3", "p4"]) groups[p] = await groupOf(views[1], p);
  assert.deepEqual(groups, { p1: "sp-V", p2: "sp-V", p3: "other-tabs", p4: "other-tabs" });
});

// Two open spaces, V (vault-app) and C (coordinator-herdr); t1 is a member of V and has focus.
// t2 is another plain terminal in V, unfocused, in vault-app: the contrast that shows where a terminal is listed.
const VC = [
  { id: "V", name: "Vault App", folder: VAULT },
  { id: "C", name: "Coordinator Herdr", folder: CH },
];
const t1At = (cwd) => [plain("t1", "V", cwd), plain("t2", "V", VAULT)];

test("SR3 the focused terminal does not move or change group while it changes directory", async () => {
  host.set(scene({ spaces: VC, terminals: t1At(VAULT), focus: "t1" }));
  const views = await mountBoth();
  await settleAll(views);
  assert.equal(await groupOf(views[1], "t1"), "sp-V");
  for (const cwd of [CH, "/tmp"]) {
    host.set(scene({ spaces: VC, terminals: t1At(cwd), focus: "t1" }));
    await settleAll(views);
    assert.deepEqual(movesOf(), [], `moved after cd ${cwd}`);
    assert.equal(await groupOf(views[1], "t1"), "sp-V", `group after cd ${cwd}`);
  }
});

// t1 has cd'd to `cwd` while focused, then focus moves to t2.
async function leaveFocus(cwd) {
  host.set(scene({ spaces: VC, terminals: t1At(VAULT), focus: "t1" }));
  const views = await mountBoth();
  await settleAll(views);
  host.set(scene({ spaces: VC, terminals: t1At(cwd), focus: "t1" }));
  await settleAll(views);
  assert.deepEqual(movesOf(), []);
  host.set(scene({ spaces: VC, terminals: t1At(cwd), focus: "t2" }));
  await settleAll(views);
  return views;
}

test("SR4(a) leaving focus moves a plain terminal into the space that owns its directory, once", async () => {
  const views = await leaveFocus(CH);
  assert.deepEqual(movesOf(), [{ terminal: "t1", space: "C" }]);
  assert.equal(await groupOf(views[1], "t1"), "sp-C");
});

test("SR4(b) leaving focus in a directory no space owns moves nothing, and lists the terminal under Other tabs", async () => {
  const views = await leaveFocus("/tmp");
  assert.deepEqual(movesOf(), []);
  assert.equal(await groupOf(views[1], "t1"), "other-tabs");
  // the contrast: t2, unfocused in vault-app, is under V (SR2), so "Other tabs" is not simply where every plain terminal goes
  assert.equal(await groupOf(views[1], "t2"), "sp-V");
});

// V and C each already have an agent (a1, a2), so neither is a space waiting for its first agent.
// t1, a plain terminal of V with focus, is in `cwd` when an agent starts in it. Returns the views, with the start's actions recorded.
const resident = [agent("a1", "V", VAULT), agent("a2", "C", CH)];
async function agentStartsIn(cwd) {
  host.set(scene({ spaces: VC, terminals: [...resident, plain("t1", "V", cwd)], focus: "t1" }));
  const views = await mountBoth();
  await settleAll(views);
  clear();
  host.set(scene({ spaces: VC, terminals: [...resident, agent("t1", "V", cwd)], focus: "t1" }));
  await settleAll(views);
  return views;
}

test("SR5(a) an agent starting in a directory another open space owns moves the terminal there, renaming nothing", async () => {
  await agentStartsIn(CH);
  assert.deepEqual(movesOf(), [{ terminal: "t1", space: "C" }]);
  assert.deepEqual(renames(), []);
});

test("SR5(b) an agent starting in a directory no open space owns makes one space for it, named New Repo, and moves the terminal into it", async () => {
  const views = await agentStartsIn(NEW_REPO);
  const made = host.spaceActions("space.new");
  assert.equal(made.length, 1);
  assert.equal(made[0].folder, NEW_REPO);
  // Herdr makes the space: with the name it was asked for, else from the folder (unnamed).
  host.set({ spaces: [...host.snapshot.spaces, space({ id: "N", name: made[0].name ?? "new-repo", named: Boolean(made[0].name), folder: NEW_REPO, index: 3, tabs: [] })] });
  await settleAll(views);
  assert.equal(host.spaceActions("space.new").length, 1);
  assert.deepEqual(movesOf(), [{ terminal: "t1", space: "N" }]);
  const rename = renames().find((r) => r.id === "N");
  assert.equal(rename?.name ?? made[0].name ?? "new-repo", "New Repo");
});

test("SR5(c) an agent starting in a sub-directory of its own space's folder moves nothing", async () => {
  await agentStartsIn(SRC);
  assert.deepEqual(movesOf(), []);
  assert.deepEqual(host.spaceActions("space.new"), []);
  assert.deepEqual(renames(), []);
});

test("SR5(d) a space with no agent yet gives way to another open space that owns the directory: the terminal moves there, nothing is renamed", async () => {
  const S = { id: "S", name: "Coordinator Herdr", named: false, folder: CH };
  const V = { id: "V", name: "Vault App", folder: VAULT };
  host.set(scene({ spaces: [S, V], terminals: [agent("a1", "V", VAULT), plain("t1", "S", VAULT)], focus: "t1" }));
  const views = await mountBoth();
  await settleAll(views);
  clear();
  host.set(scene({ spaces: [S, V], terminals: [agent("a1", "V", VAULT), agent("t1", "S", VAULT)], focus: "t1" }));
  await settleAll(views);
  assert.deepEqual(movesOf(), [{ terminal: "t1", space: "V" }]);
  assert.deepEqual(renames(), []);
});

// V is open with its agent a1. Herdr then makes a space N at V's folder holding agent t5 (an agent started there),
// and a + space M at the same folder with a plain terminal t6 and no agent.
test("SR6(a) a new space at an open space's folder holding an agent is folded into it (the agent moves, the new space closes); a + space with no agent is left alone", async () => {
  const V = { id: "V", name: "Vault App", folder: VAULT };
  host.set(scene({ spaces: [V], terminals: [agent("a1", "V", VAULT)], focus: "a1" }));
  const views = await mountBoth();
  await settleAll(views);
  clear();
  const N = { id: "N", name: "vault-app", named: false, folder: VAULT };
  const M = { id: "M", name: "vault-app", named: false, folder: VAULT };
  host.set(scene({ spaces: [V, N, M], terminals: [agent("a1", "V", VAULT), agent("t5", "N", VAULT), plain("t6", "M", VAULT)], focus: "a1" }));
  await settleAll(views);
  assert.deepEqual(movesOf(), [{ terminal: "t5", space: "V" }]);
  assert.deepEqual(host.spaceCloses(), [{ id: "N" }]);
});

const KEPT_HERE = { id: "k1", name: "vault-app", folder: VAULT };
const goneIds = (view) => host.spaceRows(view).filter((r) => r.gone).map((r) => r.id);
const keptIds = () => (host.snapshot.shared["spaces.kept"] ?? []).map((e) => e.id);

test("SR6(b) a kept entry at an open space's folder is deleted for good: gone from the list, and not back after a reload", async () => {
  host.set(scene({ spaces: [{ id: "V", name: "Vault App", folder: VAULT }], terminals: [agent("a1", "V", VAULT)], focus: "a1", kept: [KEPT_HERE] }));
  const views = await mountBoth();
  await settleAll(views);
  assert.deepEqual(goneIds(views[0]), []);
  assert.equal(keptIds().includes("k1"), false);
  // Reload: a fresh copy of the mod, reading the same shared state.
  await host.loadMod("coordinator-spaces");
  const reloaded = await host.mount("coordinator-spaces");
  await settleAll([reloaded]);
  assert.deepEqual(goneIds(reloaded), []);
  assert.equal(keptIds().includes("k1"), false);
});

test("SR6(c) a kept entry at a git repository below an open space's folder is kept", async () => {
  const kept = { id: "k2", name: "lib", folder: LIB };
  host.set(scene({ spaces: [{ id: "V", name: "Vault App", folder: VAULT }], terminals: [agent("a1", "V", VAULT)], focus: "a1", kept: [kept] }));
  const views = await mountBoth();
  await settleAll(views);
  assert.deepEqual(goneIds(views[0]), ["k2"]);
  assert.equal(keptIds().includes("k2"), true);
});
