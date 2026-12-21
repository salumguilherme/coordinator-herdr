# Space membership defines ownership

This version supersedes the earlier version of 21/12/2026. Gui wanted one space per repository and plain terminals that follow their working directory, so a folder now identifies a space where before only explicit membership did.

## Spaces and folders

There is one open space per folder. A space's folder is an absolute path, compared with any trailing slash ignored. A space takes its name and its folder from its first agent: the first agent to start in a space that had none renames it to the title-case form of the agent's directory name and records that directory as the space's folder. This happens once. A space the user has already renamed keeps its name, and its folder still becomes the agent's directory. Until an agent has run in it, a space's folder is the one Herdr gives it.

A directory belongs to the open space whose folder equals it, or is an ancestor of it, unless a directory below that folder down to the directory itself (the directory included) is a git repository, meaning it contains `.git`. When several spaces qualify, the deepest folder wins. A subfolder therefore belongs to the nearest space folder above it, and a nested repository is not swallowed by the space around it.

## Plain terminals

A plain terminal (one with no agent) is grouped by its working directory, whatever space it is a member of. A terminal in a directory owned by a space is listed under that space. A terminal in a directory no space owns is listed under Other tabs.

The focused terminal never moves, so changing directory while typing does not shuffle it between groups. A terminal moves to its owning space in two cases: when an agent starts in it, and when it loses focus. When an agent starts in a directory no open space owns, a new space is made for that folder, named from the directory, and the terminal moves into it. When an agent starts in a space that has no agent yet, the space is named and given its folder from that agent, unless another open space owns the directory, in which case the terminal moves there and nothing is renamed.

## Duplicates

A second space for a folder an open space already owns is closed, and its agents move to the open one. A space with no agent is never closed by this rule. A kept entry whose folder is owned by an open space is deleted for good. A kept entry for a nested git repository is kept.

## Sub-agents, descendants and Close All

Terminal parentage records ancestry independently of the space a terminal is listed under.

A hidden sub-agent inherits membership from its nearest ancestor with explicit membership. Surviving descendants remain visible under their nearest living ancestor within that space and remain eligible for cleanup after an intermediate parent exits. Cross-space children are launched with an independent lifetime (`--outlive-parent`) so closing the originating space cannot end them through parent-dependent termination.

When an ancestor disappears from Herdr's records, a surviving descendant retains its last verified membership. Agents with no verified membership appear unassigned and are outside space cleanup. Pinning changes presentation only; Close All follows the selected group's displayed agents and their same-space descendants. Close All recomputes targets when invoked. Coordinator blocks the entire close operation if any target would terminate a dependent child outside that scope and identifies the affected child.

A kept space is restored only through an explicit reopen action. If an explicit reopen cannot be reliably correlated with the newly created space, preserve the kept entry and report the failure.
