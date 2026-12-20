// The menu that starts an agent: a space, then a program. `view` is the mod instance that holds it.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { spaces, panes, focused, run, openOverlay, closeOverlay, props, knownAgents, notify } from "herdr";
import { spaceTile } from "./tile.js";
import * as names from "./names.js";
import { icon } from "./icon.js";

const ROW_HEIGHT = 31;
const SECTION_HEIGHT = 26;
const EMPTY_NOTE_HEIGHT = 26;
const NAME_FIELD_HEIGHT = 38;

// Only spaces on the machine the window runs on: a null machine. Every one of them is offered.
const localSpaces = () => spaces().filter((s) => !s.machine);

// The selected space, only while it is still a live local space; otherwise nothing is selected.
const chosenSpace = (view) => localSpaces().find((s) => s.id === view.space);

// Where the agent starts. In the local space that was focused when the menu opened, the focused
// terminal's folder captured then, if it had one. Anywhere else, or without one, the space's
// configured folder: another terminal's current folder says nothing about the destination.
function launchFolder(view, space) {
  if (space.id === view.focusedSpace && view.focusedCwd) return view.focusedCwd;
  return space.folder || undefined;
}

async function installedPrograms() {
  try {
    return (await knownAgents()).filter((p) => p.installed);
  } catch {
    return [];
  }
}

// Asked ahead of the first click, so the popup usually opens at once.
export async function loadPrograms(view) {
  const programs = await installedPrograms();
  if (programs.length) view.programs = programs;
}

// Focus is captured as the menu opens. A remote focus selects nothing: a local space is then
// chosen explicitly.
export function initNewMenu(view, cx) {
  view.name = InputState.new({ placeholder: "Name (optional)" });
  view.name.focus();
  cx.timer.after(600, () => view.name.focus());
  const focus = focused();
  const local = localSpaces();
  const home = focus ? local.find((s) => s.id === focus.space) : local.find((s) => s.active);
  view.space = home?.id;
  view.focusedSpace = home?.id;
  const live = home && focus ? panes().find((p) => (focus.pane != null ? p.pane === focus.pane : focus.terminal != null && p.terminal === focus.terminal)) : undefined;
  view.focusedCwd = live?.cwd || undefined;
}

// The popup's size is fixed when it opens, so it opens once the programs are known.
export async function openNewMenu(view) {
  const programs = view.programs ?? await installedPrograms();
  if (programs.length) view.programs = programs;
  const programsHeight = programs.length ? programs.length * ROW_HEIGHT : EMPTY_NOTE_HEIGHT;
  const height = 20 + NAME_FIELD_HEIGHT + 2 * SECTION_HEIGHT + localSpaces().length * ROW_HEIGHT + programsHeight;
  openOverlay({ mod: "coordinator-agents", kind: "popup", at: "pointer", width: 220, height, props: { newMenu: { programs } } });
}

export function newMenu(t, view) {
  const { programs } = props().newMenu;
  const item = (id, lead, label, on, click) => h_flex()
    .id(id).h(ROW_HEIGHT).px(8).gap(9).rounded(7).items_center().text_color(t.foreground)
    .hover((el) => el.bg(t.hover))
    .on_click(click)
    .child(lead)
    .child(div().flex_1().min_w(0).truncate().child(label))
    .when(on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(14).flex_none().text_color(t.foreground)));
  const heading = (text) => div().px(8).pt(4).pb(6).text_size(11).text_color(t.dim).child(text);
  const start = (program) => {
    const space = chosenSpace(view);
    if (!space) {
      notify({ title: "Choose a space", body: "Pick a local space for the new agent.", level: "warning" });
      return;
    }
    const name = view.name.value().trim() || undefined;
    run("tab.new", { name, space: space.id, folder: launchFolder(view, space), argv: program.run });
    closeOverlay(props().overlay);
  };
  return v_flex().w_full().p(5).bg(t.popover).text_size(12.8)
    .child(h_flex().h(30).mx(3).mb(8).flex_none().px(8).items_center().rounded(7).border_1().border_color(t.accent).bg(t.background)
      .child(Input.new(view.name).flex_1().h_full().text_size(12.8).text_color(t.foreground)))
    .child(heading("In space"))
    // names: a space is drawn as its alias
    .children(localSpaces().map((s) => item(`new-space-${s.id}`, spaceTile(t, { id: s.id, name: s.name }), names.space(s.name), s.id === chosenSpace(view)?.id, (_e, cx) => {
      view.space = s.id;
      cx.notify();
    })))
    .child(div().mx(3).my(4).h(1).bg(t.border))
    .child(heading("Start"))
    .children(programs.length ? programs.map((p) => item(`new-${p.key}`, icon(p, 16, t.muted) ?? div().size(16), p.name, false, () => start(p))) : [div().px(8).text_size(12).text_color(t.dim).child("No agent programs found.")]);
}

export const headerButton = (t, view) => div().id("ag-new").text_color(t.dim)
  .hover((s) => s.text_color(t.foreground))
  .on_click(() => openNewMenu(view))
  .tooltip("New agent")
  .child(svg("mods/workspace-chrome/plus.svg").size(14).flex_none());
