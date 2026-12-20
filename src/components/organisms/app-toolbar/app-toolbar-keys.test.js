/**
 * Browser tests for <app-toolbar> keyboard operation (task 9.2, Req 17.2):
 * the tools are one roving tab stop moved by the arrow keys, Home, and End
 * (the Slingshot Tool included, wrapping at the ends), and Enter and Space
 * activate the focused control, including Tool selection (Req 4.3); at
 * 768 px the more button is a roving stop that opens the Toolbar_Overflow
 * with its own arrow-key stop, and choosing an item closes it with focus
 * back on the button (Req 29.5, 38.7).
 */
import { expect } from "@open-wc/testing";
import { sendKeys } from "@web/test-runner-commands";
import { TOOLBAR_BUTTONS } from "#utils/toolbarItems.js";
import {
  item,
  mount,
  mountAt,
  record,
  settle,
  setup,
  unmount,
} from "./appToolbarTestKit.js";

const FIRST = TOOLBAR_BUTTONS[0].key;
const LAST = TOOLBAR_BUTTONS.at(-1).key;

describe("app-toolbar keyboard", () => {
  before(setup);
  afterEach(unmount);

  /** @param {Element} root */
  const tabStops = (root) =>
    [
      ...root.querySelectorAll("[data-toolbar-item], [data-tb-more-btn]"),
    ].filter((b) => b.getAttribute("tabindex") === "0");
  const focused = () =>
    /** @type {HTMLElement} */ (document.activeElement)?.dataset?.toolbarItem;

  it("keeps one tab stop and moves it with the arrow keys, Home, and End", async () => {
    // 1800 px: the whole row, including every Radiation instrument, fits with no overflow.
    const { root } = await mountAt(1800, undefined, 900);
    expect(tabStops(root).map((b) => b.dataset.toolbarItem)).to.deep.equal([
      FIRST,
    ]);
    expect(FIRST, "the Brand_Button leads (task 29.2)").to.equal("brand");
    item(root, FIRST).focus();
    await sendKeys({ press: "ArrowRight" });
    expect(focused(), "then the Explore context (task 29.1)").to.equal(
      "explore",
    );
    await sendKeys({ press: "ArrowRight" });
    expect(focused(), "Fit_View, in the Explore group").to.equal("fit");
    await sendKeys({ press: "ArrowRight" });
    expect(focused(), "into the Push/pull group").to.equal("tweezer");
    await sendKeys({ press: "ArrowRight" });
    expect(focused()).to.equal("afm");
    await sendKeys({ press: "ArrowRight" });
    expect(focused(), "the Force_Hand is a Tool stop").to.equal("hand");
    await sendKeys({ press: "ArrowRight" });
    expect(focused(), "the Slingshot is a Tool stop").to.equal("slingshot");
    await sendKeys({ press: "ArrowRight" });
    expect(
      focused(),
      "into the Build group: the Place_Tool (task 30.1)",
    ).to.equal("place");
    await sendKeys({ press: "ArrowRight" });
    expect(focused(), "the Erase_Tool (task 30.2)").to.equal("erase");
    await sendKeys({ press: "ArrowRight" });
    expect(
      focused(),
      "Undo, a stop while disabled too (aria-disabled)",
    ).to.equal("undo");
    await sendKeys({ press: "ArrowRight" });
    expect(focused(), "into the Radiation group: Photon_Source").to.equal(
      "photon",
    );
    await sendKeys({ press: "ArrowRight" });
    expect(focused(), "the Electron_Gun").to.equal("electron");
    await sendKeys({ press: "ArrowRight" });
    expect(focused(), "the Radioactive_Source").to.equal("source");
    await sendKeys({ press: "ArrowRight" });
    expect(focused()).to.equal("geiger");
    await sendKeys({ press: "ArrowRight" });
    expect(focused(), "the Spectrometer (subatomic task 5.10)").to.equal(
      "spectrometer",
    );
    await sendKeys({ press: "ArrowRight" });
    expect(focused(), "the Cloud_Chamber_View toggle (task 3.28)").to.equal(
      "chamber",
    );
    await sendKeys({ press: "ArrowRight" });
    expect(focused(), "the Radiation_Analysis toggle (task 13.17)").to.equal(
      "analysis",
    );
    await sendKeys({ press: "ArrowRight" });
    expect(focused()).to.equal("lab");
    await sendKeys({ press: "End" });
    expect(focused()).to.equal(LAST);
    await sendKeys({ press: "ArrowRight" });
    expect(focused(), "wraps to the first").to.equal(FIRST);
    await sendKeys({ press: "ArrowLeft" });
    expect(focused(), "wraps to the last").to.equal(LAST);
    await sendKeys({ press: "Home" });
    expect(focused()).to.equal(FIRST);
    await sendKeys({ press: "ArrowDown" });
    await settle();
    expect(
      tabStops(root).map((b) => b.dataset.toolbarItem),
      "tabindex follows focus",
    ).to.deep.equal(["explore"]);
  });

  it("selects a Tool with Enter and runs actions with Enter and Space", async () => {
    const { el, root, trapTool } = await mountAt(1800, undefined, 900);
    const actions = record(el, "toolbar-action");
    item(root, "afm").focus();
    await sendKeys({ press: "Enter" });
    await settle();
    expect(trapTool.tool().id).to.equal("afm");
    expect(item(root, "afm").getAttribute("aria-pressed")).to.equal("true");
    item(root, "tweezer").focus();
    await sendKeys({ press: "Space" });
    await settle();
    expect(trapTool.tool().id).to.equal("tweezer");
    item(root, "reset").focus();
    await sendKeys({ press: "Enter" });
    // Clear, not Audio: the Radiation_Analysis toggle (task 13.17) moved Audio into the 1280 px overflow.
    item(root, "clear").focus();
    await sendKeys({ press: "Space" });
    expect(actions).to.deep.equal([{ action: "reset" }, { action: "clear" }]);
  });

  it("opens a popover (the About_Sheet) from the keyboard and closes it with Escape", async () => {
    const { root } = await mount({
      content:
        '<div data-tb-popover="brand"><button type="button" class="el">x</button></div>',
    });
    const brand = item(root, "brand");
    brand.focus();
    await sendKeys({ press: "Enter" });
    await settle();
    const pop = root.querySelector("[data-tb-about]");
    expect(pop.hidden).to.equal(false);
    await sendKeys({ press: "Tab" }); // the sheet's close button
    await sendKeys({ press: "Tab" });
    expect(document.activeElement, "Tab reaches the popover controls").to.equal(
      pop.querySelector(".el"),
    );
    await sendKeys({ press: "Escape" });
    await settle();
    expect([pop.hidden, document.activeElement]).to.deep.equal([true, brand]);
  });

  it("reaches the Toolbar_Overflow by the arrow keys and runs its controls from the keyboard", async () => {
    const { el, root } = await mountAt(768);
    const actions = record(el, "toolbar-action");
    const more = root.querySelector("[data-tb-more-btn]");
    const pop = root.querySelector("[data-tb-more]");
    item(root, FIRST).focus();
    await sendKeys({ press: "End" });
    expect(document.activeElement, "End reaches the more button").to.equal(
      more,
    );
    await sendKeys({ press: "Enter" });
    await settle();
    // Radiation analysis controls lead the overflow at this tablet width.
    expect([
      pop.hidden,
      more.getAttribute("aria-expanded"),
      focused(),
    ]).to.deep.equal([false, "true", "spectrometer"]);
    await sendKeys({ press: "ArrowDown" });
    expect(focused()).to.equal("chamber");
    await sendKeys({ press: "ArrowDown" });
    expect(focused()).to.equal("analysis");
    await sendKeys({ press: "ArrowDown" });
    expect(focused()).to.equal("lab");
    await sendKeys({ press: "ArrowDown" });
    expect(focused()).to.equal("hot");
    await sendKeys({ press: "ArrowDown" });
    expect(focused()).to.equal("cold");
    await sendKeys({ press: "ArrowDown" });
    expect(focused()).to.equal("spark");
    await sendKeys({ press: "ArrowDown" });
    expect(focused()).to.equal("reset");
    await sendKeys({ press: "ArrowDown" });
    expect(focused()).to.equal("clear");
    await sendKeys({ press: "ArrowDown" });
    expect(focused()).to.equal("audio");
    await sendKeys({ press: "ArrowDown" });
    expect(focused(), 'Step, which the Radiation_Analysis toggle (task 13.17) moved').to.equal('step'); // prettier-ignore
    await sendKeys({ press: "ArrowDown" });
    expect(focused()).to.equal("developer");
    await sendKeys({ press: "ArrowDown" });
    expect(
      focused(),
      "the Cloud_Mode button, after the drawer (task 21.5)",
    ).to.equal("clouds");
    await sendKeys({ press: "End" });
    expect(focused()).to.equal("autohide");
    await sendKeys({ press: "ArrowDown" });
    expect(focused(), "wraps inside the popover").to.equal("spectrometer");
    for (let i = 0; i < 11; i++) await sendKeys({ press: "ArrowDown" });
    await sendKeys({ press: "Enter" });
    await settle();
    expect(actions).to.deep.equal([{ action: "developer" }]);
    // Choosing it closed the overflow and left focus on the more button (Req 38.7).
    expect([pop.hidden, more.getAttribute("aria-expanded")]).to.deep.equal([
      true,
      "false",
    ]);
    expect(document.activeElement, "focus back on the more button").to.equal(
      more,
    );
    expect(
      tabStops(root).map((b) => b.dataset.toolbarItem ?? "more"),
      "the row stop is the more button",
    ).to.deep.equal(["more", "spectrometer"]);
    await sendKeys({ press: "Escape" });
    await settle();
    expect([pop.hidden, document.activeElement]).to.deep.equal([true, more]);
  });
});
