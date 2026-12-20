/**
 * The Radiation Interaction_Context in the bound toolbar (subatomic-expansion
 * task 3.13; Req 17.1, 17.4, 17.8): the Radiation group follows Build with
 * the Radioactive_Source and the Geiger_Counter, 44 px and named; Source
 * opens its source palette (`#toolbarSourcePalette`) and Geiger closes it;
 * the palette's four kinds are named 44 px toggles, a tap arms one, closes
 * the palette and hands focus back to Source, and its stop control is
 * disabled until a source is placed and then removes them all; while the
 * scene has the Subatomic_Layer off (`radiationWhy`) both Tools are
 * `aria-disabled` with the reason in their name, and a tap selects nothing
 * and shows the reason as the tooltip (the canvas-first-ui task 31.2 pattern).
 * Task 3.32: the palette's Neutron_Source row (thermal and Am-Be neutrons,
 * 0.1–20 MeV protons) arms like the decay kinds, keeps one tab stop per row,
 * shows the Coulomb barrier hint, and the palette scrolls inside the viewport.
 * Task 7.9: the Electron_Gun section marks its reduced transport,
 * interaction cross sections and X-ray model.
 * **Validates: Requirements 17.1, 17.4, 17.8, 33.1, 33.2, 23.1**
 */
import { expect } from "@open-wc/testing";
import { sendKeys, sendMouse } from "@web/test-runner-commands";
import { bindToolbar } from "#pages/sandbox/sandboxEventsToolbar.js";
import { bindSourcePalette } from "#pages/sandbox/sandboxFieldRadiationPalette.js";
import { ELECTRON_MODEL_WHY } from "#pages/sandbox/sandboxFieldRadiationElectron.js";
import * as src from "#pages/sandbox/sandboxFieldRadiationSource.js";
import {
  item,
  mount,
  record,
  settle,
  setup,
  unmount,
  wait,
} from "./appToolbarTestKit.js";

const CONTENT = '<div id="sourcePalette" data-tb-popover="source"></div>';
const WHY =
  "This scene has the subatomic layer off: turn it on in the Developer drawer";
const box = (/** @type {Element} */ e) => e.getBoundingClientRect();
let el, root;
const palette = () =>
  /** @type {HTMLElement} */ (root.querySelector("[data-tb-source]"));
const kinds = () => [...palette().querySelectorAll("[data-source-kind]")];
const stopBtn = () =>
  /** @type {HTMLElement} */ (palette().querySelector("[data-source-stop]"));
/** Tap the centre of `b` with the mouse. */
async function press(/** @type {Element} */ b) {
  const r = box(b);
  await sendMouse({ type: 'move', position: [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] }); // prettier-ignore
  await sendMouse({ type: "down" });
  await wait(30);
  await sendMouse({ type: "up" });
  await settle();
}

