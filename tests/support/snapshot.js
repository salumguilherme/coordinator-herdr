// Builders for the snapshots a test gives the fake host. Every field a mod reads has a default,
// so a test names only what it cares about.

const bareId = (id) => String(id).replace(/^[^/]+\//, "");

// A space as spaces() lists it. `machine` null = this computer. `tabs` default to one tab.
export function space({ id, name = id, folder = `/work/${id}`, machine = null, active = false, index, named = false, tabs } = {}) {
  return {
    id, name, named, folder, machine, active, index: index ?? 0, status: "idle",
    tabs: tabs ?? [{ id: `${id}-tab1`, name: "1", named: false, settled: false, index: 1 }],
  };
}

// An entry of the kept list (shared "spaces.kept"): a closed space the list remembers.
export function kept({ id, name = id, folder = `/work/${id}`, machine = null, named = false, index = 0, color, icon } = {}) {
  return { id, name, named, folder, machine, index, ...(color ? { color } : {}), ...(icon ? { icon } : {}) };
}

export const program = (o = {}) => ({ name: "claude", key: "claude", agent: true, shell: false, icon: null, ...o });

// One terminal and what Herdr derives from it, as { terminal, pane, agent }:
//   address   "t1" (or "machine/t1")
//   space     explicit membership: the terminal's herdr.space label (and its agent's space)
//   parent    the terminal that started it
//   state     "live" | "finished"
//   pane      false: a hidden sub-agent with no pane of its own (default: it has one)
//   agent     false: a plain terminal, not an agent
//   dieWithParent  the terminal record's die_with_parent
export function terminal(spec, spaces = []) {
  const {
    address, space: spaceId, parent = null, state = "live", status = "idle", cwd, name = address, title,
    labels = {}, pane: hasPane = true, agent: isAgent = true, pinned = false, focused = false,
    dieWithParent = false, seq, tab, paneId = `p-${address}`,
  } = spec;
  const owner = spaces.find((s) => s.id === spaceId);
  const tabId = tab ?? owner?.tabs[0]?.id;
  const allLabels = { ...(spaceId ? { "herdr.space": bareId(spaceId) } : {}), ...(pinned ? { "herdr.pinned": "1" } : {}), ...labels };
  const prog = program({ agent: isAgent, shell: !isAgent, name: isAgent ? "claude" : "sh", key: isAgent ? "claude" : "sh" });
  const t = { address, parent, state, status, name, title: title ?? name, labels: allLabels, die_with_parent: dieWithParent, program: prog, cwd: cwd ?? null };
  const live = state === "live";
  const p = hasPane && live ? { pane: paneId, tab: tabId, terminal: address, cwd: cwd ?? null, program: prog, title: t.title, focused, status } : null;
  const a = p && isAgent && spaceId ? {
    address, status, pinned, seq: seq ?? 0, focused, tab: tabId, pane: paneId, space: spaceId,
    space_name: owner?.name ?? spaceId, program: prog, title: t.title,
  } : null;
  return { terminal: t, pane: p, agent: a };
}

// A whole snapshot from a short description:
//   world({ spaces: [{ id, name, folder, color, icon, active }],
//           terminals: [{ address, space, parent, state, pane, pinned, cwd, ... }],
//           focus: "t1" | { space: "A" },
//           kept: [{ id, ... }], shared: {}, machines: [] })
// color / icon on a space go into shared "space.colors" / "space.icons", where the mods keep them.
export function world({ spaces: spaceSpecs = [], terminals: termSpecs = [], focus, kept: keptSpecs = [], shared = {}, machines = [] } = {}) {
  const spaces = spaceSpecs.map((s, i) => space({ index: i + 1, ...s }));
  const built = termSpecs.map((t, i) => terminal({ seq: i + 1, ...t }, spaces));
  const colors = Object.fromEntries(spaceSpecs.filter((s) => s.color).map((s) => [s.id, s.color]));
  const icons = Object.fromEntries(spaceSpecs.filter((s) => s.icon).map((s) => [s.id, s.icon]));
  let focused = null;
  if (typeof focus === "string") {
    const hit = built.find((b) => b.terminal.address === focus);
    if (hit?.pane) {
      const owner = spaces.find((s) => s.tabs.some((t) => t.id === hit.pane.tab));
      focused = { space: owner?.id, tab: hit.pane.tab, pane: hit.pane.pane, terminal: focus, agent: hit.agent ? focus : null };
      hit.pane.focused = true;
      if (hit.agent) hit.agent.focused = true;
    }
  } else if (focus?.space) {
    const owner = spaces.find((s) => s.id === focus.space);
    focused = { space: focus.space, tab: owner?.tabs[0]?.id, pane: null, terminal: null, agent: null };
  }
  if (focused) for (const s of spaces) s.active = s.id === focused.space;
  return {
    spaces,
    panes: built.map((b) => b.pane).filter(Boolean),
    terminals: built.map((b) => b.terminal),
    agents: built.map((b) => b.agent).filter(Boolean),
    machines,
    focused,
    shared: {
      ...(Object.keys(colors).length ? { "space.colors": colors } : {}),
      ...(Object.keys(icons).length ? { "space.icons": icons } : {}),
      ...(keptSpecs.length ? { "spaces.kept": keptSpecs.map((k) => kept(k)) } : {}),
      ...shared,
    },
  };
}
