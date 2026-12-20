/** DOM builders for the Radioactive_Source palette's source row and stop control. */
import { SOURCE_KINDS } from "#sim/radiationSources.js";
import { SPRITES } from "#sim/rendererParticles.js";
import {
  GAMMA_COLOR,
  kindEnergy,
  kindName,
} from "#pages/sandbox/sandboxFieldRadiationPaletteKinds.js";

/** Create an element with string attributes and text. */
export function paletteElement(doc, tag, attrs, text = "") {
  const node = doc.createElement(tag);
  for (const [name, value] of Object.entries(attrs))
    node.setAttribute(name, value);
  node.textContent = text;
  return node;
}

/** Build the row of radioactive-source kind buttons. */
export function sourceKindRow(doc, armed) {
  const row = paletteElement(doc, "div", {
    class: "tb-pal-row",
    role: "group",
    "aria-label": "Sources",
  });
  const here = SOURCE_KINDS.some((kind) => kind.key === armed);
  for (const kind of SOURCE_KINDS) {
    const on = kind.key === armed;
    const tab = on || (!here && kind === SOURCE_KINDS[0]);
    const name = kindName(kind);
    const button = paletteElement(doc, "button", {
      type: "button",
      class: "tb-pal-el",
      "data-source-kind": kind.key,
      "aria-pressed": String(on),
      tabindex: tab ? "0" : "-1",
      "aria-label": name,
      title: name,
    });
    const sprite = /** @type {Record<string, { color: string }>} */ (SPRITES)[
      kind.particle
    ];
    button.style.setProperty("--el-color", sprite?.color ?? GAMMA_COLOR);
    button.append(
      paletteElement(
        doc,
        "span",
        { class: "tb-pal-sym", "aria-hidden": "true" },
        kind.glyph,
      ),
      paletteElement(
        doc,
        "span",
        { class: "tb-pal-num", "aria-hidden": "true" },
        kindEnergy(kind).short,
      ),
    );
    row.append(button);
  }
  return row;
}

/** Build the source-stop control and its placed-source count. */
export function sourceStop(doc, count) {
  const text = "Stop all sources";
  const name = count ? `${text} (${count} placed)` : `${text} (none placed)`;
  const stop = paletteElement(doc, "button", {
    type: "button",
    class: "tb-pal-centre tb-src-stop",
    "data-source-stop": "",
    "aria-label": name,
    title: name,
  });
  if (!count) stop.setAttribute("aria-disabled", "true");
  const icon = Object.assign(doc.createElement("app-icon"), {
    name: "source-stop",
  });
  icon.setAttribute("aria-hidden", "true");
  stop.append(icon, paletteElement(doc, "span", {}, text));
  return stop;
}
