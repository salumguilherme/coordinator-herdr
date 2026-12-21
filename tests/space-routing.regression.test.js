// Regression tests for the review fixes of space routing (F1, F2, F3, F5, Q4 of REPORT-sr-review, 21/12/2026).
// Each test names the behaviour it protects and why the acceptance tests (SR1-SR6) do not reach it.
// Seams are the acceptance tests': both mods mounted on the fake host; listing read with host.agentRows(view) and
// host.spaceRows(view); moves with host.moves(); space actions with host.spaceActions(...) and host.spaceCloses();
// the .git test answered through host.onExec; focus, cwd and agent changes through host.set.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world } from "./support/snapshot.js";

const T0 = 1_000_000;
const CH = "/Users/guis/Claude/coordinator-herdr";
const VAULT = "/Users/guis/dz/vault-app";
const NEW_REPO = "/Users/guis/dz/new-repo";
const ELSEWHERE = "/Users/guis/dz/elsewhere";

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
  host.onExec((cmd, args) => (cmd === "test" && args[0] === "-e" ? { code: 1 } : undefined)); // no directory is a git repository
  host.onHc(onHc);
});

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
const plain = (address, space, cwd, more = {}) => ({ address, space, cwd, agent: false, ...more });
const agent = (address, space, cwd, more = {}) => ({ address, space, cwd, ...more });

const mountBoth = async () => [await host.mount("coordinator-spaces"), await host.mount("coordinator-agents")];

// Runs the views for a while after a change: each step moves the clock and draws the views again.
async function step(views, ms) {
  clock += ms;
  host.setNow(clock);
  for (const v of views) v.render();
  await host.settle();
  for (const v of views) v.render();
  for (const c of host.spaceCloses().slice(applied)) host.set({ spaces: host.snapshot.spaces.filter((s) => s.id !== c.id) });
  applied = host.spaceCloses().length;
}
const settleAll = async (views) => { for (const ms of [100, 1500, 3500]) await step(views, ms); };
const clear = () => { host.clearActions(); applied = 0; };
const movesOf = () => host.moves().map(({ terminal, space }) => ({ terminal, space }));
const renames = () => host.spaceActions("space.rename");

async function groupOf(agentsView, address) {
  const header = host.agentRows(agentsView).find((r) => r.id === "other-tabs");
  if (header && /\d$/.test(header.text)) { await agentsView.click("other-tabs"); agentsView.render(); }
  const row = host.agentRows(agentsView).find((r) => r.id === address || r.id === `tab-${tabId(address)}`);
  return row ? row.group : null;
}

const VC = [
  { id: "V", name: "Vault App", folder: VAULT },
  { id: "C", name: "Coordinator Herdr", folder: CH },
];
const resident = [agent("a1", "V", VAULT), agent("a2", "C", CH)];

// F1. The acceptance tests move a terminal to a space once. A terminal moved to C, then moved away by the person,
// that meets the same rule again must be moved again: the router must not remember the first move as "already asked".
test("F1 a terminal moved to a space and later put back elsewhere is moved to that space again", async () => {
  const at = (space, cwd) => [...resident, plain("t1", space, cwd), plain("t2", "V", VAULT)];
  host.set(scene({ spaces: VC, terminals: at("V", VAULT), focus: "t1" }));
  const views = await mountBoth();
  await settleAll(views);
  host.set(scene({ spaces: VC, terminals: at("V", CH), focus: "t1" }));
  await settleAll(views);
  host.set(scene({ spaces: VC, terminals: at("V", CH), focus: "t2" }));
  await settleAll(views);
  assert.deepEqual(movesOf(), [{ terminal: "t1", space: "C" }]); // the first move, taken by Herdr (onHc)
  // The person moves t1 back to V, focuses it, then leaves it again, its directory still C's.
  host.set(scene({ spaces: VC, terminals: at("V", CH), focus: "t1" }));
  await settleAll(views);
  host.set(scene({ spaces: VC, terminals: at("V", CH), focus: "t2" }));
  await settleAll(views);
  assert.deepEqual(movesOf(), [{ terminal: "t1", space: "C" }, { terminal: "t1", space: "C" }]);
});

// F2. The spaces mod renames a new unnamed space to title case (and Herdr then reports it named). That must not make
// the space "unnamed" for good: a name the person gives it afterwards survives its first agent (SR1b(b)), which the
// acceptance test only checks for a space the mod never renamed.
const RAW = { id: "S", name: "coordinator-herdr", named: false, folder: CH };
async function autoNamedSpace() {
  const X = { id: "X", name: "Elsewhere", folder: ELSEWHERE };
  host.set(scene({ spaces: [X], terminals: [] }));
  const views = await mountBoth();
  await settleAll(views);
  host.set(scene({ spaces: [RAW, X], terminals: [plain("t1", "S", VAULT)], focus: "t1" })); // Herdr adds the + space
  await settleAll(views);
  assert.deepEqual(renames(), [{ id: "S", name: "Coordinator Herdr" }]); // the spaces mod's own default rename
  return { views, X };
}

