// A space's right-click popup. Herdr's own menu mod can't be extended, so this lists
// its space items (same labels, order and commands) and then this mod's own: colour,
// picture, and removing the space from the list. Opened by main.js with
// openOverlay({ mod: "coordinator-spaces", props: { spaceMenu: <space id> } }); the mod's
// one View (main.js) hands that copy to this class.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, openOverlay, theme, keys, spaces, panes, exec, shared } from "herdr";
import { PALETTE, spaceColor, readableOn } from "./tile.js";
import { kept, forgetSpace, reopen, setColor, clearIcon, requestIcon } from "./keep.js";

// A few fixed colours beside the theme's own six.
const EXTRA = ["#f97316", "#eab308", "#22c55e", "#3b82f6", "#8b5cf6", "#ec4899"];

// Where a space is now: its first terminal's live folder, else where it was made.
function place(s) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return panes().find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}

// A space's checkout: "main" (a repo's own), "linked" (a worktree), or null.
async function checkout(folder, on) {
  const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: folder, on });
  const common = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: folder, on });
  if (top.code !== 0 || common.code !== 0) return null;
  return common.stdout.trim() === `${top.stdout.trim()}/.git` ? "main" : "linked";
}

// An item is [label, kind, args, icon]. kind: a command name for run(), or one of ours.
// Herdr's items first, as its own menu has them; the worktree ones only in a git folder.
function items(id, git) {
  const live = spaces().some((s) => s.id === id);
  const entry = kept().find((e) => e.id === id);
  const hasIcon = Boolean((shared("space.icons") ?? {})[id]);
  const herdr = live ? [
    ["Rename", "space.rename", { id }],
    ...(git ? [["New worktree", "worktree", { space: id, action: "new" }], ["Open worktree", "worktree", { space: id, action: "open" }]] : []),
    ...(git === "linked" ? [["Remove worktree", "worktree", { space: id, action: "remove" }]] : []),
    ["Close", "space.close", { id }],
  ] : [["Open again", "reopen", {}, "plus"]];
  return [
    ...herdr,
    ["-"],
    ["Change colour", "colour", {}, null],
    ["Set icon image", "icon", {}, "folder-plus"],
    ...(hasIcon ? [["Remove icon", "clear-icon", {}, "x"]] : []),
    ...(entry ? [["Remove from list", "forget", {}, "minus"]] : []),
  ];
}

function menuIcon(command, args) {
  const name = command.endsWith(".close") ? "x" : command.endsWith(".rename") ? "square-pen" : command === "worktree" ? "git-branch" : "terminal";
  return `mods/workspace-chrome/${name}.svg`;
}

// The key bound to a command, for the hint on the right.
function shortcut(name, args) {
  const value = args && Object.values(args)[0];
  const k = keys().find((b) => b.section === "global" && (b.action === name || b.action === `${name}:${value}`));
  return k ? k.keys : "";
}

export class SpaceMenu {
  init(cx) {
    this.at = 0;
    this.git = null;
    this.colouring = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
    const space = spaces().find((s) => s.id === props()?.spaceMenu);
    const folder = space && place(space);
    if (folder)
      cx.spawn(async (cx) => {
        this.git = await checkout(folder, space.machine).catch(() => null);
        cx.notify();
      });
  }

  done() {
    closeOverlay(props()?.overlay);
  }

  choose(i, cx) {
    const id = props()?.spaceMenu;
    const it = items(id, this.git).filter((x) => x[0] !== "-")[i];
    if (!it) return;
    const [, kind, args] = it;
    if (kind === "colour") {
      this.colouring = true;
      cx.notify();
      return;
    }
    this.done();
    const space = spaces().find((s) => s.id === id);
    if (kind === "worktree") openOverlay({ mod: "worktree", kind: "dialog", ...(args.action === "open" ? { width: 560, height: 480 } : { width: 440, height: 260 }), props: args });
    else if (kind === "icon") requestIcon(id);
    else if (kind === "clear-icon") clearIcon(id);
    else if (kind === "forget") forgetSpace(id, Boolean(space));
    else if (kind === "reopen") {
      const entry = kept().find((e) => e.id === id);
      if (entry) reopen(entry, spaces());
    } else run(kind, args);
  }

  row(t, i, it, on) {
    const [label, kind, args, icon] = it;
    return h_flex()
      .id(`mi-${i}`)
      .h(31)
      .px(8)
      .gap(9)
      .rounded(7)
      .items_center()
      .justify_between()
      .text_color(t.foreground)
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.choose(i, cx))
      .child(kind === "colour"
        ? div().size(14).flex_none().flex().items_center().justify_center().child(div().size(11).rounded(4).bg(spaceColor(theme(), props()?.spaceMenu)))
        : svg(icon ? `mods/workspace-chrome/${icon}.svg` : menuIcon(kind, args)).size(14).flex_none().text_color(t.muted))
      .child(div().flex_1().child(label))
      .child(div().text_size(11).text_color(t.dim).child(kind.includes(".") ? shortcut(kind, args) : ""));
  }

  // Back to the list, and the swatches: the theme's six, then the fixed ones.
  colours(t) {
    const id = props()?.spaceMenu;
    const now = (shared("space.colors") ?? {})[id] ?? PALETTE[0];
    const swatch = (value, i) => {
      const color = (value.startsWith("#") ? value : t[value] ?? t.accent).slice(0, 7);
      const on = value === now;
      return div().id(`colour-${i}`).size(24).rounded(6).bg(color).cursor_pointer().flex().items_center().justify_center()
        .border(2).border_color(on ? t.foreground : color)
        .on_click(() => {
          setColor(id, value);
          this.done();
        })
        .when(on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(12).text_color(readableOn(color))));
    };
    return v_flex()
      .id("space-colours")
      .track_focus(this.handle)
      .w_full()
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        this.colouring = false;
        cx.notify();
      })
      .child(h_flex().id("colour-back").h(31).px(8).gap(9).rounded(7).items_center().text_color(t.foreground)
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => {
          this.colouring = false;
          cx.notify();
        })
        .child(svg("mods/workspace-chrome/chevron-left.svg").size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().child("Change colour")))
      .child(h_flex().px(8).pt(4).pb(5).flex_wrap().gap(7).children(PALETTE.map(swatch)))
      .child(h_flex().px(8).pb(5).flex_wrap().gap(7).children(EXTRA.map((c, i) => swatch(c, PALETTE.length + i))));
  }

  render(cx) {
    const t = theme();
    if (this.colouring) return this.colours(t);
    const list = items(props()?.spaceMenu, this.git);
    const rows = list.filter((it) => it[0] !== "-");
    let n = -1;
    return v_flex()
      .id("space-menu")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % rows.length;
        else if (e.key === "up") this.at = (this.at + rows.length - 1) % rows.length;
        else if (e.key === "enter") this.choose(this.at, cx);
        else if (e.key === "escape") this.done();
        else return;
        cx.notify();
      })
      .children(list.map((it, i) => {
        if (it[0] === "-") return div().mx(7).my(4).h(1).bg(t.border);
        n += 1;
        // Herdr's own menu rules off "Close" from the items above it.
        return v_flex()
          .when(it[1] === "space.close", (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
          .child(this.row(t, n, it, n === this.at));
      }));
  }
}
