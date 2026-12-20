// Acceptance tests for ticket #6 (New Agent space and directory routing), AC18 to AC23 and AC25.
// Seam: the Coordinator agents mod's New Agent menu, driven through the fake Herdr host. Expected
// values come from the ticket's criteria. Where the ticket says wording was not agreed, nothing
// about wording is asserted.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world } from "./support/snapshot.js";
import { mountList, openNewAgent, selectable, selected, chooseSpace, startAgent } from "./support/t6-new-agent.js";

beforeEach(() => host.reset());

const target = (l) => ({ space: l.space, folder: l.folder });

test("AC18: with nine local spaces and the ninth focused, all nine are selectable, the focused one is selected and the agent starts in it", async () => {
  const ids = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];
  host.set(world({ spaces: ids.map((id) => ({ id, folder: `/work/${id}` })), focus: { space: "I" } }));
  const list = await mountList();
  const menu = await openNewAgent(list);

  assert.deepEqual(selectable(menu), ids);
  assert.deepEqual(selected(menu), ["I"]);

  host.clearActions();
  await startAgent(menu);
  assert.deepEqual(host.launches().map((l) => l.space), ["I"]);
});

test("AC19: the agent starts in the focused terminal's directory captured when the menu opened, not the first terminal's, and a later focus change does not alter it", async () => {
  const scene = (focus) => world({
    spaces: [{ id: "A", folder: "/work/base" }],
    terminals: [
      { address: "t1", space: "A", cwd: "/work/first" },
      { address: "t2", space: "A", cwd: "/work/focused" },
      { address: "t3", space: "A", cwd: "/work/other" },
    ],
    focus,
  });
  host.set(scene("t2"));
  const list = await mountList();

  // Launch with focus unchanged.
  const first = await openNewAgent(list);
  host.clearActions();
  await startAgent(first);
  assert.deepEqual(host.launches().map(target), [{ space: "A", folder: "/work/focused" }]);

  // Launch after focus moved to another terminal while the menu was open.
  const second = await openNewAgent(list);
  host.set(scene("t3"));
  host.clearActions();
  await startAgent(second);
  assert.deepEqual(host.launches().map(target), [{ space: "A", folder: "/work/focused" }]);
});

test("AC20: with the focused terminal having no working directory, the agent starts in the space's configured folder", async () => {
  host.set(world({
    spaces: [{ id: "A", folder: "/work/base" }],
    terminals: [
      { address: "t1", space: "A" }, // focused, no cwd
      { address: "t2", space: "A", cwd: "/work/first" },
    ],
    focus: "t1",
  }));
  const list = await mountList();
  const menu = await openNewAgent(list);
  host.clearActions();
  await startAgent(menu);
  assert.deepEqual(host.launches().map(target), [{ space: "A", folder: "/work/base" }]);
});

test("AC21: selecting another space starts the agent in that space's configured folder, not its terminals' directory", async () => {
  host.set(world({
    spaces: [{ id: "A", folder: "/work/base" }, { id: "B", folder: "/work/target" }],
    terminals: [
      { address: "t1", space: "A", cwd: "/work/focused" },
      { address: "t2", space: "B", cwd: "/work/unrelated" },
    ],
    focus: "t1",
  }));
  const list = await mountList();
  const menu = await openNewAgent(list);
  await chooseSpace(menu, "B");
  host.clearActions();
  await startAgent(menu);
  assert.deepEqual(host.launches().map(target), [{ space: "B", folder: "/work/target" }]);
});

test("AC22: with a remote space focused, nothing launches until a local space is chosen, then the agent starts in its configured folder", async () => {
  host.set(world({
    spaces: [
      { id: "R", machine: "m1", folder: "/remote/work" },
      { id: "A", folder: "/work/a" },
      { id: "B", folder: "/work/b" },
    ],
    terminals: [{ address: "t1", space: "B", cwd: "/work/unrelated" }],
    focus: { space: "R" },
  }));
  const list = await mountList();
  const menu = await openNewAgent(list);

  host.clearActions();
  await startAgent(menu);
  assert.deepEqual(host.launches(), []);

  await chooseSpace(menu, "B");
  host.clearActions();
  await startAgent(menu);
  assert.deepEqual(host.launches().map(target), [{ space: "B", folder: "/work/b" }]);
});

test("AC23: when the selected space disappears before starting, nothing launches until another local space is chosen; with no local space, nothing launches", async () => {
  host.set(world({
    spaces: [{ id: "A", folder: "/work/a" }, { id: "B", folder: "/work/b" }],
    focus: { space: "A" },
  }));
  const list = await mountList();
  const menu = await openNewAgent(list);
  assert.deepEqual(selected(menu), ["A"]);

  // A disappears while the menu is open.
  host.set(world({ spaces: [{ id: "B", folder: "/work/b" }] }));
  menu.render();
  host.clearActions();
  await startAgent(menu);
  assert.deepEqual(host.launches(), []);

  await chooseSpace(menu, "B");
  host.clearActions();
  await startAgent(menu);
  assert.deepEqual(host.launches().map(target), [{ space: "B", folder: "/work/b" }]);

  // No local space at all (only a remote one remains).
  const second = await openNewAgent(list);
  host.set(world({ spaces: [{ id: "R", machine: "m1" }] }));
  second.render();
  host.clearActions();
  await startAgent(second);
  assert.deepEqual(host.launches(), []);
});

test("AC25: a root launch into a valid local space starts exactly one agent in it, with no parent", async () => {
  host.set(world({
    spaces: [{ id: "A", folder: "/work/a" }],
    terminals: [{ address: "t1", space: "A", cwd: "/work/a" }],
    focus: "t1",
  }));
  const list = await mountList();
  const menu = await openNewAgent(list);
  host.clearActions();
  await startAgent(menu);
  const launches = host.launches();
  assert.equal(launches.length, 1);
  assert.equal(launches[0].space, "A");
  assert.equal(launches[0].parent, undefined);
});