test("F2 a name the person gives a space after its default rename is kept when its first agent starts", async () => {
  const { views, X } = await autoNamedSpace();
  const mine = { ...RAW, name: "My Thing", named: true };
  host.set(scene({ spaces: [mine, X], terminals: [plain("t1", "S", VAULT)], focus: "t1" }));
  await settleAll(views);
  clear();
  host.set(scene({ spaces: [mine, X], terminals: [agent("t1", "S", VAULT)], focus: "t1" }));
  await settleAll(views);
  assert.deepEqual(renames(), []);
});

// The other side of F2: a space that still has the default name the mod gave it is named by its first agent (SR1).
test("F2 a space still carrying its default rename is named after its first agent's directory", async () => {
  const { views, X } = await autoNamedSpace();
  const dflt = { ...RAW, name: "Coordinator Herdr", named: true };
  host.set(scene({ spaces: [dflt, X], terminals: [plain("t1", "S", VAULT)], focus: "t1" }));
  await settleAll(views);
  clear();
  host.set(scene({ spaces: [dflt, X], terminals: [agent("t1", "S", VAULT)], focus: "t1" }));
  await settleAll(views);
  assert.deepEqual(renames(), [{ id: "S", name: "Vault App" }]);
});

// F3. Herdr makes a terminal first and shows its agent a render later. SR6(a)'s fold must close the duplicate
// space when the agent appears after the space itself, which the acceptance test (agent present on the first render) does not reach.
test("F3 a new space at an open space's folder whose agent appears a render later is folded into it and closed", async () => {
  const V = { id: "V", name: "Vault App", folder: VAULT };
  const N = { id: "N", name: "vault-app", named: false, folder: VAULT };
  host.set(scene({ spaces: [V], terminals: [agent("a1", "V", VAULT)], focus: "a1" }));
  const views = await mountBoth();
  await settleAll(views);
  clear();
  host.set(scene({ spaces: [V, N], terminals: [agent("a1", "V", VAULT), plain("t5", "N", VAULT)], focus: "a1" }));
  await settleAll(views);
  host.set(scene({ spaces: [V, N], terminals: [agent("a1", "V", VAULT), agent("t5", "N", VAULT)], focus: "a1" }));
  await settleAll(views);
  assert.deepEqual(movesOf(), [{ terminal: "t5", space: "V" }]);
  assert.deepEqual(host.spaceCloses(), [{ id: "N" }]);
});

// F5. A sub-agent (a terminal with a parent, ADR 0001) stays in its parent's space: an agent starting in it, in
// another space's directory or in one no space owns, moves it nowhere and makes no space (SR5(a) and (b) are for terminals with no parent).
async function subAgentStartsIn(cwd) {
  const child = (isAgent) => [...resident, { address: "t1", space: "V", cwd, parent: "a1", agent: isAgent }];
  host.set(scene({ spaces: VC, terminals: child(false), focus: "t1" }));
  const views = await mountBoth();
  await settleAll(views);
  clear();
  host.set(scene({ spaces: VC, terminals: child(true), focus: "t1" }));
  await settleAll(views);
  return views;
}

test("F5 a sub-agent starting in another open space's directory is not moved out of its parent's space", async () => {
  await subAgentStartsIn(CH);
  assert.deepEqual(movesOf(), []);
  assert.deepEqual(renames(), []);
});

test("F5 a sub-agent starting in a directory no open space owns is not given a space of its own", async () => {
  await subAgentStartsIn(NEW_REPO);
  assert.deepEqual(host.spaceActions("space.new"), []);
  assert.deepEqual(movesOf(), []);
});

// Q4. A + space nobody has used (no agent has run in it, still unnamed) opened in a broad folder such as the home
// folder owns no directory: it neither collects every unfocused terminal nor makes kept entries below it be deleted for good.
// (A space with no agent that the person named, as in SR2, still owns its folder.)
test("Q4 a fresh + space in the home folder owns nothing: terminals stay under Other tabs and a kept entry below it is kept", async () => {
  const P = { id: "P", name: "guis", named: false, folder: "/Users/guis" };
  const X = { id: "X", name: "Elsewhere", folder: ELSEWHERE };
  const keptEntry = { id: "k3", name: "old-thing", folder: "/Users/guis/dz/old-thing" };
  host.set(scene({ spaces: [P, X], terminals: [plain("p1", "X", "/Users/guis/dz/other")], kept: [keptEntry] }));
  const views = await mountBoth();
  await settleAll(views);
  assert.equal(await groupOf(views[1], "p1"), "other-tabs");
  assert.deepEqual(host.spaceRows(views[0]).filter((r) => r.gone).map((r) => r.id), ["k3"]);
  assert.equal((host.snapshot.shared["spaces.kept"] ?? []).some((e) => e.id === "k3"), true);
});

// END
