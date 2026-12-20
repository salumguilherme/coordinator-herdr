// Opt-in live smoke test for AC14's premise: Herdr itself ends a dependent child when its parent ends.
// Skipped unless HERDR_LIVE=1. Run it from a Herdr terminal: node --test tests/issue-5.live.test.js
// It only touches terminals it starts (a run id in each name and in the label smoke.run), and it kills
// and removes only those addresses. It sets no herdr.space label, so no space is created or changed.
// It proves the native fact the refusal relies on; the refusal itself is in issue-5.acceptance.test.js.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const live = process.env.HERDR_LIVE === "1";
const RUN = `t5-live-${Date.now().toString().slice(-6)}`;
const mine = [];

const hc = (...argv) => execFileSync("hc", argv, { encoding: "utf8", timeout: 30000 });
const get = (address) => JSON.parse(hc("get", address, "--json"));
function start(name, ...flags) {
  const out = JSON.parse(hc("run", "--bg", "--json", "--name", `${RUN}-${name}`, "--label", `smoke.run=${RUN}`, ...flags, "--", "sleep", "120"));
  mine.push(out.address);
  return out.address;
}

after(() => {
  if (!live) return;
  for (const address of [...mine].reverse()) {
    try { hc("kill", address); } catch { /* already finished */ }
  }
  for (const address of mine) {
    try { hc("rm", address); } catch { /* already removed */ }
  }
});

test("AC14 live: a child started with --parent records die_with_parent true and ends with its parent; with --outlive-parent it stays", { skip: !live && "set HERDR_LIVE=1 to run against a live Herdr" }, () => {
  const parent = start("p", "--no-parent");
  const dependent = start("c", "--parent", parent);
  const independent = start("d", "--parent", parent, "--outlive-parent");

  assert.equal(get(dependent).parent, parent);
  assert.equal(get(dependent).die_with_parent, true);
  assert.equal(get(independent).die_with_parent, false);

  hc("kill", parent);
  hc("wait", parent, "--timeout", "10");
  for (let i = 0; i < 20 && get(dependent).state !== "finished"; i++) hc("wait", dependent, "--timeout", "1");

  assert.equal(get(parent).state, "finished");
  assert.equal(get(dependent).state, "finished");
  assert.equal(get(independent).state, "live");
});
