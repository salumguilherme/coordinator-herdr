# Space membership defines ownership

Coordinator treats each Herdr space as independently identified, even when several spaces share a machine and working directory. Explicit Herdr space membership governs grouping and cleanup boundaries, while terminal parentage records ancestry. This preserves deliberate project separation and prevents directory changes or cross-space launches from transferring ownership.

A kept space is restored only through an explicit reopen action. Creating a new space at the same directory preserves both spaces. If an explicit reopen cannot be reliably correlated with the newly created space, preserve the kept entry and report the failure.

A hidden sub-agent inherits membership from its nearest ancestor with explicit membership. Surviving descendants remain visible under their nearest living ancestor within that space and remain eligible for cleanup after an intermediate parent exits. Cross-space children are launched with an independent lifetime (`--outlive-parent`) so closing the originating space cannot end them through parent-dependent termination.

When an ancestor disappears from Herdr's records, a surviving descendant retains its last verified membership. Agents with no verified membership appear unassigned and are outside space cleanup. Pinning changes presentation only; Close All follows the selected group's displayed agents and their same-space descendants. Close All recomputes targets when invoked. Coordinator blocks the entire close operation if any target would terminate a dependent child outside that scope and identifies the affected child.
