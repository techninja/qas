/**
 * Page binding for <app-toolbar> (task 9.2): every action the toolbar does
 * not handle itself has a page handler; the toolbar gets the pointer's Trap
 * tool (Req 4.3); the audio toggle (off by default with its off face,
 * Req 17.4, 33.26) and the developer drawer run their real handlers and mirror back
 * into the toolbar; and the toolbar's Lab button is the one `bindLabGallery`
 * binds (Req 14.4), still bound after it moves into the Toolbar_Overflow on
 * a phone-width mount (Req 29.4).
 */
import { expect } from "@open-wc/testing";
import SimState from "#store/SimState.js";
import { TOOLBAR_BUTTONS } from "#utils/toolbarItems.js";
import {
  TOOLBAR_ACTIONS,
  bindToolbar,
} from "#pages/sandbox/sandboxEventsToolbar.js";
import { audioEngine } from "#utils/audioSynth.js";
import { bindLabGallery } from "#sim/labGalleryBind.js";
import { pointerTrapTool } from "#pages/sandbox/sandboxFieldPointer.js";
import "#organisms/lab-gallery/index.js";
import {
  item,
  mount,
  setWidth,
  settle,
  setup,
  unmount,
} from "./appToolbarTestKit.js";

/**
 * Items the toolbar handles itself (the Brand_Button's About_Sheet, Tools, the Place_Tool's
 * Element_Palette, the Erase_Tool, autohide, labels) or another binding owns (lab).
 */
const OWN = [
  "brand",
  "explore",
  "tweezer",
  "afm",
  "hand",
  "slingshot",
  "place",
  "erase",
  "photon",
  "electron",
  "source", // the Radiation Tools (subatomic tasks 3.13, 7.3)
  "geiger",
  "spectrometer",
  "chamber", // the Cloud_Chamber_View toggle: sandboxCloudChamber.js binds it (task 3.28)
  "analysis", // the Radiation_Analysis toggle: sandboxRadiationAnalysis.js binds it (task 13.17)
  "lab",
  "autohide",
  "labels",
];
/** Actions that are no item: the Tool_Chip tap (task 29.1). */
const NOT_ITEMS = ["default-tool"];

describe("app-toolbar page binding", () => {
  /** @type {HTMLElement[]} */
  let extra = [];
  /** @param {string} tag @param {string} id */
  const add = (tag, id) => {
    const n = Object.assign(document.createElement(tag), { id });
    document.body.append(n);
    extra.push(n);
    return /** @type {any} */ (n);
  };
  before(setup);
  afterEach(async () => {
    extra.forEach((n) => n.remove());
    extra = [];
    await unmount();
  });

  it("has a page handler for every other toolbar action", () => {
    const want = TOOLBAR_BUTTONS.map((b) => b.key).filter(
      (k) => !OWN.includes(k),
    );
    expect(Object.keys(TOOLBAR_ACTIONS).sort()).to.deep.equal(
      [...want, ...NOT_ITEMS].sort(),
    );
  });

  it("toggles audio and the developer drawer and mirrors both into the toolbar", async () => {
    const drawer = add("details", "devDrawerT");
    const { el, root } = await mount({ attrs: 'drawer="devDrawerT"' });
    expect(bindToolbar()).to.equal(true);
    expect(
      el.trapTool,
      "the pointer and the toolbar share one Trap tool",
    ).to.equal(pointerTrapTool());
    const audio = item(root, "audio");
    expect([
      SimState.audioEnabled,
      el.audio,
      audio.getAttribute("aria-pressed"),
    ]).to.deep.equal([false, false, "false"]);
    const icon = () => audio.querySelector("app-icon").name;
    expect(icon(), "the off face on load (Req 33.26)").to.equal("audio-off");
    audio.click();
    await settle();
    expect([
      SimState.audioEnabled,
      audio.getAttribute("aria-pressed"),
      icon(),
    ]).to.deep.equal([true, "true", "audio-on"]);
    expect(audioEngine().enabled, "the toggle is the master enable").to.equal(
      true,
    );
    audio.click();
    await settle();
    expect([
      SimState.audioEnabled,
      audio.getAttribute("aria-pressed"),
    ]).to.deep.equal([false, "false"]);
    expect(
      audioEngine().enabled,
      "toggled off: the engine is disabled too",
    ).to.equal(false);
    const dev = item(root, "developer");
    dev.click();
    await settle();
    expect([drawer.open, dev.getAttribute("aria-expanded")]).to.deep.equal([
      true,
      "true",
    ]);
    dev.click();
    await settle();
    expect([drawer.open, dev.getAttribute("aria-expanded")]).to.deep.equal([
      false,
      "false",
    ]);
  });

  it("keeps the Lab button the Lab_Gallery opener after it moves into the overflow", async () => {
    const { el, root } = await mount();
    const gallery = add("lab-gallery", "labGallery");
    expect(bindLabGallery()).to.equal(true);
    const lab = item(root, "lab");
    await setWidth(el, 390, 844);
    const pop = root.querySelector("[data-tb-more]");
    expect(
      [item(root, "lab"), pop.contains(lab)],
      "the bound element moved",
    ).to.deep.equal([lab, true]);
    root.querySelector("[data-tb-more-btn]").click();
    await settle();
    lab.click();
    await settle();
    expect([gallery.open, lab.getAttribute("aria-expanded")]).to.deep.equal([
      true,
      "true",
    ]);
    gallery.open = false;
    await settle();
    expect(lab.getAttribute("aria-expanded")).to.equal("false");
  });

  it("makes the toolbar Lab button the Lab_Gallery opener", async () => {
    const { root } = await mount();
    const gallery = add("lab-gallery", "labGallery");
    expect(bindLabGallery()).to.equal(true);
    const lab = item(root, "lab");
    const aria = () =>
      ["aria-haspopup", "aria-controls", "aria-expanded"].map((a) =>
        lab.getAttribute(a),
      );
    expect(aria()).to.deep.equal(["dialog", "labGallery", "false"]);
    lab.click();
    await settle();
    expect([gallery.open, aria()[2]]).to.deep.equal([true, "true"]);
    gallery.open = false;
    await settle();
    expect(aria()[2]).to.equal("false");
  });
});
