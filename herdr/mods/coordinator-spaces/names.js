// Hide names: what this mod draws while shared `names.hidden` is on (alias.js, from Herdr Power Tools).
// Only what is drawn changes: ids, the order, colours and every comparison use the real names.
// Call these from render() only: setting shared state redraws every mod.

import { shared, home } from "herdr";
import * as alias from "./alias.js";

// The default name for a new unnamed space: "vault-app-shadow" becomes "Vault App Shadow".
// Each word's first letter goes up, the rest of the word stays as it is.
export const titled = (name) => String(name).split(/[-_\s]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

export const hidden = () => shared("names.hidden") === true;

// Each is the real string when names are shown.
export const space = (name) => (name && hidden() ? alias.project(name) : name);
export const repo = (name) => (name && hidden() ? alias.project(name) : name);
export const branch = (name) => (name && hidden() ? alias.branch(name) : name);
export const machine = (name) => (name && hidden() ? alias.machine(name) : name); // "This computer" stays
export const path = (cwd, spaceName) => (cwd && hidden() ? alias.path(cwd, home(), spaceName) : cwd);
