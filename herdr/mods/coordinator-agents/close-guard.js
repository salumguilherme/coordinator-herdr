// Preflight for a group's Close All: Herdr ends a dependent child (a live terminal with a parent and
// die_with_parent true) whenever its parent ends, whatever space the child belongs to. So before any close
// action is dispatched, the whole target set is checked for dependent children that are not in it.

import { terminals, panes } from "herdr";

// The addresses of the terminals the targets (from Agents.groupTargets) will end: a { pane } ends its
// pane's terminal, a { tab } every terminal in that tab, a { terminal } that terminal.
function targetAddresses(targets, panesNow) {
  const out = new Set();
  for (const x of targets) {
    if (x.pane) panesNow.filter((p) => p.pane === x.pane).forEach((p) => out.add(p.terminal));
    else if (x.tab) panesNow.filter((p) => p.tab === x.tab).forEach((p) => out.add(p.terminal));
    else if (x.terminal) out.add(x.terminal);
  }
  return out;
}

// The live dependent children, at any depth, that Herdr would end along with the targets but that the
// targets do not list: [] when the close stays inside its scope. Read now, from the host's current lists.
export function outOfScopeChildren(targets) {
  const all = terminals();
  const inScope = targetAddresses(targets, panes());
  const ending = new Set(inScope);
  const blocked = [];
  for (let grew = true; grew;) {
    grew = false;
    for (const k of all) {
      if (ending.has(k.address) || k.state !== "live" || !k.parent || k.die_with_parent !== true || !ending.has(k.parent)) continue;
      ending.add(k.address);
      grew = true;
      blocked.push(k);
    }
  }
  return blocked;
}

// What the user is told when a close is blocked: names every child that would have ended.
export function blockedNotice(children) {
  const names = children.map((k) => `${k.title || k.name || k.address} (${k.address})`).join(", ");
  return {
    title: "Close All blocked",
    body: `Closing would also end ${names}, which belongs to another space. Nothing was closed.`,
    level: "warning",
  };
}
