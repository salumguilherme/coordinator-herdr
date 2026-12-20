// Inner tests for #5, behaviour the two acceptance tests (AC14, AC17) do not reach:
// the block must be exact. It must not fire for children Herdr would not end, or children the close already lists,
// and it must follow the chain of dependent children below an in-scope child.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world } from "./support/snapshot.js";

beforeEach(() => host.reset());

const spaces = [
  { id: "A", name: "alpha", folder: "/work/alpha" },
  { id: "B", name: "beta", folder: "/work/beta" },
];
const P = { address: "tp1", space: "A", name: "parent-agent-p", cwd: "/work/alpha" };

async function closeAllA(terminals) {
  host.set(world({ spaces, terminals, focus: "tp1" }));
  const list = await host.mount("coordinator-agents");
  host.clearActions();
  await list.rightClick("sp-A");
  await host.overlay().click("group-close-all");
  await host.settle();
}

// Why not acceptance: AC14/AC17 only cover a dependent child. An independent one (die_with_parent false, --outlive-parent)
// survives its parent in Herdr, so blocking on it would refuse a safe close; the criteria do not state this control case.
test("inner: an independent child (outlives its parent) in another space does not block Close All", async () => {
  await closeAllA([P, { address: "tc9", space: "B", parent: "tp1", dieWithParent: false, name: "child-agent-in-beta" }]);
  assert.deepEqual(host.closes().map((c) => c.target), ["p-tp1"]);
  assert.deepEqual(host.notifications, []);
});

// Why not acceptance: the criteria cover a child in another space only. A dependent child in the same space is listed
// by Close All itself, so it is closed with its parent and must not trigger the block.
test("inner: a dependent child in the same space is closed with its parent, not blocked", async () => {
  await closeAllA([P, { address: "tc2", space: "A", parent: "tp1", dieWithParent: true, name: "child-agent-in-alpha" }]);
  assert.equal(host.closes().length, 2); // P and its same-space child both go
  assert.deepEqual(host.notifications, []);
});

// Why not acceptance: AC14/AC17 put C directly under P. Herdr ends dependents at any depth, so a dependent grandchild
// (G, in B) under C is also ended with P: the feedback must name it too, not only the child directly under P.
test("inner: Close All blocked by a dependent child in another space names its dependent grandchild as well", async () => {
  await closeAllA([
    P,
    { address: "tc9", space: "B", parent: "tp1", dieWithParent: true, name: "child-agent-in-beta" },
    { address: "tg2", space: "B", parent: "tc9", dieWithParent: true, name: "grandchild-agent-in-beta" },
  ]);
  assert.deepEqual({ closes: host.closes(), spaceCloses: host.spaceCloses() }, { closes: [], spaceCloses: [] });
  assert.match(host.notifications.map((n) => `${n.title} ${n.body}`).join("\n"), /grandchild-agent-in-beta/);
});
