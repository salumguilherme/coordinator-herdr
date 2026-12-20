// Adds to a snapshot one live agent Herdr lists with no space: no herdr.space label, no parent and an
// agent entry whose space is empty. snapshot.js's terminal() only makes an agent entry when a space is
// given, so this builds the unassigned one by hand. Used by tests/issue-4.acceptance.test.js.
import { terminal } from "./snapshot.js";

// world: the object from world(); address: the unassigned agent; tab: a tab no space lists.
export function withUnassignedAgent(world, { address, tab = "orphan-tab", status = "idle" } = {}) {
  const built = terminal({ address, status, tab, pane: true, agent: true }, world.spaces);
  const agent = {
    address, status, pinned: false, seq: 99, focused: false, tab, pane: `p-${address}`,
    space: null, space_name: "", program: built.terminal.program, title: built.terminal.title,
  };
  return {
    ...world,
    terminals: [...world.terminals, built.terminal],
    panes: [...world.panes, built.pane],
    agents: [...world.agents, agent],
  };
}
