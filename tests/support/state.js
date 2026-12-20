// The one shared state of the fake host. The fake "herdr", "gpui-kit" and "gpui-base" modules
// and fake-host.js all import this file, so they see the same object.

export const emptySnapshot = () => ({
  spaces: [],
  panes: [],
  terminals: [],
  agents: [],
  machines: [],
  focused: null,
  shared: {},
  programs: [{ key: "claude", name: "Claude Code", run: ["claude"], installed: true }],
  layout: { id: "root", children: [{ id: "sidebar", size: { px: 268 } }, { id: "spaces", size: { weight: 1 } }] },
  settings: { zoom: 1, dark: true },
  window: { active: true, platform: "macos" },
  keys: [],
});

export const state = {
  snapshot: emptySnapshot(),
  actions: [], // every call a mod makes that changes or asks for something, in order
  overlays: [], // { id, mod, spec, props, open, instance }
  tasks: new Set(), // promises started through cx.spawn
  errors: [], // exceptions thrown inside cx.spawn tasks
  current: null, // the view instance whose code is running (props() answers for it)
  mods: new Map(), // mod name -> its default export class
  createInstance: null, // set by fake-host.js
  hc: null, // (argv) => { code, stdout, stderr } | undefined
  exec: null, // (cmd, args, opts) => { code, stdout, stderr } | undefined
  clipboard: null,
  overlaySeq: 0,
};

export function resetState() {
  state.snapshot = emptySnapshot();
  state.actions = [];
  state.overlays = [];
  state.tasks = new Set();
  state.errors = [];
  state.current = null;
  state.mods = new Map();
  state.hc = null;
  state.exec = null;
  state.clipboard = null;
  state.overlaySeq = 0;
}
