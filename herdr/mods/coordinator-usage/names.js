// Hide names: what this mod draws while shared `names.hidden` is on (alias.js, from Herdr Power Tools).
// Only what is drawn changes. Call these from render() paths only: setting shared state redraws every mod.

import { shared } from "herdr";
import * as alias from "./alias.js";

export const hidden = () => shared("names.hidden") === true;

// Each is the real string when names are shown.
export const machine = (name) => (name && hidden() ? alias.machine(name) : name); // "This computer" stays
export const branch = (name) => (name && hidden() ? alias.branch(name) : name);
// A sub-agent's name; its program (`node.terminal`) stays.
export const label = (name, program) => (name && hidden() ? alias.label(name, program) : name);
// A terminal address: `machine/t7` keeps its id, its machine is made up.
export const address = (addr) => {
  const s = String(addr ?? "");
  const i = s.indexOf("/");
  return i > 0 && hidden() ? `${alias.machine(s.slice(0, i))}${s.slice(i)}` : addr;
};
