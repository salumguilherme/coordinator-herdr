// Space membership of a terminal, in one place: the agents list's grouping and Close All both ask here.
// A terminal belongs to the space Herdr explicitly assigns it (its agent's space, or the herdr.space label of
// a hidden sub-agent with no pane). One without explicit membership inherits it from its nearest ancestor that
// has one, following parent links; if none has, it belongs to no space (null).

import { agents, spaces } from "herdr";

const SPACE_LABEL = "herdr.space";
const bare = (id) => String(id).replace(/^[^/]+\//, "");

// One resolver per terminals() copy, so a render or a click reads the host's lists once and sees one consistent snapshot.
const resolvers = new WeakMap();

function resolverFor(all) {
  const byAddress = new Map(all.map((t) => [t.address, t]));
  const agentSpace = new Map(agents().filter((a) => a.space).map((a) => [a.address, a.space]));
  const spaceIds = new Map(spaces().map((s) => [bare(s.id), s.id]));
  const explicit = (t) => agentSpace.get(t.address) ?? spaceIds.get(t.labels?.[SPACE_LABEL]) ?? null;
  const known = new Map();
  const resolve = (address, walked) => {
    if (known.has(address)) return known.get(address);
    const t = byAddress.get(address);
    let space = null;
    if (t && !walked.has(address)) {
      walked.add(address);
      space = explicit(t) ?? (t.parent ? resolve(t.parent, walked) : null);
    }
    known.set(address, space);
    return space;
  };
  return (address) => resolve(address, new Set());
}

// The id of the space terminal `address` belongs to, or null. `all` is the terminals() list in hand.
export function spaceOf(all, address) {
  if (!resolvers.has(all)) resolvers.set(all, resolverFor(all));
  return resolvers.get(all)(address);
}
