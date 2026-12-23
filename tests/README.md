# Tests

Mods run inside Herdr, which provides the modules "herdr", "gpui-kit" and "gpui-base". The tests
swap those for fakes (tests/support/), load each mod's real main.js, feed it snapshots and read
what it drew and did. No file under herdr/ changes, and no new dependency: Node's own runner.

Run one file: `node --test tests/harness.smoke.test.js`
Run all: `node --test tests/`

## Pieces
- support/fake-host.js: `host` (reset, set, mount, overlay, settle, recorded actions) and `Instance`
  (a running view: render, find, click, rightClick, press, tick, text).
- support/snapshot.js: `world({ spaces, terminals, focus, kept, shared, machines })` builds a consistent
  snapshot; `space`, `terminal`, `kept`, `program` build single parts.
- Each `host.mount(name)` and `host.loadMod(name)` loads a fresh copy of the mod, so module state never leaks between tests. Call `host.reset()` in `beforeEach`.

## Snapshot
`world()` takes spaces (id, name, folder, machine, color, icon), terminals (address, space = explicit
membership, parent, state "live"|"finished", pane: false for a hidden sub-agent, pinned, cwd,
dieWithParent), focus (a terminal address, or { space }), kept spaces and extra shared state.
Change it between steps with `host.set({ terminals: [...] })` (replaces the parts you give;
`shared` merges). `host.onHc(fn)` / `host.onExec(fn)` answer hc and exec calls; `host.setNow(ms)` fixes the clock.

## Reading what happened
- Rows: `host.spaceRows(view)`, `host.agentRows(view)` (kind, id, group, parent, depth, text), `view.find(id)`, `view.text(id)`.
- Actions: `host.launches()` (space, folder, parent, outliveParent), `host.closes()`, `host.moves()`,
  `host.spaceCloses()`, `host.spaceActions("space.select")`, `host.notifications`, and `host.actions` for the raw list.
- Popups: a mod's `openOverlay` makes a new view at once; get it with `host.overlay()`.

## Example
```js
beforeEach(() => host.reset());
test("Close All closes the agent", async () => {
  host.set(world({ spaces: [{ id: "A", name: "alpha" }], terminals: [{ address: "t1", space: "A" }] }));
  const list = await host.mount("coordinator-agents");
  await list.rightClick("sp-A");                 // opens the group menu
  host.set({ terminals: [], panes: [], agents: [] }); // the snapshot may change before the click
  await host.overlay().click("group-close-all");
  assert.deepEqual(host.closes(), []);
});
```

`issue-7.acceptance.test.js` runs `launch-child.sh` against a stub `hc` on PATH and reads its exit code, stderr and `hc` calls; `issue-7.inner.test.js` covers its other paths the same way.

The live Herdr smoke tests are not part of this harness: they are skipped unless `HERDR_LIVE=1`. Independent cross-space child lifetime is `issue-7.live.test.js`.