describe("app-toolbar Radiation context and source palette", () => {
  before(setup);
  beforeEach(async () => {
    src.clearSources(document);
    src.chooseSourceKind("alpha", document);
    ({ el, root } = await mount({ content: CONTENT }));
    expect(bindToolbar()).to.equal(true);
    bindSourcePalette(document);
    await settle();
  });
  afterEach(async () => {
    src.clearSources(document);
    await unmount();
  });

  it("draws the Radiation group after Build with Source and Geiger (Req 17.1)", async () => {
    const groups = [...root.querySelectorAll('.tb-tools > [role="group"]')];
    expect(groups.map((g) => g.getAttribute("aria-label")).join()).to.equal(
      "Explore,Push/pull,Build,Radiation",
    );
    const [photon, electron, source, geiger, spectrometer] = [
      item(root, "photon"),
      item(root, "electron"),
      item(root, "source"),
      item(root, "geiger"),
      item(root, "spectrometer"),
    ];
    for (const b of [photon, electron, source, geiger, spectrometer]) {
      expect(groups[3].contains(b)).to.equal(true);
      expect(Math.min(box(b).width, box(b).height)).to.be.at.least(44);
    }
    expect(groups[3].querySelector(".tb-ctx-cap")?.textContent).to.equal(
      "Radiation",
    );
    expect(photon.getAttribute("aria-label")).to.match(
      /^Photon source: choose a wavelength/,
    );
    expect(source.getAttribute("aria-label")).to.match(
      /^Radioactive source: pick α, β or γ/,
    );
    expect(electron.getAttribute("aria-label")).to.match(
      /^Electron gun: choose a kinetic energy/,
    );
    expect([
      photon.getAttribute("aria-controls"),
      electron.getAttribute("aria-controls"),
      source.getAttribute("aria-controls"),
      palette().id,
    ]).to.deep.equal([
      "toolbarSourcePalette",
      "toolbarSourcePalette",
      "toolbarSourcePalette",
      "toolbarSourcePalette",
    ]);
    expect(
      geiger.hasAttribute("aria-expanded"),
      "the counter opens no palette",
    ).to.equal(false);
    expect(spectrometer.getAttribute("aria-label")).to.match(
      /^Spectrometer: tap for the whole scene/,
    );
    source.click();
    await settle();
    expect([
      el.tool,
      source.getAttribute("aria-expanded"),
      palette().hidden,
    ]).to.deep.equal(["source", "true", false]);
    geiger.click();
    await settle();
    expect([el.tool, el.popover, palette().hidden]).to.deep.equal([
      "geiger",
      "",
      true,
    ]);
  });

  it("arms a kind, closes the palette, and hands focus back; stop removes every source", async () => {
    item(root, "photon").click();
    await settle();
    const wavelength = /** @type {HTMLInputElement} */ (
      palette().querySelector("[data-photon-wavelength]")
    );
    expect([el.tool, wavelength.value]).to.deep.equal(["photon", "589"]);
    wavelength.value = "656";
    wavelength.dispatchEvent(new Event("input", { bubbles: true }));
    expect(
      palette().querySelector("[data-photon-wavelength-output]")?.textContent,
    ).to.equal("656 nm");
    item(root, "electron").click();
    await settle();
    const energy = /** @type {HTMLInputElement} */ (
      palette().querySelector("[data-electron-energy]")
    );
    expect([el.tool, energy.value, Math.min(box(energy).width, box(energy).height)]).to.deep.equal(['electron', '100', 44]); // prettier-ignore
    energy.value = "150";
    energy.dispatchEvent(new Event("input", { bubbles: true }));
    expect(
      palette().querySelector("[data-electron-energy-output]")?.textContent,
    ).to.equal("150 keV");
    const electronMarker = palette().querySelector(
      '[data-electron-model-note] .illustrative-tag[role="note"]',
    );
    expect([
      electronMarker?.textContent,
      electronMarker?.getAttribute("title"),
    ]).to.deep.equal(["illustrative", ELECTRON_MODEL_WHY]);
    expect(electronMarker?.getAttribute("aria-label")).to.equal(
      `illustrative: ${ELECTRON_MODEL_WHY}`,
    );
    item(root, "source").click();
    await settle();
    const names = kinds().map((b) => b.getAttribute("aria-label"));
    expect(names[0]).to.equal(
      "Alpha source, 5.49 MeV, like ²⁴¹Am, 1 per second at 1×",
    );
    expect(names[1]).to.equal(
      "Beta minus source, up to 546 keV, like ⁹⁰Sr, 4 per second at 1×",
    );
    for (const b of [...kinds(), stopBtn()])
      expect(Math.min(box(b).width, box(b).height), b.getAttribute('aria-label')).to.be.at.least(44); // prettier-ignore
    expect(kinds().map((b) => b.getAttribute('aria-pressed'))).to.deep.equal(['true', ...Array(10).fill('false')]); // prettier-ignore
    expect(palette().querySelector('[role="note"]')?.textContent).to.match(
      /^Illustrative/,
    );
    expect(stopBtn().getAttribute("aria-disabled")).to.equal("true");
    /** @type {HTMLElement} */ (kinds()[0]).focus();
    await sendKeys({ press: "ArrowRight" });
    await sendKeys({ press: "Enter" });
    await settle();
    expect([src.armedSource().key, el.popover]).to.deep.equal(["beta-", ""]);
    expect(document.activeElement).to.equal(
      item(root, "source"),
      "focus back on Source",
    );
    src.placeSource({ x: 100, y: 100, z: 0 }, null, 0, document);
    src.placeSource({ x: 300, y: 100, z: 0 }, [1, 0, 0], 0, document);
    item(root, "source").click();
    await settle();
    expect([stopBtn().getAttribute('aria-disabled'), stopBtn().getAttribute('aria-label')]).to.deep.equal([null, 'Stop all sources (2 placed)']); // prettier-ignore
    stopBtn().click();
    await settle();
    expect([src.sources().length, palette().hidden]).to.deep.equal(
      [0, false],
      "it stays open",
    );
  });

  it("holds the Neutron_Source: thermal and Am-Be neutrons, 0.1–20 MeV protons, the barrier hint (task 3.32)", async () => {
    item(root, "source").click();
    await settle();
    const group = /** @type {HTMLElement} */ (
      palette().querySelector('[aria-label="Neutrons and protons"]')
    );
    const toggles = [...group.querySelectorAll("[data-source-kind]")];
    expect(toggles.map((b) => /** @type {HTMLElement} */ (b).dataset.sourceKind)).to.deep.equal(['n-thermal', 'n-ambe', 'p-0.1', 'p-1', 'p-5', 'p-10', 'p-20']); // prettier-ignore
    expect(toggles[0].getAttribute('aria-label')).to.equal('Thermal neutron source, a Maxwellian at the scene temperature, like a moderated source, 4 per second at 1×'); // prettier-ignore
    expect(toggles[6].getAttribute('aria-label')).to.equal('Proton beam, 20 MeV, like an accelerator, 2 per second at 1×'); // prettier-ignore
    for (const b of toggles)
      expect(Math.min(box(b).width, box(b).height)).to.be.at.least(44);
    // One tab stop per row: α in the decay row, the first nucleon here while α is armed.
    expect(toggles.map((b) => b.getAttribute("tabindex"))).to.deep.equal([
      "0",
      ...Array(6).fill("-1"),
    ]);
    const notes = [...palette().querySelectorAll('[role="note"]')].map(
      (n) => n.textContent,
    );
    expect(notes[1]).to.match(
      /^Protons fuse only above the Coulomb barrier \(¹²⁷I: 10\.55 MeV/,
    );
    expect(notes[2]).to.match(
      /^Illustrative: the thermal spectrum is a Maxwellian/,
    );
    // A tap arms the 20 MeV beam and closes the palette, as any kind.
    await press(toggles[6]);
    expect([src.armedSource().key, src.armedSource().mode, el.popover]).to.deep.equal(['p-20', 'p 20 MeV', '']); // prettier-ignore
    item(root, "source").click();
    await settle();
    const again = [...palette().querySelectorAll("[data-source-kind]")];
    expect(
      again.map((b) => b.getAttribute("aria-pressed")).indexOf("true"),
    ).to.equal(10);
    expect(
      again[0].getAttribute("tabindex"),
      "the decay row keeps a tab stop",
    ).to.equal("0");
    // The palette stays inside the viewport and scrolls when it must.
    const p = box(palette());
    expect(p.bottom).to.be.at.most(innerHeight);
    expect(getComputedStyle(palette()).overflowY).to.equal("auto");
  });

  it("is disabled with the reason while the layer is off; a tap selects nothing and explains", async function () {
    this.timeout(4000);
    const tip = el.querySelector("[data-tb-tip]");
    item(root, "hand").click(); // the page Trap tool is shared: start away from the Radiation Tools
    await settle();
    const changes = record(el, "toolchange");
    el.radiationWhy = WHY;
    await settle();
    for (const key of [
      "photon",
      "electron",
      "source",
      "geiger",
      "spectrometer",
    ]) {
      const b = item(root, key);
      const name = b.getAttribute("aria-label");
      expect([b.getAttribute('aria-disabled'), name.endsWith(`, unavailable. ${WHY}`)]).to.deep.equal(['true', true]); // prettier-ignore
      expect(b.getAttribute("title")).to.equal(name);
      await press(b);
      expect([el.tool !== key, changes, tip.hidden, tip.textContent]).to.deep.equal([true, [], false, name]); // prettier-ignore
      tip.hidden = true;
    }
    expect(item(root, 'place').hasAttribute('aria-disabled'), 'only the Radiation Tools').to.equal(false); // prettier-ignore
    el.radiationWhy = "";
    await settle();
    item(root, "geiger").click();
    await settle();
    expect(el.tool).to.equal("geiger");
  });
});
