// A space's letter tile, shared by the Spaces and Agents lists: the theme's own
// color for the space, a subtle top-to-bottom gradient, and a letter dark or
// light enough to read on it. A space with a picture (shared "space.icons") shows
// that instead, rounded the same.

import { div, svg, image, Background, PathBuilder } from "gpui-kit";
import { h_flex } from "gpui-base";
import { shared, appHome } from "herdr";

export const PALETTE = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];

// 24 solid, saturated colours beside the theme's own six (older saved hexes stay among them).
export const COLOURS = [
  "#dc2626", "#e11d48", "#be185d", "#ec4899", "#c026d3", "#a21caf",
  "#8b5cf6", "#7c3aed", "#9333ea", "#4f46e5", "#2563eb", "#3b82f6",
  "#0ea5e9", "#06b6d4", "#14b8a6", "#10b981", "#22c55e", "#16a34a",
  "#84cc16", "#6aab10", "#eab308", "#f59e0b", "#f97316", "#b45309",
];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const mix = (a, b, f) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * f));
const luminance = (h) => {
  const [r, g, b] = rgb(h).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Black or white, whichever reads on `color` (a check mark on a swatch).
export const readableOn = (color) => (luminance(color.slice(0, 7)) > 0.3 ? "#000000" : "#ffffff");

// `override`: a palette key that replaces the space's color, such as an agent's own.
export function spaceColor(t, spaceId, override) {
  const key = override ?? (shared("space.colors") ?? {})[spaceId] ?? PALETTE[0];
  const color = key.startsWith("#") ? key : t[key];
  return (color ?? t.accent).slice(0, 7);
}

// A rounded rectangle in percentages, so it fills whatever box holds it.
function rounded(r) {
  const e = `${100 - r}%`, s = `${r}%`;
  return PathBuilder.fill()
    .move_to(s, 0).line_to(e, 0).arc_to(s, s, 0, false, true, "100%", s)
    .line_to("100%", e).arc_to(s, s, 0, false, true, e, "100%")
    .line_to(s, "100%").arc_to(s, s, 0, false, true, 0, e)
    .line_to(0, s).arc_to(s, s, 0, false, true, s, 0)
    .close().build();
}

// image() reads paths from the app's folder, so a picture kept there is given relative.
function picturePath(path) {
  const root = `${appHome().replace(/\/+$/, "")}/`;
  return path.startsWith(root) ? path.slice(root.length) : path;
}

// `icon`: an svg path drawn in place of the letter, in the letter's color.
// The space's own picture, when it has one, replaces the whole tile.
export function spaceTile(t, { id, name, color, icon }, size = 18) {
  const picture = (shared("space.icons") ?? {})[id];
  if (typeof picture === "string" && picture && !icon) {
    return div().relative().size(size).flex_none().rounded(size * 0.28).overflow_hidden()
      .child(image(picturePath(picture)).size(size));
  }
  const base = spaceColor(t, id, color);
  const fill = Background.linear_gradient(180, Background.stop(mix(base, "#ffffff", 0.2), 0), Background.stop(mix(base, "#000000", 0.12), 1));
  const dark = luminance(base) > 0.3;
  const letter = dark ? mix(base, "#000000", 0.8) : mix(base, "#ffffff", 0.92);
  return div()
    .relative()
    .size(size)
    .flex_none()
    .child(globalThis.window.paint_path(rounded(28), fill).absolute().top(0).left(0).size_full())
    .child(h_flex().absolute().top(0).left(0).size_full().items_center().justify_center()
      .child(icon
        ? svg(icon).size(size * 0.62).text_color(letter)
        : div().font_family(".SystemUIFont").text_size(size * 0.6).font_weight(700).text_color(letter)
          .child([...(name || "?")][0].toUpperCase())));
}
