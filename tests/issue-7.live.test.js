// Opt-in live smoke test for AC10: a child launched into another space outlives its required parent.
// Skipped unless HERDR_LIVE=1. Run it from a Herdr terminal that is in a space:
// HERDR_LIVE=1 node --test tests/issue-7.live.test.js
// It only touches terminals it starts (a run id in each name and in the label smoke.run), and it kills
// and removes only those. The child takes the running terminal's own herdr.space label, and the parent
// has none, so the two differ and no space is created or changed.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const live = process.env.HERDR_LIVE === "1";
const RUN = `t7-live-${Date.now().toString().slice(-6)}`;
const SCRIPT = fileURLToPath(new URL("../herdr/mods/coordinator-agents/launch-child.sh", import.meta.url));
const mine = new Set();

const hc = (...argv) => execFileSync("hc", argv, { encoding: "utf8", timeout: 10000 });
const get = (address) => JSON.parse(hc("get", address, "--json"));

after(() => {
  if (!live) return;
  // Also catches a child the script started without reporting its address.
  try {
    for (const terminal of JSON.parse(hc("ls", "--all", "--json", "--label", `smoke.run=${RUN}`)).terminals) mine.add(terminal.address);
  } catch { /* the addresses already recorded are still cleaned up */ }
  for (const address of [...mine].reverse()) {
    try { hc("kill", address); } catch { /* already finished */ }
  }
  for (const address of mine) {
    try { hc("rm", address); } catch { /* already removed */ }
  }
});

test("AC10 live: a child launched into another space has the required parent and outlives it", { skip: !live && "set HERDR_LIVE=1 to run against a live Herdr", timeout: 30000 }, () => {
  const space = get(process.env.HC_TERMINAL_ID).labels["herdr.space"];
  assert.ok(space, "the terminal running this test has no herdr.space label");

  const parent = JSON.parse(hc("run", "--bg", "--json", "--name", `${RUN}-p`, "--no-parent", "--label", `smoke.run=${RUN}`, "--", "sleep", "120")).address;
  mine.add(parent);

  const output = execFileSync(SCRIPT, ["--space", space, "--bg", "--json", "--name", `${RUN}-c`, "--label", `smoke.run=${RUN}`, "--", "sleep", "120"], {
    encoding: "utf8",
    timeout: 10000,
    env: { ...process.env, HC_TERMINAL_ID: parent },
  });
  const child = JSON.parse(output).address;
  mine.add(child);

  const started = get(child);
  assert.equal(started.parent, parent);
  assert.equal(started.die_with_parent, false);
  assert.equal(started.labels["herdr.space"], space);

  hc("kill", parent);
  hc("wait", parent, "--timeout", "5");
  assert.equal(get(parent).state, "finished");
  hc("wait", child, "--timeout", "3"); // time for Herdr to end it, were it dependent

  const survivor = get(child);
  assert.equal(survivor.state, "live");
  assert.equal(survivor.labels["herdr.space"], space);
});
