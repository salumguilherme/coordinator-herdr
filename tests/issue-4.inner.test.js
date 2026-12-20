// Inner tests for #4 (surviving descendants, unassigned agents). Seam: coordinator-agents main.js on the fake host.
// Each covers behaviour the acceptance tests (AC7, AC8, AC9, AC11) do not reach cheaply.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world } from "./support/snapshot.js";
import { withUnassignedAgent } from "./support/t4-unassigned.js";

beforeEach(() => host.reset());

const spaces = [{ id: "A", name: "alpha", folder: "/work/alpha" }, { id: "B", name: "beta", folder: "/work/beta" }];

// Inner: once C has left Herdr's records, D stays nested under its nearest remembered ancestor that is still there (P).
// AC8 only checks D's group and close target, which would also hold for a row shown flat or under the wrong parent.
test("surviving descendant stays under its remembered live ancestor after the intermediate leaves records", async () => {
  host.set(world({
    spaces: [spaces[0]],
    terminals: [
      { address: "P", space: "A" },
      { address: "C", space: "A", parent: "P" },
      { address: "D", parent: "C", pane: false },
    ],
    focus: "P",
  }));
  const list = await host.mount("coordinator-agents");
  assert.equal(host.agentRows(list).find((r) => r.id === "D")?.depth, 2, "D is under C while C is on record");
  const snap = host.snapshot;
  host.set({
    terminals: snap.terminals.filter((t) => t.address !== "C"),
    panes: snap.panes.filter((p) => p.terminal !== "C"),
    agents: snap.agents.filter((a) => a.address !== "C"),
  });
  list.render();
  const rows = host.agentRows(list);
  const d = rows.find((r) => r.id === "D");
  assert.equal(d?.parent, "P", JSON.stringify(rows));
  assert.equal(d.depth, 1, "D sits directly under P");
});

// Inner: a terminal that leaves Herdr's records is forgotten, so one that comes back under the same address with no
// membership is unassigned, not given its old space. AC8 only covers a descendant that stays.
test("a terminal that left the records does not keep its old space when it returns without membership", async () => {
  const withD = (extra) => world({
    spaces: [spaces[0]],
    terminals: [{ address: "P", space: "A" }, { address: "C", space: "A", parent: "P" }, { address: "D", parent: "C", pane: false }, ...extra],
    focus: "P",
  });
  host.set(withD([]));
  const list = await host.mount("coordinator-agents");
  assert.equal(host.agentRows(list).find((r) => r.id === "D")?.group, "sp-A", "D is in A while C is on record");
  // D and C are gone; a render sees the records without them.
  host.set(world({ spaces: [spaces[0]], terminals: [{ address: "P", space: "A" }], focus: "P" }));
  list.render();
  // D returns as a live agent with no space, no label and no parent.
  host.set(withUnassignedAgent(world({ spaces: [spaces[0]], terminals: [{ address: "P", space: "A" }], focus: "P" }), { address: "D" }));
  list.render();
  const rows = host.agentRows(list);
  const d = rows.find((r) => r.id === "D");
  assert.ok(d, "D has a row");
  assert.notEqual(d.group, "sp-A");
});

// Inner: unassigned agents that Herdr lists apart are still gathered in one group, after the spaces.
// AC9 has a single unassigned agent, so it cannot show the grouping or the order.
test("unassigned agents listed apart share one Unassigned group, placed after the spaces", async () => {
  let w = world({
    spaces,
    terminals: [{ address: "P", space: "A" }, { address: "Q", space: "B" }],
    focus: "P",
  });
  w = withUnassignedAgent(w, { address: "U1", tab: "orphan-1" });
  w = withUnassignedAgent(w, { address: "U2", tab: "orphan-2" });
  // Herdr lists U1, then Q, then U2: Q's space sits between the two unassigned agents.
  const order = ["P", "U1", "Q", "U2"];
  w = { ...w, agents: order.map((a) => w.agents.find((x) => x.address === a)) };
  host.set(w);
  const list = await host.mount("coordinator-agents");
  const rows = host.agentRows(list);
  const headers = rows.filter((r) => r.kind === "header");
  assert.equal(headers.filter((h) => /unassigned/i.test(h.text)).length, 1);
  assert.match(headers.at(-1).text, /unassigned/i);
  const unassigned = headers.at(-1).id;
  assert.deepEqual(rows.filter((r) => r.kind === "agent" && r.group === unassigned).map((r) => r.id).sort(), ["U1", "U2"]);
});
