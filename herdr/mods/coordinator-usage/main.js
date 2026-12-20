// Token usage for the agent on screen and every subagent it started with `hc run`, which
// Claude Code's /usage leaves out. usage.py beside this file does the counting (from the
// transcripts) and keeps the record of which session started which.
//
// In the layout (no overlay): the bottom status bar, with the usage of the tree the focused agent
// belongs to after the agent count: the top agent itself, its subagents together, and the total.
// Clicking the usage opens the detail.
// As an overlay (the click, or mod.open from the palette): one row per session in the tree.

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import * as hide from "./names.js";
import { exec, appHome, checking, focused, terminals, spaces, agents, keys, run, window, theme, props, openOverlay, closeOverlay } from "herdr";

const SCRIPT = () => `${appHome()}/mods/coordinator-usage/usage.py`;
const EVERY_MS = 30_000;
const LOOK_MS = 2_000;

// The top of the tree the focused terminal is in: subagents count toward the agent that started them.
function rootOf(address) {
  const all = terminals();
  const byAddress = new Map(all.map((t) => [t.address, t]));
  let at = address;
  for (let hops = 0; at && hops < 32; hops++) {
    const parent = byAddress.get(at)?.parent;
    if (!parent || !byAddress.has(parent)) return at;
    at = parent;
  }
  return at;
}

function focusedRoot() {
  const f = focused();
  const address = f?.agent ?? f?.shown ?? f?.terminal;
  return address ? rootOf(address) : null;
}

