/**
 * Photon_Source wavelength picker (subatomic-expansion task 5.6; Req 17.2).
 * The source palette owns one 100–1000 nm range input. A tap with the Photon
 * tool sends an isotropic lamp emission; a drag sends a laser emission along
 * its aim. The command itself is sent by sandboxFieldRadiationTools.js.
 * @module pages/sandbox/sandboxFieldRadiationPhoton
 */

export const PHOTON_WAVELENGTH_EVENT = "photonwavelengthchange";
export const PHOTON_WAVELENGTH_MIN = 100;
export const PHOTON_WAVELENGTH_MAX = 1000;
let wavelength = 589;

/** Chosen vacuum wavelength, nm. */
export const photonWavelength = () => wavelength;

/** Set the picker value, constrained to its displayed range. */
export function setPhotonWavelength(value, doc = globalThis.document) {
  const next = Math.round(Number(value));
  if (!Number.isFinite(next)) return false;
  wavelength = Math.min(
    PHOTON_WAVELENGTH_MAX,
    Math.max(PHOTON_WAVELENGTH_MIN, next),
  );
  doc?.dispatchEvent(
    new CustomEvent(PHOTON_WAVELENGTH_EVENT, { detail: { wavelength } }),
  );
  return true;
}

const node = (doc, tag, attrs, text = "") => {
  const el = doc.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  el.textContent = text;
  return el;
};

/** Picker section inserted into the shared Radiation source palette. */
export function photonPickerChildren(doc) {
  const cap = node(
    doc,
    "p",
    { class: "tb-pal-cap tb-ray-cap" },
    "Photon source",
  );
  const label = node(
    doc,
    "label",
    { class: "tb-pal-hint", for: "photonWavelength" },
    "Vacuum wavelength",
  );
  const row = node(doc, "div", {
    class: "tb-pal-row",
    role: "group",
    "aria-label": "Photon wavelength",
  });
  const input = node(doc, "input", {
    id: "photonWavelength",
    type: "range",
    min: String(PHOTON_WAVELENGTH_MIN),
    max: String(PHOTON_WAVELENGTH_MAX),
    step: "1",
    value: String(wavelength),
    "data-photon-wavelength": "",
    "aria-label": `Photon wavelength, ${wavelength} nanometres`,
  });
  const output = node(
    doc,
    "output",
    { for: "photonWavelength", "data-photon-wavelength-output": "" },
    `${wavelength} nm`,
  );
  row.append(input, output);
  const hint = node(
    doc,
    "p",
    { class: "tb-pal-hint" },
    "Choose a wavelength. Tap in the box for a lamp photon, or drag to aim a laser photon.",
  );
  const interactionNote = node(
    doc,
    "p",
    { class: "tb-pal-hint", "data-photon-interaction-note": "" },
    "Photon interaction geometry ",
  );
  const tag = node(
    doc,
    "span",
    {
      class: "illustrative-tag",
      role: "note",
      title:
        "The 20 pm photoelectric radius, Compton encounters out to 100 pm, and uniform Compton-angle draw are illustrative. The threshold, Compton wavelength shift, and annihilation energy follow the stated equations.",
      "aria-label":
        "illustrative: photon interaction geometry and Compton angle distribution; threshold, wavelength shift, and annihilation energy follow their equations",
    },
    "illustrative",
  );
  interactionNote.append(tag);
  return [cap, label, row, hint, interactionNote];
}

/** Delegate picker input from the palette container. */
export function bindPhotonPicker(
  box,
  doc = box?.ownerDocument ?? globalThis.document,
) {
  box?.addEventListener("input", (event) => {
    const input = /** @type {HTMLInputElement | null} */ (event.target);
    if (!input?.matches?.("[data-photon-wavelength]")) return;
    if (!setPhotonWavelength(input.value, doc)) return;
    input.setAttribute(
      "aria-label",
      `Photon wavelength, ${wavelength} nanometres`,
    );
    const out = box.querySelector("[data-photon-wavelength-output]");
    if (out) out.textContent = `${wavelength} nm`;
  });
}
