// Helpers for the New Agent menu tests of ticket #6 (tests/issue-6.acceptance.test.js).
// They only read what the menu drew (its rows and their check mark) and press what a user presses.
// Nothing here changes the harness; it uses host.mount, host.overlay and Instance.click.
import { host, findAll } from "./fake-host.js";

const CHECK = "mods/workspace-chrome/check.svg";
const ROW = "new-space-";

// Mounts the agents list and presses the New agent button; returns { list, menu }.
export async function openNewAgent(list) {
  await list.click("ag-new");
  const menu = host.overlay();
  if (!menu) throw new Error("pressing ag-new opened no menu");
  return menu;
}

export async function mountList() {
  return host.mount("coordinator-agents");
}

// Space ids the menu offers, in drawn order.
export function selectable(menu) {
  return menu.findAll((el) => el.$id?.startsWith(ROW)).map((el) => el.$id.slice(ROW.length));
}

// Space ids drawn with the check mark.
export function selected(menu) {
  return menu.findAll((el) => el.$id?.startsWith(ROW))
    .filter((el) => findAll(el, (k) => k.$calls?.some(([n, a]) => n === "src" && a[0] === CHECK)).length > 0)
    .map((el) => el.$id.slice(ROW.length));
}

export const chooseSpace = (menu, id) => menu.click(ROW + id);

// Presses the program row of the default test program (key "claude").
export const startAgent = (menu) => menu.click("new-claude");