const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const usd = (t) => `$${t.usd.toFixed(2)}${t.unpriced ? "*" : ""}`;
const sum = (...ts) => ts.reduce((a, t) => {
  for (const k of ["input", "cache_write_5m", "cache_write_1h", "cache_read", "output", "usd", "unpriced", "requests"]) a[k] += t[k];
  return a;
}, { input: 0, cache_write_5m: 0, cache_write_1h: 0, cache_read: 0, output: 0, usd: 0, unpriced: 0, requests: 0 });
const subagents = (tree) => tree.subagent_count ?? 0;
// "claude-opus-5-5" -> "opus 5.5", "gemini-4-hydrogen-medium" -> "gemini 4 hydrogen"; anything else loses only "claude-".
const modelName = (id) => {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(id);
  if (m) return `${m[1]} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
  const g = /^gemini-(\d+(?:\.\d+)?)-(.+)$/.exec(id);
  if (g) return `gemini ${g[1]} ${g[2].replace(/-(?:low|medium|high|xhigh|max)$/, "").replace(/-/g, " ")}`;
  return id.replace(/^claude-/, "");
};
// usage.py lists a node's models, most output first; for a total the object's own keys do.
const models = (m) => Object.keys(m).sort((a, b) => m[b].output - m[a].output).map(modelName).join(", ");

export default class Usage extends View {
  init(_props, cx) {
    this.root = props()?.terminal ?? null;
    this.tree = null;
    this.error = null;
    this.busy = false;
    if (checking()) return;
    this.look(cx, true);
    // The overlay keeps the tree it opened with; the bar follows the focused agent.
    if (!props()?.overlay) cx.timer.every(LOOK_MS, (cx) => this.look(cx, false));
    cx.timer.every(EVERY_MS, (cx) => this.refresh(cx));
  }

  look(cx, force) {
    const root = props()?.terminal ?? focusedRoot();
    if (!force && root === this.root) return;
    this.root = root;
    this.tree = null;
    this.error = null;
    this.refresh(cx);
  }

  refresh(cx) {
    if (this.busy || !this.root) { cx.notify(); return; }
    const root = this.root;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("python3", [SCRIPT(), "--terminal", root, "--json"], { timeout: 60_000 });
        if (root !== this.root) return;
        if (r.code === 0) { this.tree = JSON.parse(r.stdout); this.error = null; }
        else { this.tree = null; this.error = (r.stderr || r.stdout).trim() || "usage.py failed"; }
      } catch (e) {
        if (root === this.root) this.error = String(e?.message ?? e);
      } finally {
        this.busy = false;
        cx.notify();
      }
    });
  }

  render() {
    const t = theme();
    return props()?.overlay ? this.detail(t) : this.bar(t);
  }

  // Herdr's own status bar (workspace-status 0.1.15: machine, branch, agents, the palette hint),
  // with this tree's usage after the agent count.
  hint() {
    const mac = window()?.platform === "macos";
    const mod = { cmd: mac ? "⌘" : "Ctrl+", ctrl: mac ? "⌃" : "Ctrl+", shift: mac ? "⇧" : "Shift+", alt: mac ? "⌥" : "Alt+", option: mac ? "⌥" : "Alt+" };
    const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
    const parts = b && b.keys.endsWith("--") ? [...b.keys.slice(0, -2).split("-"), "-"] : b?.keys.split("-");
    const key = parts && parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join("");
    return key ? `${key}  commands` : "commands";
  }

  usage(t) {
    const tree = this.tree;
    const el = h_flex().id("usage").gap(6).items_center().min_w(0).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .on_click(() => this.root && openOverlay({ mod: "coordinator-usage", kind: "popup", at: "pointer", width: 560, height: 380, props: { terminal: this.root } }))
      .child(div().size(6).rounded(3).bg(t.dim));
    if (!tree) return el.child(div().text_color(t.dim).child(this.error ? "usage unavailable" : this.root ? "counting usage…" : "no agent on screen"));
    const n = subagents(tree);
    const part = (text) => div().flex_none().child(text);
    const dot = () => div().text_color(t.dim).child("·");
    return el
      .child(part(`this agent ${usd(sum(tree.own_total, tree.agent_tool_total, tree.prior_own_total ?? sum()))}`))
      .when(n > 0, (e) => e.child(dot()).child(part(`${n} ${n === 1 ? "subagent" : "subagents"} ${usd(tree.children_total)}`)))
      .child(dot()).child(div().flex_none().text_color(t.foreground).child(`total ${usd(tree.tree_total)}`));
  }

  bar(t) {
    const space = spaces().find((s) => s.active);
    const list = agents();
    const needs = list.filter((a) => a.status === "blocked").length;
    const label = (icon, text) => h_flex().gap(6).items_center().child(svg(`mods/workspace-chrome/${icon}.svg`).size(13)).child(text);
    return h_flex().size_full().px(14).gap(16).items_center().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted)
      .child(label(space?.machine ? "server" : "monitor", hide.machine(space?.machine) ?? "This computer")) // names: drawn only
      .when(Boolean(space?.branch), (el) => el.child(label("branch", hide.branch(space.branch)))) // names: drawn only
      .child(h_flex().gap(6).items_center().child(div().size(6).rounded(3).bg(t.dim)).child(`${list.length} ${list.length === 1 ? "agent" : "agents"}`)
        .when(needs > 0, (el) => el.child(div().text_color(t.blocked).child(`· ${needs} ${needs === 1 ? "needs" : "need"} you`))))
      .child(this.usage(t))
      .child(div().flex_1())
      .child(div().id("palette").text_color(t.dim).on_click(() => run("app.palette")).child(this.hint()));
  }

  detail(t) {
    const tree = this.tree;
    const close = () => closeOverlay(props().overlay);
    const head = h_flex().h(28).items_center().gap(8)
      .child(div().flex_1().font_semibold().text_size(13).child(`Session usage · ${hide.address(this.root) ?? ""}`)) // names: the address's machine is made up
      .child(div().id("close").px(8).rounded(6).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(close).child("Close"));
    const box = v_flex().size_full().bg(t.popover).p(14).gap(4).text_color(t.foreground);
    if (!tree) return box.child(head).child(div().text_size(12).text_color(t.dim).child(this.error ?? "Counting…"));
    // Columns: label (takes what is left), then fixed cells that never shrink, so the last one (models)
    // is not squeezed out. "input" is left out here (it is tiny next to the cache figures, and
    // usage.py still has it); the popup is 560 wide.
    const WIDTHS = [50, 50, 42, 48, 54, 88];
    const cols = (cells, color, bold, tags) => h_flex().h(22).gap(6).items_center().text_size(12).text_color(color).when(bold, (el) => el.font_semibold())
      .child(h_flex().flex_1().min_w(0).gap(6).items_center()
        .child(div().min_w(0).truncate().child(cells[0]))
        .when(Boolean(tags), (el) => el.child(div().flex_none().text_size(10).text_color(t.dim).child(tags))))
      .children(cells.slice(1, 6).map((c, i) => div().flex_none().w(WIDTHS[i]).text_right().child(c)))
      .child(div().flex_none().w(WIDTHS[5]).truncate().text_color(t.dim).child(cells[6] ?? ""));
    const figures = (label, total, context, m) => [label, short(total.cache_write_5m + total.cache_write_1h), short(total.cache_read), short(total.output), usd(total), context ? short(context) : "", m ? models(m) : ""];
    const header = ["", "cache w", "cache r", "output", "USD est.", "context", "models"];
    const rows = [];
    // Finished and earlier-session rows are dim; the tag says which.
    const tagOf = (item, tool) => [tool ? "tool" : null, item.prior_session ? "earlier" : item.finished ? "done" : null].filter(Boolean).join(" · ");
    const colorOf = (item, tool) => (item.finished || item.prior_session ? t.dim : tool ? t.muted : t.foreground);
    // names: an Agent tool subagent's label is made up
    const agentRows = (list, pad) => list.forEach((a) => rows.push(cols(figures(`${pad}   ↳ ${hide.label(a.label)}`, a.own_total, a.context_tokens, a.own), colorOf(a, true), false, tagOf(a, true))));
    const walk = (node, depth) => {
      const pad = "   ".repeat(depth);
      const who = depth === 0 ? "This agent" : `${node.terminal ?? "?"} ${hide.label(node.name ?? "", node.terminal) ?? ""}`.trim(); // names: a sub-agent's name is made up, its program stays
      rows.push(cols(figures(pad + who, node.own_total, node.context_tokens, node.own), colorOf(node, false), false, tagOf(node, false)));
      for (const ps of node.prior_sessions ?? []) rows.push(cols(figures(`${pad}   earlier session ${ps.session.slice(0, 8)}`, ps.own_total, ps.context_tokens, ps.own), t.dim, false, "earlier"));
      agentRows(node.agent_tool_agents ?? [], pad);
      agentRows(node.prior_agent_tool_agents ?? [], pad);
      for (const c of node.children) walk(c, depth + 1);
    };
    walk(tree, 0);
    const n = subagents(tree);
    return box.child(head)
      .child(cols(header, t.dim, false))
      .child(v_flex().id("rows").flex_none().max_h(240).overflow_y_scrollbar().children(rows))
      .child(div().h(1).bg(t.border))
      .child(cols(figures("This agent, all sessions", sum(tree.own_total, tree.agent_tool_total, tree.prior_own_total ?? sum())), t.muted, false))
      .child(cols(figures(n === 1 ? "1 subagent" : `${n} subagents`, tree.children_total), t.muted, false))
      .child(cols(figures("Total", tree.tree_total), t.foreground, true))
      .child(div().pt(4).text_size(11).text_color(t.dim).child("USD is an estimate at API list prices. ↳ marks an Agent tool subagent; the rest started with hc run."));
  }
}
