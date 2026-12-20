// Acceptance tests for #5: Close All is blocked when it would end a dependent child of another space.
// Seam: the coordinator-agents mod's group menu, driven through the fake Herdr host. A dependent child
// is a live terminal with a parent and die_with_parent true (checked live, notes/lifetime.md: hc run
// --parent gives true, --outlive-parent false; Herdr ends the dependent child when its parent ends).
// The feedback wording was not agreed, so these tests only look for a notification that names the child.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world } from "./support/snapshot.js";

beforeEach(() => host.reset());

const spaces = [
  { id: "A", name: "alpha", folder: "/work/alpha" },
  { id: "B", name: "beta", folder: "/work/beta" },
];

// P (and Q) are agents in space A; C is a dependent child of P that belongs to space B.
const agentP = { address: "tp1", space: "A", name: "parent-agent-p", cwd: "/work/alpha" };
const agentQ = { address: "tq1", space: "A", name: "other-agent-q", cwd: "/work/alpha" };
const childC = { address: "tc9", space: "B", parent: "tp1", dieWithParent: true, name: "child-agent-in-beta", cwd: "/work/beta" };

// Anything the user was told: every notification's title and body, in one string.
const feedback = () => host.notifications.map((n) => `${n.title ?? ""} ${n.body ?? ""}`).join("\n");
// Feedback identifies C when it names C, by its name or its address.
const namesC = () => /child-agent-in-beta|tc9/.test(feedback());
const dispatchedCloses = () => ({ closes: host.closes(), spaceCloses: host.spaceCloses() });

test("AC14: Close All for space A dispatches no close action and names C when P in A has a dependent live child C in B", async () => {
  host.set(world({ spaces, terminals: [agentP, childC], focus: "tp1" }));
  const list = await host.mount("coordinator-agents");

  host.clearActions();
  await list.rightClick("sp-A");
  await host.overlay().click("group-close-all");
  await host.settle();

  assert.deepEqual(dispatchedCloses(), { closes: [], spaceCloses: [] });
  assert.ok(namesC(), `feedback should identify C, got: ${JSON.stringify(host.notifications)}`);
});

test("AC17: Close All for space A dispatches no close action for P or Q and names C when a dependent child C in B appears under P after the menu opened", async () => {
  host.set(world({ spaces, terminals: [agentP, agentQ], focus: "tp1" }));
  const list = await host.mount("coordinator-agents");

  host.clearActions();
  await list.rightClick("sp-A");
  const menu = host.overlay();
  // C appears under P while the menu is open.
  host.set(world({ spaces, terminals: [agentP, agentQ, childC], focus: "tp1" }));
  await menu.click("group-close-all");
  await host.settle();

  assert.deepEqual(dispatchedCloses(), { closes: [], spaceCloses: [] });
  assert.ok(namesC(), `feedback should identify C, got: ${JSON.stringify(host.notifications)}`);
});
