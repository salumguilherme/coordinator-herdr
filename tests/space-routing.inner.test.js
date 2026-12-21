// Inner tests for space routing: the ownership rule's folder-matching cases, which the acceptance tests
// (one owning space per directory, folders without a trailing slash) don't reach. Same seams as there:
// both mods mounted on the fake host, listing read with host.agentRows(view), the .git test answered through host.onExec.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host } from "./support/fake-host.js";
import { world } from "./support/snapshot.js";

const VAULT = "/Users/guis/dz/vault-app";

beforeEach(() => {
  host.reset();
  host.setNow(1_000_000);
  host.onExec((cmd, args) => (cmd === "test" && args[0] === "-e" ? { code: 1 } : undefined)); // no directory is a git repository
});

// Unfocused plain terminals p<n> in cwds[n], each a member of space X, listed after a few renders.
async function groups(spaces, cwds) {
  const terminals = cwds.map((cwd, i) => ({ address: "p" + i, space: "X", cwd, agent: false }));
  const tabs = terminals.map((t, i) => ({ id: t.address + "-tab", name: t.address, named: false, settled: false, index: i + 1 }));
  host.set(world({ spaces: [...spaces, { id: "X", name: "Elsewhere", folder: "/Users/guis/dz/elsewhere", tabs }], terminals: terminals.map((t) => ({ ...t, tab: t.address + "-tab" })) }));
  const views = [await host.mount("coordinator-spaces"), await host.mount("coordinator-agents")];
  for (const ms of [100, 1600, 5100]) {
    host.setNow(1_000_000 + ms);
    for (const v of views) v.render();
    await host.settle();
    for (const v of views) v.render();
  }
  const open = host.agentRows(views[1]).find((r) => r.id === "other-tabs");
  if (open && /\d$/.test(open.text)) { await views[1].click("other-tabs"); views[1].render(); }
  return Object.fromEntries(cwds.map((_, i) => [i, host.agentRows(views[1]).find((r) => r.id === "tab-p" + i + "-tab")?.group]));
}

// Acceptance SR2 has one space per directory. Two spaces that both qualify need the rule's "deepest folder wins".
test("inner: a directory under two open spaces' folders belongs to the deeper one", async () => {
  const got = await groups(
    [{ id: "V", name: "Vault App", named: true, folder: VAULT }, { id: "W", name: "Web", named: true, folder: VAULT + "/packages/web" }],
    [VAULT + "/packages/web/src", VAULT + "/docs"],
  );
  assert.deepEqual(got, { 0: "sp-W", 1: "sp-V" });
});

// The acceptance tests give folders without a trailing slash; Herdr may give one (paths compare with it ignored).
test("inner: a space folder with a trailing slash still owns its directory and the ones below it", async () => {
  const got = await groups([{ id: "V", name: "Vault App", named: true, folder: VAULT + "/" }], [VAULT, VAULT + "/src"]);
  assert.deepEqual(got, { 0: "sp-V", 1: "sp-V" });
});
