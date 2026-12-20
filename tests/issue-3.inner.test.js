// Inner test for #3. Covers: a hidden descendant of a cross-space child. The acceptance tests (AC12, AC16) use a
// pane-bearing child, so they never show that the child's own hidden sub-agents also leave the parent's group:
// they inherit the child's space (B), not its parent's (A). Setting up that chain at the top seam is slow, so it sits here.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world } from "./support/snapshot.js";

beforeEach(() => host.reset());

const spaces = [{ id: "A", name: "alpha", folder: "/work/alpha" }, { id: "B", name: "beta", folder: "/work/beta" }];

test("a hidden sub-agent of a cross-space child follows the child's space, so Close All for A leaves both live", async () => {
  host.set(world({
    spaces,
    terminals: [
      { address: "P", space: "A" },
      { address: "C", space: "B", parent: "P", pane: false },
      { address: "D", parent: "C", pane: false },
    ],
  }));
  const list = await host.mount("coordinator-agents");
  host.clearActions();
  await list.rightClick("sp-A");
  await host.overlay().click("group-close-all");

  assert.deepEqual(host.closes().map((c) => `${c.kind}:${c.target}`).sort(), ["pane:p-P"]);
});
