// Inner tests for #2. The acceptance tests (AC3, AC4) cover the reopen with one matching space, two, and none.
// These two cover what they leave out and that is slow to set up there: a space made by someone else while a
// reopen is pending (a different folder, so it must not be taken for the reopen), and a failure reported once only.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world, space } from "./support/snapshot.js";

beforeEach(() => host.reset());

const T0 = 1_000_000;
const KEPT_A = { id: "A", name: "Client Work", named: true, folder: "/work/project", color: "#123456" };

async function later(list, ms) {
  host.setNow(T0 + ms);
  list.render();
  await host.settle();
  list.render();
}

async function reopenA() {
  host.setNow(T0);
  host.set(world({ spaces: [{ id: "U", name: "unrelated", folder: "/work/unrelated" }], kept: [KEPT_A], shared: { "space.colors": { A: KEPT_A.color } } }));
  const list = await host.mount("coordinator-spaces");
  await later(list, 0);
  await list.click("space-gone-A");
  return list;
}

test("a new space at another folder during a pending reopen is not taken for it, and the reopen still completes", async () => {
  const list = await reopenA();
  host.set({ spaces: [...host.snapshot.spaces, space({ id: "X", name: "Client Work", folder: "/work/elsewhere", index: 2 })] });
  for (const ms of [100, 1600, 5000]) await later(list, ms);
  assert.equal(host.spaceRows(list).find((r) => r.id === "A")?.gone, true, "kept A is not given to X");
  assert.notEqual(host.snapshot.shared["space.colors"]?.X, KEPT_A.color);
  assert.deepEqual(host.notifications, [], "no failure while the request is still waiting");

  host.set({ spaces: [...host.snapshot.spaces, space({ id: "B", name: "Client Work", folder: "/work/project", index: 3 })] });
  for (const ms of [6000, 7600]) await later(list, ms);
  assert.deepEqual(host.spaceRows(list).map((r) => [r.id, r.gone]), [["U", false], ["X", false], ["B", false]]);
  assert.equal(host.snapshot.shared["space.colors"].B, KEPT_A.color);
});

test("a failed reopen is reported once, however often the list is drawn afterwards", async () => {
  const list = await reopenA();
  for (const ms of [40000, 50000, 60000, 600000]) await later(list, ms);
  assert.equal(host.notifications.length, 1);
});
