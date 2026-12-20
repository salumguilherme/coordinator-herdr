// Acceptance tests: kept spaces in alphabetical order, default names for new spaces, the Codex icon.
// Seams: the Coordinator spaces and agents mods mounted through the fake Herdr host (rows drawn, host
// actions recorded), and for the file rule of AC4 the file herdr/mods/coordinator-agents/codex.svg.
// Expected values come from the criteria, not from the code's output.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host } from "./support/fake-host.js";
import { world, space } from "./support/snapshot.js";
import { mountList, openNewAgent } from "./support/t6-new-agent.js";
import { pictures } from "./support/sni-icon.js";

const T0 = 1_000_000;
const CODEX_SVG = "mods/coordinator-agents/codex.svg";
const TABLE_PIC = "/programs/codex-table.png";

beforeEach(() => host.reset());

// Moves the clock on and draws the list again (new spaces show 1.5 s after they appear).
async function later(list, ms) {
  host.setNow(T0 + ms);
  list.render();
  await host.settle();
  list.render();
}

test("AC1: kept spaces kept as zeta, Alpha, beta are listed Alpha, beta, zeta; live rows keep their order; a remote machine's kept rows too", async () => {
  host.setNow(T0);
  host.set(world({
    spaces: [{ id: "L2", name: "live-two" }, { id: "L1", name: "live-one" }],
    machines: [{ name: "m1", state: "connected", layout: "ready" }],
    kept: [
      { id: "k1", name: "zeta", index: 1 }, { id: "k2", name: "Alpha", index: 2 }, { id: "k3", name: "beta", index: 3 },
      { id: "m1/r1", name: "yak", machine: "m1", index: 4 }, { id: "m1/r2", name: "Bee", machine: "m1", index: 5 }, { id: "m1/r3", name: "apple", machine: "m1", index: 6 },
    ],
  }));
  host.onHc((argv) => (argv[0] === "machine" && argv[1] === "ls"
    ? { code: 0, stdout: JSON.stringify({ machines: [{ name: "m1", state: "connected" }] }) } : undefined));
  const list = await host.mount("coordinator-spaces");
  await later(list, 0);
  await later(list, 2000);
  const rows = host.spaceRows(list);
  const goneNames = (machine) => rows.filter((r) => r.gone && r.id.startsWith(machine)).map((r) => r.text);
  assert.deepEqual(rows.filter((r) => !r.gone).map((r) => r.id), ["L2", "L1"]);
  const here = rows.filter((r) => r.gone && !r.id.includes("/")).map((r) => r.text);
  assert.equal(here.length, 3);
  assert.deepEqual(here.map((t) => ["Alpha", "beta", "zeta"].findIndex((n) => t.includes(n))), [0, 1, 2]);
  const there = goneNames("m1/");
  assert.equal(there.length, 3);
  assert.deepEqual(there.map((t) => ["apple", "Bee", "yak"].findIndex((n) => t.includes(n))), [0, 1, 2]);
});

// A running list with one space already present, then Herdr adds a space as given.
async function withNewSpace(added) {
  host.setNow(T0);
  host.set(world({ spaces: [{ id: "A", name: "existing", named: true }] }));
  const list = await host.mount("coordinator-spaces");
  await later(list, 0);
  host.clearActions();
  host.set({ spaces: [...host.snapshot.spaces, space({ index: 2, ...added })] });
  for (const ms of [100, 1600, 5000]) await later(list, ms);
  return list;
}

test("AC2: a new unnamed space named coordinator-herdr is renamed once to Coordinator Herdr; vault-app-shadow to Vault App Shadow", async () => {
  await withNewSpace({ id: "B", name: "coordinator-herdr", named: false });
  assert.deepEqual(host.spaceActions("space.rename"), [{ id: "B", name: "Coordinator Herdr" }]);

  host.reset();
  await withNewSpace({ id: "C", name: "vault-app-shadow", named: false });
  assert.deepEqual(host.spaceActions("space.rename"), [{ id: "C", name: "Vault App Shadow" }]);
});

