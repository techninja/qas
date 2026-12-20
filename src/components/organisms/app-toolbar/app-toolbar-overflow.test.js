/**
 * Browser tests for the Toolbar_Overflow (task 19.19; Req 2.1, 29): at a
 * 768 px mount the bar stays one row inside the mount with the least-used
 * controls behind a trailing more button and the Interaction_Context groups
 * whole (task 29.1); at 390 px (a phone) pause and the Tools but the
 * Optical_Tweezer and the AFM_Tip stay on the row, the Place_Tool and the
 * Erase_Tool included (tasks 30.1, 30.2), and every other control, Undo
 * included, is reachable through the overflow; the more button
 * and the overflowed controls keep 44 px targets, accessible names, and
 * their labels; a wider mount brings the controls back as the same
 * elements. Plus `overflowKeys` on fixed row metrics.
 */
import { expect } from "@open-wc/testing";
import { TOOLBAR_BUTTONS } from "#utils/toolbarItems.js";
import { MORE_ID, overflowKeys } from "./appToolbarOverflow.js";
import {
  keysIn,
  mountAt,
  record,
  setWidth,
  settle,
  setup,
  unmount,
} from "./appToolbarTestKit.js";

/** The buttons drawn while no panel is closed: all but the Panels_Menu item (task 29.3). */
const BUTTONS = TOOLBAR_BUTTONS.filter((b) => b.key !== "panes");
const ALL = BUTTONS.map((b) => b.key);
/** The pinned controls: pause and the Tools but the tweezer and the AFM_Tip (design § 22, §30). */
const PINNED = ["explore", "hand", "slingshot", "place", "erase", "pause"];
/** Every Tool, the context controls (Fit_View, Undo), and pause: a row before any of them moves. */
const TOOLS_ROW = [
  ...["explore", "fit", "tweezer", "afm", "hand", "slingshot"],
  ...[
    "place",
    "erase",
    "undo",
    "photon",
    "electron",
    "source",
    "geiger",
    "spectrometer",
    "chamber",
    "analysis",
    "pause",
  ],
];
/**
 * A phone row: Fit_View, a context control, moves after every other control (task 29.1),
 * then the Optical_Tweezer and the AFM_Tip, then Undo, so the Build group's Place and Erase
 * Tools stay on the row (tasks 30.1, 30.2).
 */
const PHONE_ROW = ["explore", "hand", "slingshot", "place", "erase", "pause"];
/**
 * The overflow of a 768 px mount: the Cloud_Mode button (task 21.5), since the Explore
 * context and the Labels toggle (task 29.1) audio and the Fullscreen_Toggle too, since
 * the Brand_Button (task 29.2) Clear, since the Place_Tool (task 30.1) Reset, and since
 * Erase and Undo (task 30.2) Spark; Cool, which Erase and Undo also moved, is back on the
 * row since the Spawn item went (task 34.1); the Radiation group's two Tools (subatomic task
 * 3.13) move Heat and Cool, its Cloud_Chamber_View toggle (task 3.28) Lab, and its
 * Radiation_Analysis toggle (task 13.17) Step.
 */
const OVER_768 = [
  "spectrometer",
  "chamber",
  "analysis",
  "lab",
  "hot",
  "cold",
  "spark",
  "reset",
  "clear",
  "audio",
  "step",
  "developer",
  "clouds",
  "panels",
  "fullscreen",
  "labels",
  "autohide",
];
const box = (el) => el.getBoundingClientRect();
/** The row's keys, the popover's keys, the more button, and the popover. @param {Element} root */
const parts = (root) => ({
  row: keysIn(root.querySelector(".tb-tools")),
  over: keysIn(root.querySelector("[data-tb-more]")),
  more: /** @type {HTMLElement} */ (root.querySelector("[data-tb-more-btn]")),
  pop: /** @type {HTMLElement} */ (root.querySelector("[data-tb-more]")),
});

