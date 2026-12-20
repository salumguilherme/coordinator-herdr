// Inner test for #6. Behaviour: a refused launch (no valid local space chosen) tells the user so,
// instead of failing silently. AC22 and AC23 only assert zero launches, so they cannot see this.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world } from "./support/snapshot.js";
import { mountList, openNewAgent, startAgent } from "./support/t6-new-agent.js";

beforeEach(() => host.reset());

test("a launch refused for want of a valid local space raises one notification", async () => {
  host.set(world({ spaces: [{ id: "R", machine: "m1", folder: "/remote/work" }, { id: "A", folder: "/work/a" }], focus: { space: "R" } }));
  const menu = await openNewAgent(await mountList());
  host.clearActions();
  await startAgent(menu);
  assert.deepEqual(host.launches(), []);
  assert.equal(host.notifications.length, 1);
});
