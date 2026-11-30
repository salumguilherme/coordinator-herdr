import { svg, image } from "gpui-kit";

// The agent's icon from the app's program table: a one-color glyph when `tint`
// is set, otherwise its picture. `recolour` draws an svg glyph in `color` even
// when the table doesn't mark it as tinted (the agent's space colour).
export function icon(p, size, color, recolour = false) {
  if (!p?.icon) return null;
  return p.tint || (recolour && String(p.icon).endsWith(".svg")) ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}
