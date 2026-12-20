/** Selectable Tools that hold no kernel Trap. */
/** @typedef {{ id: string, name: string, label: string }} ToolDef */

export const SLINGSHOT = "slingshot";
export const SLINGSHOT_TOOL = Object.freeze({
  id: SLINGSHOT,
  name: "Slingshot",
  label: "Slingshot",
});
export const EXPLORE = "explore";
export const EXPLORE_TOOL = Object.freeze({
  id: EXPLORE,
  name: "Explore_Tool",
  label: "Explore",
});
export const PLACE = "place";
export const PLACE_TOOL = Object.freeze({
  id: PLACE,
  name: "Place_Tool",
  label: "Place",
});
export const ERASE = "erase";
export const ERASE_TOOL = Object.freeze({
  id: ERASE,
  name: "Erase_Tool",
  label: "Erase",
});
export const SPECTROMETER = "spectrometer";
export const PHOTON = "photon";
export const ELECTRON = "electron";
export const SOURCE = "source";
export const GEIGER = "geiger";

/** The selectable Tools that hold no Trap, by id. */
export const NO_TRAP = Object.freeze({
  [EXPLORE]: EXPLORE_TOOL,
  [SLINGSHOT]: SLINGSHOT_TOOL,
  [PLACE]: PLACE_TOOL,
  [ERASE]: ERASE_TOOL,
  [PHOTON]: Object.freeze({
    id: PHOTON,
    name: "Photon_Source",
    label: "Photon source",
  }),
  [ELECTRON]: Object.freeze({
    id: ELECTRON,
    name: "Electron_Gun",
    label: "Electron gun",
  }),
  [SOURCE]: Object.freeze({
    id: SOURCE,
    name: "Radioactive_Source",
    label: "Radioactive source",
  }),
  [GEIGER]: Object.freeze({
    id: GEIGER,
    name: "Geiger_Counter",
    label: "Geiger counter",
  }),
  [SPECTROMETER]: Object.freeze({
    id: SPECTROMETER,
    name: "Spectrometer",
    label: "Spectrometer",
  }),
});

/** No-Trap ids after the grab tools in Toolbar order. */
export const LATER_TOOL_IDS = Object.freeze([
  SLINGSHOT,
  PLACE,
  ERASE,
  PHOTON,
  ELECTRON,
  SOURCE,
  GEIGER,
  SPECTROMETER,
]);
