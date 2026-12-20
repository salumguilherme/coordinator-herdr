// Acceptance tests for #4: retain surviving descendants and display unassigned agents.
// Driven through the real coordinator-agents entry point on the fake Herdr host (tests/support/).
// Expected values come from the criteria of #4 (AC7, AC8, AC9, AC11), not from a run of the code.
// Wording and presentation of the unassigned label were not agreed: AC9 matches it case-insensitively.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world } from "./support/snapshot.js";
import { withUnassignedAgent } from "./support/t4-unassigned.js";

beforeEach(() => host.reset());

const spaceA = [{ id: "A", name: "alpha", folder: "/work/alpha" }];

// Right-clicks the group header, clicks Close All and returns the close actions it caused, as "kind:target" strings, sorted.
async function closeAllFor(list, groupId) {
  host.clearActions();
  await list.rightClick(groupId);
  await host.overlay().click("group-close-all");
  return host.closes().map((c) => `${c.kind}:${c.target}`).sort();
}

test("AC7: a surviving descendant is visible under its live ancestor P in A and the finished intermediate C has no row", async () => {
  host.set(world({
    spaces: spaceA,
    terminals: [
      { address: "P", space: "A" },
      { address: "C", space: "A", parent: "P", state: "finished" },
      { address: "D", space: "A", parent: "C", pane: false },
    ],
    focus: "P",
  }));
  const list = await host.mount("coordinator-agents");

  const rows = host.agentRows(list);
  const d = rows.find((r) => r.id === "D");
  assert.ok(d, `D has a row; rows: ${JSON.stringify(rows.map((r) => r.id))}`);
  assert.equal(d.group, "sp-A");
  assert.equal(d.parent, "P");
  assert.equal(rows.some((r) => r.id === "C"), false, "no row represents the finished C");
});

test("AC8: a surviving descendant keeps space membership A, stays visible in A and stays in A's Close All after C leaves Herdr's records", async () => {
  host.set(world({
    spaces: spaceA,
    terminals: [
      { address: "P", space: "A" },
      { address: "C", space: "A", parent: "P" },
      { address: "D", parent: "C", pane: false }, // no explicit membership: A is verified through C
    ],
    focus: "P",
  }));
  const list = await host.mount("coordinator-agents");
  assert.equal(host.agentRows(list).find((r) => r.id === "D")?.group, "sp-A", "D is in A while C is on record");

  // C is removed from Herdr's records; D stays live and still names C as its parent.
  const snap = host.snapshot;
  host.set({
    terminals: snap.terminals.filter((t) => t.address !== "C"),
    panes: snap.panes.filter((p) => p.terminal !== "C"),
    agents: snap.agents.filter((a) => a.address !== "C"),
  });
  list.render();

  const d = host.agentRows(list).find((r) => r.id === "D");
  assert.ok(d, "D still has a row after C is gone");
  assert.equal(d.group, "sp-A");
  const closed = await closeAllFor(list, "sp-A");
  assert.ok(closed.includes("terminal:D"), `Close All for A targets D; closes: ${JSON.stringify(closed)}`);
});

test("AC9: an unassigned agent U is shown as unassigned and Close All for A has no target identifying U", async () => {
  host.set(withUnassignedAgent(world({
    spaces: spaceA,
    terminals: [{ address: "P", space: "A" }],
    focus: "P",
  }), { address: "U" }));
  const list = await host.mount("coordinator-agents");

  const rows = host.agentRows(list);
  const u = rows.find((r) => r.id === "U");
  assert.ok(u, `U has a row; rows: ${JSON.stringify(rows.map((r) => r.id))}`);
  assert.notEqual(u.group, "sp-A", "U is not shown in A");
  const header = rows.find((r) => r.kind === "header" && r.id === u.group);
  assert.match(`${header?.text ?? ""} ${u.text}`, /unassigned/i);

  assert.deepEqual(await closeAllFor(list, "sp-A"), ["pane:p-P"]);
});

test("AC11: Close All for P's group targets exactly P and its surviving descendant D, and not the finished C", async () => {
  host.set(world({
    spaces: spaceA,
    terminals: [
      { address: "P", space: "A" },
      { address: "C", space: "A", parent: "P", state: "finished" },
      { address: "D", space: "A", parent: "C", pane: false },
    ],
    focus: "P",
  }));
  const list = await host.mount("coordinator-agents");

  assert.deepEqual(await closeAllFor(list, "sp-A"), ["pane:p-P", "terminal:D"]);
});
