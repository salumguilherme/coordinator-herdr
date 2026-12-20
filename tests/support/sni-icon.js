// Helper for tests/spaces-names-icons.acceptance.test.js (AC4): reads which picture an element draws.
// The fake gpui-kit records svg(path) and image(path) as a "src" call on the element and
// text_color(c) as a call; this reads them back from an element's subtree.
import { findAll } from "./fake-host.js";

// Every svg and image in the subtree: { kind, path, color } (color: the last text_color given, else undefined).
export function pictures(root) {
  return findAll(root, (el) => el.$calls?.some(([n]) => n === "src")).map((el) => {
    const src = el.$calls.find(([n]) => n === "src")[1][0];
    const colors = el.$calls.filter(([n]) => n === "text_color");
    return { kind: el.$tag, path: src, color: colors.length ? colors[colors.length - 1][1][0] : undefined };
  });
}
