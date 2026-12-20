// Stand-in for the host's "herdr" module: reads answer from the current snapshot
// (a copy each time, as the real host copies), actions are recorded in state.actions.
import { state } from "./state.js";

const copy = (v) => (v === undefined ? v : structuredClone(v));
const record = (entry) => { state.actions.push(entry); };

export const spaces = () => copy(state.snapshot.spaces);
export const panes = () => copy(state.snapshot.panes);
export const terminals = () => copy(state.snapshot.terminals);
export const agents = () => copy(state.snapshot.agents);
export const machines = () => copy(state.snapshot.machines);
export const focused = () => copy(state.snapshot.focused);
export const layout = () => copy(state.snapshot.layout);
export const settings = () => copy(state.snapshot.settings);
export const window = () => copy(state.snapshot.window);
export const keys = () => copy(state.snapshot.keys);
export const knownAgents = async () => copy(state.snapshot.programs);

export const theme = () => ({
  foreground: "#e6e6e6", background: "#101010", chrome: "#181818", popover: "#202020", raised: "#262626",
  selected: "#2a2a2a", hover: "#222222", border: "#333333", input: "#444444", accent: "#4f8cff",
  muted: "#a0a0a0", dim: "#707070", blocked: "#ff6b6b", done: "#5ec26a", working: "#e6b422", unknown: "#707070",
  ansi1: "#e06c75", ansi2: "#98c379", ansi3: "#e5c07b", ansi4: "#61afef", ansi5: "#c678dd", ansi6: "#56b6c2",
});

export const home = () => "/Users/test";
export const appHome = () => "/Users/test/.config/herdr-app";

export const shared = (key) => copy(state.snapshot.shared[key]);
export function setShared(key, value) {
  record({ type: "setShared", key, value: copy(value) });
  if (value === undefined) delete state.snapshot.shared[key];
  else state.snapshot.shared[key] = copy(value);
}

// The view whose code is running now; overlays carry their own props plus `overlay`, their id.
export const props = () => state.current?.props ?? {};

export function run(command, args) {
  record({ type: "run", command, args: copy(args) });
}

export async function hc(argv) {
  record({ type: "hc", argv: [...argv] });
  const answer = state.hc?.(argv);
  if (answer) return { stdout: "", stderr: "", ...answer };
  if (argv[0] === "machine" && argv[1] === "ls") return { code: 0, stdout: JSON.stringify({ machines: [] }), stderr: "" };
  return { code: 0, stdout: "", stderr: "" };
}

export async function exec(command, args = [], options = {}) {
  record({ type: "exec", command, args: [...args], options: copy(options) });
  const answer = state.exec?.(command, args, options);
  return { code: 0, stdout: "", stderr: "", ...(answer ?? {}) };
}

export function notify(notification) {
  record({ type: "notify", ...copy(notification) });
}

export function openOverlay(spec) {
  const id = `ov${++state.overlaySeq}`;
  record({ type: "openOverlay", id, spec: copy(spec) });
  const overlay = { id, mod: spec.mod, spec: copy(spec), props: { ...(spec.props ?? {}), overlay: id }, open: true, instance: null };
  state.overlays.push(overlay);
  // The host makes the popup's view when it opens, so init() runs now.
  overlay.instance = state.createInstance(spec.mod, overlay.props);
  return id;
}

export function closeOverlay(id) {
  record({ type: "closeOverlay", id });
  const overlay = state.overlays.find((o) => o.id === id);
  if (overlay) overlay.open = false;
}

export function setAgentOrder(addresses) {
  record({ type: "agentOrder", addresses: [...addresses] });
}

export async function pickFiles() { return null; }

export function watchFolder() {
  return Object.assign(new Promise(() => {}), { cancel() {} });
}
