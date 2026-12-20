import { svg, image } from "gpui-kit";

// Codex always draws its own logo, tinted, instead of the program table's picture.
const CODEX_SVG = "mods/coordinator-agents/codex.svg";

// The agent's icon from the app's program table: a one-color glyph when `tint`
// is set, otherwise its picture. `recolour` draws an svg glyph in `color` even
// when the table doesn't mark it as tinted (the agent's space colour).
export function icon(p, size, color, recolour = false) {
  if (p?.key === "codex") return svg(CODEX_SVG).size(size).flex_none().text_color(color);
  if (!p?.icon) return null;
  return p.tint || (recolour && String(p.icon).endsWith(".svg")) ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}
