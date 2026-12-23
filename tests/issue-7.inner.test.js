// Inner tests for ticket #7: launch-child.sh paths the acceptance tests don't reach.
// Same seams: exit code, stdout, stderr and the `hc` calls a stub `hc` logs.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../herdr/mods/coordinator-agents/launch-child.sh", import.meta.url));

// t1 is in space spA. `broken` fails for a reason other than not_found. `run` exits HC_STUB_RUN_EXIT.
const STUB = `#!${process.execPath}
const fs = require("node:fs");
const argv = process.argv.slice(2);
fs.appendFileSync(process.env.HC_STUB_LOG, JSON.stringify(argv) + "\\n");
if (argv[0] === "get" && argv[1] === "t1") console.log(JSON.stringify({ address: "t1", labels: { "herdr.space": "spA" } }));
else if (argv[0] === "get") {
  console.error(JSON.stringify({ error: { kind: "unavailable", message: "core is not answering" } }));
  process.exit(1);
} else {
  console.log("run out");
  console.error("run err");
  process.exit(Number(process.env.HC_STUB_RUN_EXIT || 0));
}
`;

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "launch-child-"));
  writeFileSync(join(dir, "hc"), STUB);
  chmodSync(join(dir, "hc"), 0o755);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function launch(args, env = {}) {
  const log = join(dir, "calls.log");
  rmSync(log, { force: true });
  const result = spawnSync(SCRIPT, args, {
    encoding: "utf8",
    timeout: 10000,
    env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, HC_TERMINAL_ID: "t1", HC_STUB_LOG: log, ...env },
  });
  assert.ifError(result.error);
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line)) : [];
  return { ...result, calls, runs: calls.filter((argv) => argv[0] === "run") };
}

// Rules 5 and 6: the same-space and no-space cases; AC10 covers only another space.
test("a child for the parent's own space, or with no --space, gets no --outlive-parent", () => {
  assert.deepEqual(launch(["--space", "mac/spA", "--", "sleep", "1"]).runs, [["run", "--parent", "t1", "--label", "herdr.space=spA", "--", "sleep", "1"]]);
  assert.deepEqual(launch(["--", "sleep", "1"]).runs, [["run", "--parent", "t1", "--", "sleep", "1"]]);
});

// Rules 1 and 2: usage errors, many combinations the acceptance tests don't try.
test("a flag that would bypass the parent or space, or a missing program, exits 2 with no hc call", () => {
  const program = ["--", "sleep", "1"];
  for (const args of [
    ["--parent", "t2", ...program],
    ["--parent=t2", ...program],
    ["--no-parent", ...program],
    ["--label", "herdr.space=x", ...program],
    ["--label=herdr.space=x", ...program],
    ["--space", ...program],
    ["--bg"],
    ["--bg", "--"],
  ]) {
    const { status, calls } = launch(args);
    assert.equal(status, 2, args.join(" "));
    assert.deepEqual(calls, [], args.join(" "));
  }
});

// Rule 3: an environment the acceptance tests don't set up.
test("an unset or empty HC_TERMINAL_ID exits 3 with no hc run", () => {
  for (const id of [undefined, ""]) {
    const { status, stderr, runs } = launch(["--", "sleep", "1"], { HC_TERMINAL_ID: id });
    assert.equal(status, 3, stderr);
    assert.match(stderr, /parent is required/);
    assert.deepEqual(runs, []);
  }
});

// Rule 4: an error path that needs a failing hc.
test("an hc get failure other than not_found exits 1 with hc's error and no hc run", () => {
  const { status, stderr, runs } = launch(["--", "sleep", "1"], { HC_TERMINAL_ID: "broken" });
  assert.equal(status, 1);
  assert.match(stderr, /core is not answering/);
  assert.deepEqual(runs, []);
});

// Rules 1 and 7: awkward arguments, and hc run's own output and exit code.
test("program arguments arrive untouched and hc run's output and exit code are passed on", () => {
  const program = ["claude", "a b", `say "hi" and 'bye'`, "--", "--parent", "", "$HOME *"];
  const { status, stdout, stderr, runs } = launch(["--name", "two words", "--", ...program], { HC_STUB_RUN_EXIT: "7" });
  assert.equal(status, 7);
  assert.equal(stdout, "run out\n");
  assert.equal(stderr, "run err\n");
  assert.deepEqual(runs, [["run", "--parent", "t1", "--name", "two words", "--", ...program]]);
});
