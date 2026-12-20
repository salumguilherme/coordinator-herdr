// Acceptance tests for ticket #2: preserve distinct spaces and explicit reopen of a kept space.
// Seam: the coordinator-spaces list (and, for membership, the coordinator-agents list) mounted through
// the fake Herdr host. Expected values come from the ticket's criteria, not from the code's output.
// Where the ticket says wording or timeout was not agreed, only the outcome is asserted.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world, space } from "./support/snapshot.js";

const T0 = 1_000_000;
const PROJECT = "/work/project";

beforeEach(() => host.reset());

// Moves the clock on and draws the list again (new spaces show 1.5 s after they appear).
async function later(list, ms) {
  host.setNow(T0 + ms);
  list.render();
  await host.settle();
  list.render();
}

const rowOf = (list, id) => host.spaceRows(list).find((r) => r.id === id);
const sharedMap = (key) => host.snapshot.shared[key] ?? {};

// What Herdr does for the space.new the list asked for: a new live space at the folder, with the name given.
function herdrCreates(ids) {
  const asked = host.spaceActions("space.new");
  assert.equal(asked.length, 1, "the explicit reopen asks Herdr for exactly one new space");
  const { folder, name } = asked[0];
  return [...host.snapshot.spaces, ...ids.map((id, i) => space({ id, name: name ?? id, folder: folder ?? PROJECT, index: host.snapshot.spaces.length + i + 1 }))];
}

test("AC1: a second live space at the same working directory is kept apart, with no automatic move or close", async () => {
  host.setNow(T0);
  host.set(world({
    spaces: [{ id: "A", name: "alpha", folder: PROJECT }],
    terminals: [{ address: "tA", space: "A", cwd: PROJECT }],
  }));
  const list = await host.mount("coordinator-spaces");
  await later(list, 0);

  host.set(world({
    spaces: [{ id: "A", name: "alpha", folder: PROJECT }, { id: "B", name: "beta", folder: PROJECT }],
    terminals: [{ address: "tA", space: "A", cwd: PROJECT }, { address: "tB", space: "B", cwd: PROJECT }],
    focus: "tB",
  }));
  for (const ms of [100, 1600, 3000, 10000, 25000]) await later(list, ms);

  assert.deepEqual(host.moves(), []);
  assert.deepEqual(host.spaceCloses(), []);
  const rows = host.spaceRows(list).map((r) => [r.id, r.gone]);
  assert.deepEqual(rows, [["A", false], ["B", false]]);

  const agents = await host.mount("coordinator-agents");
  const byAgent = Object.fromEntries(host.agentRows(agents).filter((r) => r.kind === "agent").map((r) => [r.id, r.group]));
  assert.deepEqual(byAgent, { tA: "sp-A", tB: "sp-B" });
});

test("AC2: a new space at a kept space's folder, without a reopen, leaves kept A and live B as separate spaces", async () => {
  host.setNow(T0);
  host.set(world({
    spaces: [{ id: "C", name: "other", folder: "/work/other" }],
    kept: [{ id: "A", name: "alpha", folder: PROJECT }],
  }));
  const list = await host.mount("coordinator-spaces");
  await later(list, 0);

  host.set({ spaces: [...host.snapshot.spaces, space({ id: "B", name: "beta", folder: PROJECT, index: 2 })] });
  for (const ms of [100, 1600, 5000]) await later(list, ms);

  assert.equal(rowOf(list, "A")?.gone, true, "kept A is still listed as a closed space");
  assert.equal(rowOf(list, "B")?.gone, false, "B is listed as a live space");
  assert.deepEqual(host.spaceRows(list).map((r) => r.id).sort(), ["A", "B", "C"]);
});

// Kept A: named "Client Work", with a colour (not in Coordinator's palette) and a picture of its own.
const KEPT_A = { id: "A", name: "Client Work", named: true, folder: PROJECT, color: "#123456", icon: "/Users/test/.config/herdr-app/data/coordinator-spaces/icons/A-1.png" };
const UNRELATED = { id: "U", name: "unrelated", folder: "/work/unrelated", color: "#98c379" };

// A list showing kept A and one unrelated live space U, drawn once, then A's row clicked (the explicit reopen).
async function reopenA() {
  host.setNow(T0);
  host.set(world({
    spaces: [UNRELATED],
    kept: [KEPT_A],
    shared: { "space.colors": { A: KEPT_A.color, U: UNRELATED.color }, "space.icons": { A: KEPT_A.icon } },
  }));
  const list = await host.mount("coordinator-spaces");
  await later(list, 0);
  await list.click("space-gone-A");
  return list;
}

test("AC3: a reliably correlated reopen restores kept A's name, colour and icon on the new space, as one entry", async () => {
  const list = await reopenA();
  host.set({ spaces: herdrCreates(["B"]) });
  for (const ms of [100, 1600, 5000]) await later(list, ms);

  const rows = host.spaceRows(list);
  assert.deepEqual(rows.map((r) => [r.id, r.gone]), [["U", false], ["B", false]], "B stands for A; no separate entry for A remains");
  assert.match(rowOf(list, "B").text, /Client Work/);
  assert.equal(sharedMap("space.colors").B, KEPT_A.color);
  assert.equal(sharedMap("space.icons").B, KEPT_A.icon);
});

test("AC4: a reopen that fails or turns ambiguous keeps kept A, leaves unrelated spaces alone and reports the failure", async (t) => {
  await t.test("the request fails: no space ever appears", async () => {
    const list = await reopenA();
    for (const ms of [5000, 60000, 600000]) await later(list, ms);

    assert.equal(rowOf(list, "A")?.gone, true, "kept A is retained");
    assert.equal(rowOf(list, "U")?.gone, false);
    assert.equal(sharedMap("space.colors").A, KEPT_A.color);
    assert.equal(sharedMap("space.icons").A, KEPT_A.icon);
    assert.equal(sharedMap("space.colors").U, UNRELATED.color);
    assert.ok(host.notifications.length >= 1, "a failure is reported");
  });

  await t.test("the result is ambiguous: two new spaces match the reopen", async () => {
    host.reset();
    const list = await reopenA();
    host.set({ spaces: herdrCreates(["B1", "B2"]) });
    for (const ms of [100, 1600, 5000, 600000]) await later(list, ms);

    assert.equal(rowOf(list, "A")?.gone, true, "kept A is retained");
    assert.equal(rowOf(list, "U")?.gone, false);
    assert.equal(rowOf(list, "B1")?.gone, false);
    assert.equal(rowOf(list, "B2")?.gone, false);
    assert.equal(sharedMap("space.colors").A, KEPT_A.color);
    assert.equal(sharedMap("space.icons").A, KEPT_A.icon);
    assert.equal(sharedMap("space.colors").U, UNRELATED.color);
    for (const id of ["B1", "B2"]) {
      assert.notEqual(sharedMap("space.colors")[id], KEPT_A.color, id + " did not take A's colour");
      assert.equal(sharedMap("space.icons")[id], undefined, id + " did not take A's icon");
    }
    assert.ok(host.notifications.length >= 1, "a failure is reported");
  });
});
