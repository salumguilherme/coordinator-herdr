// Smoke test of the harness: each Coordinator mod loads through the fake host, draws one row
// from a small snapshot and makes one recorded action. Expected values are written from what the
// snapshot says and from what each mod's menu is documented to do, not from a first run.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world } from "./support/snapshot.js";

beforeEach(() => host.reset());

test("coordinator-spaces: draws a row per space and a click selects the space", async () => {
  host.set(world({
    spaces: [{ id: "A", name: "alpha", folder: "/work/alpha" }, { id: "B", name: "beta", folder: "/work/beta" }],
  }));
  const list = await host.mount("coordinator-spaces");

  const rows = host.spaceRows(list);
  assert.deepEqual(rows.map((r) => r.id), ["A", "B"]);
  assert.match(rows[1].text, /beta/);

  await list.mouseDown("space-B");
  await list.fire("space-B", "mouse_up", {}, "left");
  assert.deepEqual(host.spaceActions("space.select"), [{ id: "B" }]);
});

test("coordinator-agents: draws an agent under its space and Close All closes it with its sub-agent", async () => {
  host.set(world({
    spaces: [{ id: "A", name: "alpha", folder: "/work/alpha" }],
    terminals: [
      { address: "t1", space: "A", status: "working", cwd: "/work/alpha" },
      { address: "t2", space: "A", parent: "t1", pane: false }, // a hidden sub-agent: no pane of its own
    ],
    focus: "t1",
  }));
  const list = await host.mount("coordinator-agents");

  const rows = host.agentRows(list);
  assert.deepEqual(
    rows.map((r) => [r.kind, r.id, r.group, r.parent]),
    [["header", "sp-A", "sp-A", undefined], ["agent", "t1", "sp-A", undefined], ["sub", "t2", "sp-A", "t1"]],
  );
  assert.match(rows[0].text, /alpha/);

  host.clearActions();
  await list.rightClick("sp-A");
  const menu = host.overlay();
  assert.match(menu.text("group-close-all"), /Close All \(2\)/);
  await menu.click("group-close-all");
  assert.deepEqual(host.closes(), [{ kind: "pane", target: "p-t1" }, { kind: "terminal", target: "t2" }]);
});
