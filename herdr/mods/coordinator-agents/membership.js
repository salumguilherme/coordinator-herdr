// Space membership of a terminal, in one place: the agents list's grouping and Close All both ask here.
// A terminal belongs to the space Herdr explicitly assigns it (its agent's space, or the herdr.space label of
// a hidden sub-agent with no pane). One without explicit membership inherits it from its nearest ancestor that
// has one, following parent links; if none has, it keeps the space it last had verified; if it never had one,
// it belongs to no space (null: an unassigned agent).
// Ancestry is remembered the same way: when an ancestor leaves Herdr's records, a surviving descendant keeps
// the ancestors it last had, so it stays under its nearest ancestor that is still on record.

import { agents, spaces } from "herdr";

const SPACE_LABEL = "herdr.space";
const bare = (id) => String(id).replace(/^[^/]+\//, "");

// address -> { space, lineage }: what was last verified about a terminal, lineage being its ancestors, nearest first.
// Only terminals still on record are kept; one that leaves Herdr's records is forgotten.
const verified = new Map();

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
      space = explicit(t) ?? (t.parent ? resolve(t.parent, walked) : null) ?? verified.get(address)?.space ?? null;
    }
    known.set(address, space);
    return space;
  };
  const spaceFor = (address) => resolve(address, new Set());

  // Ancestors on record, nearest first; past the first one missing from the records, the remembered ones.
  const lineages = new Map();
  const lineage = (address) => {
    if (lineages.has(address)) return lineages.get(address);
    const chain = [];
    const seen = new Set([address]);
    for (let next = byAddress.get(address)?.parent; next && !seen.has(next); next = byAddress.get(next)?.parent) {
      chain.push(next);
      seen.add(next);
      if (!byAddress.has(next)) {
        const old = verified.get(address)?.lineage ?? [];
        chain.push(...old.slice(old.indexOf(next) + 1).filter((a) => !seen.has(a)));
        break;
      }
    }
    lineages.set(address, chain);
    return chain;
  };

  const resolver = { spaceFor, lineage, byAddress };
  // Remember what this snapshot verifies, and forget terminals that are gone.
  for (const t of all) {
    const space = spaceFor(t.address);
    if (space) verified.set(t.address, { space, lineage: lineage(t.address) });
  }
  for (const address of verified.keys()) if (!byAddress.has(address)) verified.delete(address);
  return resolver;
}

const resolverOf = (all) => {
  if (!resolvers.has(all)) resolvers.set(all, resolverFor(all));
  return resolvers.get(all);
};

// The id of the space terminal `address` belongs to, or null. `all` is the terminals() list in hand.
export function spaceOf(all, address) {
  return resolverOf(all).spaceFor(address);
}

// The nearest ancestor of `address` that is on record, or null: its parent, or, once the parent has left Herdr's
// records, the nearest remembered ancestor still there.
export function parentOf(all, address) {
  const r = resolverOf(all);
  return r.lineage(address).find((a) => r.byAddress.has(a)) ?? null;
}
