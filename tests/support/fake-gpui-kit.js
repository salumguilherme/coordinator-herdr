// Stand-in for the host's "gpui-kit": element builders that record what a mod draws.
// An Element keeps its id, children, text, handlers, tooltip and every style call
// (`.px(8)` is recorded as ["px", [8]]), and answers any style method, so a mod can use
// whatever gpui offers without this file knowing it. Tests read the tree through the
// helpers in fake-host.js, never through gpui.

const HANDLERS = {
  on_click: "click",
  on_mouse_up: "mouse_up",
  on_mouse_down: "mouse_down",
  on_mouse_move: "mouse_move",
};

class Element {
  constructor(tag) {
    this.$tag = tag;
    this.$id = null;
    this.$kids = [];
    this.$calls = [];
    this.$handlers = []; // { type, button?, fn }
    this.$tooltip = null;
  }

  id(value) { this.$id = value == null ? null : String(value); return this; }

  child(x) { this.$add(x); return this; }

  children(list) { for (const x of list ?? []) this.$add(x); return this; }

  $add(x) {
    if (x == null || x === false || x === true) return;
    if (Array.isArray(x)) { for (const y of x) this.$add(y); return; }
    this.$kids.push(typeof x === "object" ? x : { $text: String(x) });
  }

  when(cond, fn) { if (cond) fn(this); return this; }

  hover(fn) { fn?.(styleSink()); return this; }

  tooltip(text) { this.$tooltip = text; return this; }

  on_hover(fn) { this.$handlers.push({ type: "hover", fn }); return this; }

  on_key_down(fn) { this.$handlers.push({ type: "key_down", fn }); return this; }

  on_scroll_wheel(fn) { this.$handlers.push({ type: "scroll_wheel", fn }); return this; }

  on_size_change(fn) { this.$handlers.push({ type: "size_change", fn }); return this; }
}

for (const [name, type] of Object.entries(HANDLERS)) {
  Element.prototype[name] = function (a, b) {
    if (typeof a === "function") this.$handlers.push({ type, fn: a });
    else this.$handlers.push({ type, button: a, fn: b });
    return this;
  };
}

// A style sink: every method returns itself, so `(s) => s.bg(x).text_color(y)` runs.
function styleSink() {
  const sink = new Proxy(function () {}, { get: () => sink, apply: () => sink });
  return sink;
}

function wrap(tag) {
  const el = new Element(tag);
  return new Proxy(el, {
    get(target, prop, receiver) {
      if (typeof prop === "symbol" || prop in target || prop === "then" || prop === "toJSON") return Reflect.get(target, prop, receiver);
      return (...args) => { target.$calls.push([prop, args]); return receiver; };
    },
  });
}

export const isElement = (x) => x != null && typeof x === "object" && "$kids" in x;

export const div = () => wrap("div");
export const svg = (path) => { const el = wrap("svg"); el.$calls.push(["src", [path]]); return el; };
export const image = (path) => { const el = wrap("image"); el.$calls.push(["src", [path]]); return el; };

export class View {}

export const Background = {
  linear_gradient: (angle, ...stops) => ({ angle, stops }),
  stop: (color, at) => ({ color, at }),
};

// A path builder: every method returns the builder; build() gives a token.
export const PathBuilder = {
  fill() {
    const b = new Proxy({}, { get: (_t, prop) => (prop === "build" ? () => ({ path: true }) : () => b) });
    return b;
  },
};

// What the host's global `window` offers a mod: only paint_path is used.
export const hostWindow = { paint_path: () => wrap("path") };
