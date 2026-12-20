// A group header's right-click popup in the agents list: one item, "Close All", which
// closes every terminal the group lists (folded rows and sub-agents included). Opened by
// main.js with openOverlay({ mod: "coordinator-agents", props: { groupMenu: <group id> } });
// the mod's one View (main.js) hands that copy to groupMenu() below.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, notify } from "herdr";
import { outOfScopeChildren, blockedNotice } from "./close-guard.js";

// Closes what `targets` (from Agents.groupTargets) lists, read now, not when the menu opened.
// Herdr's own close commands, never confirmed: if it asks about a working terminal, it asks.
function closeAll(targets) {
  const seen = new Set();
  for (const x of targets) {
    const key = x.pane ?? x.tab ?? x.terminal;
    if (seen.has(key)) continue;
    seen.add(key);
    if (x.pane) run("pane.close", { pane: x.pane });
    else if (x.tab) run("tab.close", { id: x.tab });
    else if (x.terminal) run("terminal.kill", { terminal: x.terminal }); // a sub-agent with no pane of its own
  }
}

// `view` is the Agents view: view.groupTargets(id) lists the group's terminals as they are now.
export function groupMenu(t, view) {
  const id = props()?.groupMenu;
  const count = view.groupTargets(id).length;
  const done = () => closeOverlay(props()?.overlay);
  const choose = () => {
    // Recomputed here: the list may have changed since the menu opened.
    const targets = view.groupTargets(id);
    done();
    // Herdr ends a dependent child with its parent: if that would reach outside the targets, close nothing.
    const outside = outOfScopeChildren(targets);
    if (outside.length) notify(blockedNotice(outside));
    else closeAll(targets);
  };
  return v_flex()
    .id("group-menu")
    .track_focus(view.menuHandle)
    .w_full()
    .p(5)
    .bg(t.popover)
    .text_size(12.8)
    .on_key_down((e) => {
      if (e.key === "enter") choose();
      else if (e.key === "escape") done();
    })
    .child(h_flex()
      .id("group-close-all")
      .h(31)
      .px(8)
      .gap(9)
      .rounded(7)
      .items_center()
      .text_color(t.foreground)
      .bg(t.selected)
      .hover((s) => s.bg(t.hover))
      .on_click(choose)
      .child(svg("mods/workspace-chrome/x.svg").size(14).flex_none().text_color(t.muted))
      .child(div().flex_1().child(`Close All (${count})`)));
}
