// Stand-in for the host's "gpui-base": layout builders, scroll handle, text input.
import { div } from "./fake-gpui-kit.js";

export const v_flex = () => { const el = div(); el.$calls.push(["v_flex", []]); return el; };
export const h_flex = () => { const el = div(); el.$calls.push(["h_flex", []]); return el; };

export const ScrollHandle = { new: () => ({ scroll_to_item() {} }) };

export class InputState {
  static new(options = {}) { return new InputState(options); }

  constructor(options) { this.options = options; this.text = ""; this.listeners = {}; }

  focus() {}

  value() { return this.text; }

  on(event, fn) { (this.listeners[event] ??= []).push(fn); }

  // Test helper (not part of the host): type text and fire "change" / "submit".
  $type(text, cx) { this.text = text; for (const fn of this.listeners.change ?? []) fn({}, cx); }

  $submit(cx) { for (const fn of this.listeners.submit ?? []) fn({}, cx); }
}

export const Input = { new: () => div() };
