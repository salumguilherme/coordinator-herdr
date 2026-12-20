// Hide names: what this mod draws while shared `names.hidden` is on (alias.js, from Herdr Power Tools).
// Only what is drawn changes: ids, the order, grouping, the jumper's filter and every comparison
// use the real names. Call these from render() only: setting shared state redraws every mod.

import { shared } from "herdr";
import * as alias from "./alias.js";

export const hidden = () => shared("names.hidden") === true;

// Each is the real string when names are shown.
export const space = (name) => (name && hidden() ? alias.project(name) : name);
// A tab's or an agent's name: a tab number and the program's own name stay (`program`).
export const label = (name, program) => (name && hidden() ? alias.label(name, program) : name);
export const machine = (name) => (name && hidden() ? alias.machine(name) : name);