test("AC3: no default-name rename for a new named space, an explicit reopen, or spaces present at first load", async (t) => {
  await t.test("(a) a new space with named true", async () => {
    await withNewSpace({ id: "B", name: "my-project", named: true });
    assert.deepEqual(host.spaceActions("space.rename"), []);
  });

  await t.test("(b) a space restored by an explicit reopen of a kept space", async () => {
    host.reset();
    host.setNow(T0);
    host.set(world({ spaces: [{ id: "U", name: "unrelated", named: true }], kept: [{ id: "A", name: "client-work", named: true, folder: "/work/project" }] }));
    const list = await host.mount("coordinator-spaces");
    await later(list, 0);
    await list.click("space-gone-A");
    const asked = host.spaceActions("space.new");
    assert.equal(asked.length, 1);
    host.clearActions();
    host.set({ spaces: [...host.snapshot.spaces, space({ id: "B", name: asked[0].name ?? "project", folder: asked[0].folder ?? "/work/project", named: false, index: 2 })] });
    for (const ms of [100, 1600, 5000]) await later(list, ms);
    assert.deepEqual(host.spaceActions("space.rename"), []);
  });

  await t.test("(c) spaces already present when Coordinator first loads", async () => {
    host.reset();
    host.setNow(T0);
    host.set(world({ spaces: [{ id: "A", name: "first-space", named: false }, { id: "B", name: "second-space", named: false }] }));
    const list = await host.mount("coordinator-spaces");
    for (const ms of [0, 100, 1600, 5000]) await later(list, ms);
    assert.deepEqual(host.spaceActions("space.rename"), []);
  });
});

// The Codex program as the program table gives it (a picture), on whichever place it is drawn.
const codex = { key: "codex", name: "Codex", agent: true, shell: false, icon: TABLE_PIC };

test("AC4: Codex draws mods/coordinator-agents/codex.svg as a tinted svg in agent rows, other-tabs rows and the New Agent menu; codex.svg is currentColor only; other programs unchanged", async (t) => {
  await t.test("agent row", async () => {
    host.set(world({ spaces: [{ id: "A" }], terminals: [{ address: "t1", space: "A" }, { address: "t2", space: "A" }] }));
    host.set({
      agents: host.snapshot.agents.map((a) => (a.address === "t1" ? { ...a, program: codex } : a)),
    });
    const list = await mountList();
    const pics = (addr) => pictures(list.find("ag-" + addr));
    const mine = pics("t1");
    assert.equal(mine.length, 1);
    assert.equal(mine[0].path, CODEX_SVG);
    assert.equal(mine[0].kind, "svg");
    assert.ok(mine[0].color, "tinted with the row's colour");
    assert.ok(!mine.some((p) => p.path === TABLE_PIC));
    assert.ok(!pics("t2").some((p) => p.path === CODEX_SVG), "another program keeps its icon");
  });

  await t.test("other-tabs row", async () => {
    host.set(world({ spaces: [{ id: "A" }], terminals: [{ address: "t1", space: "A", agent: false, cwd: "/work/a" }] }));
    host.set({ panes: host.snapshot.panes.map((p) => ({ ...p, program: codex })) });
    const list = await mountList();
    await list.click("other-tabs"); // the group starts folded
    list.render();
    await host.settle();
    list.render();
    const tab = list.findAll((el) => el.$id?.startsWith("tab-"))[0];
    assert.ok(tab, "the tab with no agent has a row");
    const mine = pictures(tab);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].path, CODEX_SVG);
    assert.equal(mine[0].kind, "svg");
    assert.ok(mine[0].color);
  });

  await t.test("New Agent menu program row", async () => {
    host.set(world({ spaces: [{ id: "A" }] }));
    host.set({ programs: [{ key: "claude", name: "Claude Code", run: ["claude"], installed: true, icon: "/programs/claude.png" }, { key: "codex", name: "Codex", run: ["codex"], installed: true, icon: TABLE_PIC }] });
    const menu = await openNewAgent(await mountList());
    const row = (key) => pictures(menu.find("new-" + key));
    assert.deepEqual(row("codex").map((p) => [p.kind, p.path, Boolean(p.color)]), [["svg", CODEX_SVG, true]]);
    assert.deepEqual(row("claude").map((p) => p.path), ["/programs/claude.png"]);
  });

  await t.test("codex.svg: the OpenAI logo with fill=currentColor on the svg element and no other colour", () => {
    const file = readFileSync(new URL("../herdr/mods/coordinator-agents/codex.svg", import.meta.url), "utf8");
    const source = readFileSync("/Users/guis/Claude/work/coordinator-herdr-spec1/codex-source.svg", "utf8");
    const root = file.match(/<svg\b[^>]*>/)?.[0] ?? "";
    assert.match(root, /fill="currentColor"/);
    assert.equal((file.match(/\b(fill|stroke)\s*=/g) ?? []).length, 1, "no other fill or stroke attribute");
    assert.ok(!/(fill|stroke)\s*:/.test(file), "no fill or stroke in a style");
    const paths = (s) => [...s.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(paths(source).length > 0);
    assert.deepEqual(paths(file), paths(source));
  });
});

