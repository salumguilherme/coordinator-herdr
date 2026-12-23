// Acceptance tests for ticket #7: launch-child.sh starts a child terminal that requires a parent.
// Seams: the script's exit code and stderr, and the `hc` calls it makes. A stub `hc`, first on PATH,
// logs each call's arguments as one JSON array per line, so spaces inside an argument survive.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../herdr/mods/coordinator-agents/launch-child.sh", import.meta.url));

// `get` answers as hc does: the terminal's JSON, or for a missing one the error on stderr and exit 3.
const STUB = `#!${process.execPath}
const fs = require("node:fs");
const argv = process.argv.slice(2);
fs.appendFileSync(process.env.HC_STUB_LOG, JSON.stringify(argv) + "\\n");
const terminals = {
  t1: { address: "t1", labels: { "herdr.space": "spA" }, parent: null, die_with_parent: false, state: "live" },
};
if (argv[0] === "get") {
  if (terminals[argv[1]]) console.log(JSON.stringify(terminals[argv[1]]));
  else {
    console.error(JSON.stringify({ error: { hint: "see \`hc ls --all\`", kind: "not_found", message: 'no terminal "' + argv[1] + '"' } }));
    process.exit(3);
  }
} else if (argv[0] !== "run") process.exit(99);
`;

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "launch-child-"));
  writeFileSync(join(dir, "hc"), STUB);
  chmodSync(join(dir, "hc"), 0o755);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function launch(parent, ...args) {
  const log = join(dir, "calls.log");
  const result = spawnSync(SCRIPT, args, {
    encoding: "utf8",
    timeout: 10000,
    env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, HC_TERMINAL_ID: parent, HC_STUB_LOG: log },
  });
  assert.ifError(result.error);
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line)) : [];
  return { status: result.status, stderr: result.stderr, runs: calls.filter((argv) => argv[0] === "run") };
}

test("AC10: a child for another space is started with the parent, that space's label and --outlive-parent", () => {
  const { status, stderr, runs } = launch("t1", "--space", "spB", "--bg", "--name", "c", "--", "sleep", "120");

  assert.equal(status, 0, stderr);
  assert.equal(runs.length, 1);
  const split = runs[0].indexOf("--");
  assert.notEqual(split, -1);
  const flags = runs[0].slice(1, split);
  const valueOf = (flag) => flags[flags.indexOf(flag) + 1];
  for (const flag of ["--parent", "--outlive-parent", "--label", "--bg", "--name"]) assert.ok(flags.includes(flag), `missing ${flag} in ${flags.join(" ")}`);
  assert.equal(valueOf("--parent"), "t1");
  assert.equal(valueOf("--label"), "herdr.space=spB");
  assert.equal(valueOf("--name"), "c");
  assert.deepEqual(runs[0].slice(split + 1), ["sleep", "120"]);
});

test("AC24: a parent that does not exist is refused with exit 3 and nothing is started", () => {
  const { status, stderr, runs } = launch("t404", "--bg", "--", "sleep", "120");

  assert.equal(status, 3, stderr);
  assert.equal(runs.length, 0);
  assert.match(stderr, /t404/);
  assert.match(stderr, /parent/i);
});
