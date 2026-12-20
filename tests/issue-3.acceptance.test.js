// Acceptance tests for #3: agent grouping and Close All follow space membership.
// One test per criterion (AC5, AC6, AC12, AC13, AC15, AC16 of the parent spec, #1). Everything goes through
// the Coordinator agents mod's real entry points on the fake Herdr host (tests/support/): rows as drawn,
// and the close actions the group menu's Close All records. Expected values are the criteria's literals.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world } from "./support/snapshot.js";

beforeEach(() => host.reset());

const spaces = [{ id: "A", name: "alpha", folder: "/work/alpha" }, { id: "B", name: "beta", folder: "/work/beta" }];

// The close actions as a sorted set of "kind:target" strings, so order never matters.
const closedSet = () => host.closes().map((c) => `${c.kind}:${c.target}`).sort();

// Right-click a group header, then press Close All in the menu that opens.
async function closeAll(list, groupId) {
  await list.rightClick(groupId);
  await host.overlay().click("group-close-all");
}

test("AC5: a child explicitly assigned to B is drawn in B, with no row under its parent in A", async () => {
  host.set(world({
    spaces,
    terminals: [
      { address: "P", space: "A" },
      { address: "C", space: "B", parent: "P" },
    ],
  }));
  const list = await host.mount("coordinator-agents");
  const rows = host.agentRows(list);

  assert.deepEqual(rows.filter((r) => r.id === "P").map((r) => r.group), ["sp-A"]);
  assert.deepEqual(rows.filter((r) => r.id === "C").map((r) => [r.group, r.kind]), [["sp-B", "agent"]]);
  assert.deepEqual(rows.filter((r) => r.id === "C" && r.group === "sp-A"), []);
});

test("AC6: hidden sub-agents with no explicit membership belong to the space of their parent, C nested under P and D under C", async () => {
  host.set(world({
    spaces,
    terminals: [
      { address: "P", space: "A" },
      { address: "C", parent: "P", pane: false },
      { address: "D", parent: "C", pane: false },
    ],
  }));
  const list = await host.mount("coordinator-agents");
  const rows = host.agentRows(list).filter((r) => r.kind !== "header");

  assert.deepEqual(rows.map((r) => [r.id, r.group]), [["P", "sp-A"], ["C", "sp-A"], ["D", "sp-A"]]);
  const [p, c, d] = rows;
  assert.equal(p.kind, "agent");
  assert.equal(c.kind, "sub");
  assert.equal(d.kind, "sub");
  assert.equal(c.parent, "P");
  assert.ok(c.depth > p.depth, "C is indented under P");
  assert.equal(d.depth, c.depth + 1, "D is indented one level under C");
});

test("AC12: Close All for A's group targets exactly P, and the independent child C in B stays live", async () => {
  host.set(world({
    spaces,
    terminals: [
      { address: "P", space: "A" },
      { address: "C", space: "B", parent: "P" },
    ],
  }));
  const list = await host.mount("coordinator-agents");
  host.clearActions();
  await closeAll(list, "sp-A");

  assert.deepEqual(closedSet(), ["pane:p-P"]);
});

test("AC13: Close All for Pinned targets pinned P, its hidden child C and the displayed non-agent tab, not unpinned Q, and membership stays A", async () => {
  const withShellTab = [{
    id: "A", name: "alpha", folder: "/work/alpha",
    tabs: [
      { id: "A-tab1", name: "1", named: false, settled: false, index: 1 },
      { id: "A-tab2", name: "shell", named: true, settled: false, index: 2 },
    ],
  }, spaces[1]];
  host.set(world({
    spaces: withShellTab,
    terminals: [
      { address: "P", space: "A", pinned: true },
      { address: "C", space: "A", parent: "P", pane: false },
      { address: "Q", space: "A" },
    ],
  }));
  const list = await host.mount("coordinator-agents");
  host.clearActions();
  await closeAll(list, "pinned");

  // Agent targets exactly {P, C}; the displayed non-agent tab stays eligible; Q is not closed.
  assert.deepEqual(closedSet(), ["pane:p-P", "tab:A-tab2", "terminal:C"]);
  // Pinning is presentation only: nothing was moved or relabelled.
  assert.deepEqual(host.moves(), []);
});

test("AC15: a live same-space child that appears after the menu opened is in the targets at click time", async () => {
  host.set(world({ spaces, terminals: [{ address: "P", space: "A" }] }));
  const list = await host.mount("coordinator-agents");
  await list.rightClick("sp-A"); // menu opened when P was the only target
  host.overlay().render(); // the host draws a popup as it opens, before the snapshot changes

  host.set(world({
    spaces,
    terminals: [
      { address: "P", space: "A" },
      { address: "C", space: "A", parent: "P", pane: false },
    ],
  }));
  host.clearActions();
  await host.overlay().click("group-close-all");

  assert.deepEqual(closedSet(), ["pane:p-P", "terminal:C"]);
});

test("AC16: a child that moved to B after the menu opened is not in A's targets at click time and stays live", async () => {
  host.set(world({
    spaces,
    terminals: [
      { address: "P", space: "A" },
      { address: "C", space: "A", parent: "P" },
    ],
  }));
  const list = await host.mount("coordinator-agents");
  await list.rightClick("sp-A"); // menu opened for P in A with C beside it
  host.overlay().render(); // the host draws a popup as it opens, before the snapshot changes

  host.set(world({
    spaces,
    terminals: [
      { address: "P", space: "A" },
      { address: "C", space: "B", parent: "P" },
    ],
  }));
  host.clearActions();
  await host.overlay().click("group-close-all");

  assert.deepEqual(closedSet(), ["pane:p-P"]);
});