describe("app-toolbar overflow", () => {
  before(setup);
  afterEach(unmount);

  it("overflowKeys moves the fewest least-used controls, then Fit_View, then the tweezer and the AFM tip", () => {
    const m = { base: 48, unit: 44, gap: 0, sep: 0 };
    const at = (avail, items = BUTTONS) => overflowKeys(items, { ...m, avail });
    expect(at(48 + 44 * ALL.length), "everything fits").to.deep.equal([]);
    expect(at(760)).to.deep.equal(OVER_768);
    // Room for every Tool, Fit_View, Undo, pause, and the more button: step goes, Fit_View stays.
    const keys = ['step', 'analysis', 'chamber', 'spectrometer', 'geiger', 'photon', 'electron', 'source', 'brand', 'fit', 'tweezer', 'afm', 'undo']; // prettier-ignore
    const moved = (n) =>
      keys.map((k) => at(48 + 44 * n).includes(k)).filter(Boolean).length;
    const n = TOOLS_ROW.length + 2;
    expect(moved(n), "the context groups stay whole").to.equal(1);
    expect(
      moved(n - 1),
      "then the Radiation_Analysis toggle (subatomic task 13.17)",
    ).to.equal(2);
    expect(
      moved(n - 2),
      "then the Cloud_Chamber_View toggle (subatomic task 3.28)",
    ).to.equal(3);
    expect(
      moved(n - 3),
      "then the Spectrometer (subatomic task 5.10)",
    ).to.equal(4);
    expect(
      moved(n - 4),
      "then the Geiger_Counter (subatomic task 3.13)",
    ).to.equal(5);
    expect(moved(n - 5), "then the Photon_Source").to.equal(6);
    expect(moved(n - 6), "then the Electron_Gun").to.equal(7);
    expect(
      moved(n - 7),
      "then the Radioactive_Source: the Radiation group goes whole",
    ).to.equal(8);
    expect(moved(n - 8), "then the Brand_Button").to.equal(9);
    expect(moved(n - 9), "then Fit_View goes").to.equal(10);
    expect(moved(n - 10), "then the tweezer (task 30.1)").to.equal(11);
    expect(moved(n - 11), "then the AFM tip").to.equal(12);
    expect(
      moved(n - 12),
      "then Undo, the last Build control (task 30.2)",
    ).to.equal(13);
    expect(at(382)).to.deep.equal(ALL.filter((k) => !PHONE_ROW.includes(k)));
    expect(at(100), "pinned controls stay").to.deep.equal(
      ALL.filter((k) => !PINNED.includes(k)),
    );
    const extra = [...BUTTONS, { key: "newcomer", kind: "action" }];
    expect(
      at(48 + 44 * ALL.length, extra),
      "an unranked control moves first",
    ).to.deep.equal(["labels", "newcomer"]);
  });

  it("keeps a 768 px bar one row inside the mount with the rest behind the more button", async () => {
    const { el, root } = await mountAt(768);
    const actions = record(el, "toolbar-action");
    const { row, over, more, pop } = parts(root);
    const r = box(root);
    expect([
      r.width <= 760,
      r.height <= 52,
      r.left >= 0 && r.right <= 768,
    ]).to.deep.equal([true, true, true]);
    expect(over).to.deep.equal(OVER_768);
    const lead = [
      "brand",
      ...TOOLS_ROW.filter((k) => k !== "pause" && !OVER_768.includes(k)),
    ];
    expect(
      row.slice(0, lead.length),
      "the Brand_Button and whole context groups lead",
    ).to.deep.equal(lead);
    expect(
      [...row, ...over].sort(),
      "every control is on the row or in the overflow",
    ).to.deep.equal([...ALL].sort());
    expect(more.getAttribute("aria-label")).to.equal("More tools");
    expect([more.getAttribute("aria-controls"), pop.id]).to.deep.equal([
      MORE_ID,
      MORE_ID,
    ]);
    expect([more.getAttribute("aria-expanded"), pop.hidden]).to.deep.equal([
      "false",
      true,
    ]);
    expect(Math.min(box(more).width, box(more).height)).to.be.at.least(44);
    more.click();
    await settle();
    expect([more.getAttribute("aria-expanded"), pop.hidden]).to.deep.equal([
      "true",
      false,
    ]);
    expect(box(root).height, "the popover leaves the bar one row").to.equal(
      r.height,
    );
    for (const b of pop.querySelectorAll("button")) {
      const br = box(b);
      const name = b.getAttribute("aria-label");
      expect(name, b.outerHTML).to.match(/\S/);
      expect(Math.min(br.width, br.height), name).to.be.at.least(44);
      expect(
        br.left >= 0 && br.right <= 768,
        `${name} inside the mount`,
      ).to.equal(true);
      expect(
        box(b.querySelector(".tb-text")).width,
        `${name} label shown`,
      ).to.be.above(0);
    }
    pop.querySelector('[data-toolbar-item="developer"]').click();
    expect(actions).to.deep.equal([{ action: "developer" }]);
    await settle();
    expect(
      [el.popover, pop.hidden],
      "choosing it closed the overflow (Req 38.7)",
    ).to.deep.equal(["", true]);
  });

  it("keeps Place, Erase, the other Tools but the tweezer and AFM tip, and pause on a phone row; the rest reachable", async () => {
    const { el, root } = await mountAt(390, undefined, 844);
    const { row, over, more, pop } = parts(root);
    expect(row).to.deep.equal(PHONE_ROW);
    expect(over).to.deep.equal(ALL.filter((k) => !PHONE_ROW.includes(k)));
    const r = box(root);
    expect(
      r.width <= 382 && r.left >= 0 && r.right <= 390,
      `bar ${r.left}..${r.right}`,
    ).to.equal(true);
    more.click();
    await settle();
    const p = box(pop);
    expect(
      p.left >= 0 && p.right <= 390,
      `popover ${p.left}..${p.right}`,
    ).to.equal(true);
    expect(p.bottom, "the whole list fits under the bar").to.be.at.most(844);
    pop.querySelector('[data-toolbar-item="brand"]').click();
    await settle();
    expect(
      [el.popover, pop.hidden, document.activeElement === more],
      "the Brand_Button opens its About_Sheet, focus on the more button",
    ).to.deep.equal(["brand", true, true]);
  });

  it("brings the controls back as the same elements when the mount widens", async () => {
    const { el, root } = await mountAt(390, undefined, 844);
    const lab = root.querySelector('[data-toolbar-item="lab"]');
    expect(parts(root).pop.contains(lab)).to.equal(true);
    // 1800 px: the whole row including the Spectrometer fits.
    await setWidth(el, 1800, 900);
    expect([el.overflow, parts(root).more]).to.deep.equal(["", null]);
    expect(parts(root).row).to.deep.equal(ALL);
    expect(
      root.querySelector('[data-tb-slot="lab"] > [data-toolbar-item="lab"]'),
    ).to.equal(lab);
    el.popover = "more";
    await setWidth(el, 768);
    expect(parts(root).over).to.deep.equal(OVER_768);
    await setWidth(el, 1800, 900);
    expect(el.popover, "an emptied overflow closes").to.equal("");
  });
});
