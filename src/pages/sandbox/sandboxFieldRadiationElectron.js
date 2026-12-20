/**
 * Electron_Gun kinetic-energy picker (subatomic-expansion task 7.3; Req
 * 17.3). A tap fires a beam toward +x for keyboard/tablet accessibility; a
 * drag fires along its canvas aim. The command is sent by
 * sandboxFieldRadiationTools.js. Its Illustrative_Marker distinguishes the
 * entered energy from the reduced transport and X-ray-production model.
 * @module pages/sandbox/sandboxFieldRadiationElectron
 */

export const ELECTRON_ENERGY_EVENT = "electronenergychange";
export const ELECTRON_ENERGY_MIN = 1;
export const ELECTRON_ENERGY_MAX = 300;
export const ELECTRON_MODEL_WHY =
  "The selected kinetic energy is used as entered. The 100 pm encounter geometry stands in for interaction cross sections; Range_Scale-shortened stopping, nearest-atom material and deposition, the single K-shell vacancy, 85:15 Kα/Kβ choice, and uniform bremsstrahlung continuum are illustrative. Xray_Table line energies and event energy bookkeeping are sourced or equation-based.";
let energy = 100;

/** Chosen electron kinetic energy, keV. */
export const electronEnergy = () => energy;

/** Set the picker value, constrained to its displayed range. */
export function setElectronEnergy(value, doc = globalThis.document) {
  const next = Math.round(Number(value));
  if (!Number.isFinite(next)) return false;
  energy = Math.min(ELECTRON_ENERGY_MAX, Math.max(ELECTRON_ENERGY_MIN, next));
  doc?.dispatchEvent(
    new CustomEvent(ELECTRON_ENERGY_EVENT, { detail: { energy } }),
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
export function electronPickerChildren(doc) {
  const cap = node(
    doc,
    "p",
    { class: "tb-pal-cap tb-ray-cap" },
    "Electron gun",
  );
  const label = node(
    doc,
    "label",
    { class: "tb-pal-hint", for: "electronEnergy" },
    "Kinetic energy",
  );
  const row = node(doc, "div", {
    class: "tb-pal-row",
    role: "group",
    "aria-label": "Electron kinetic energy",
  });
  const input = node(doc, "input", {
    id: "electronEnergy",
    type: "range",
    min: String(ELECTRON_ENERGY_MIN),
    max: String(ELECTRON_ENERGY_MAX),
    step: "1",
    value: String(energy),
    "data-electron-energy": "",
    "aria-label": `Electron kinetic energy, ${energy} kiloelectronvolts`,
  });
  const output = node(
    doc,
    "output",
    { for: "electronEnergy", "data-electron-energy-output": "" },
    `${energy} keV`,
  );
  row.append(input, output);
  const hint = node(
    doc,
    "p",
    { class: "tb-pal-hint" },
    "Choose an energy. Tap in the box to fire toward the right, or drag to aim the electron beam.",
  );
  const modelNote = node(
    doc,
    "p",
    {
      class: "tb-pal-hint",
      "data-electron-model-note": "",
    },
    "Electron transport and X-ray production ",
  );
  const tag = node(
    doc,
    "span",
    {
      class: "illustrative-tag",
      role: "note",
      title: ELECTRON_MODEL_WHY,
      "aria-label": `illustrative: ${ELECTRON_MODEL_WHY}`,
    },
    "illustrative",
  );
  modelNote.append(tag);
  return [cap, label, row, hint, modelNote];
}

/** Delegate picker input from the palette container. */
export function bindElectronPicker(
  box,
  doc = box?.ownerDocument ?? globalThis.document,
) {
  box?.addEventListener("input", (event) => {
    const input = /** @type {HTMLInputElement | null} */ (event.target);
    if (!input?.matches?.("[data-electron-energy]")) return;
    if (!setElectronEnergy(input.value, doc)) return;
    input.setAttribute(
      "aria-label",
      `Electron kinetic energy, ${energy} kiloelectronvolts`,
    );
    const out = box.querySelector("[data-electron-energy-output]");
    if (out) out.textContent = `${energy} keV`;
  });
}
