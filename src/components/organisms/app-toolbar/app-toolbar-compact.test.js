/**
 * Browser tests for the compact <app-toolbar> on a narrow viewport (a
 * portrait tablet): the Default_Tools, the Slingshot Tool included, stay one
 * row of 44 px buttons inside the mount with no sideways scroll (the
 * Toolbar_Overflow takes what does not fit), the active-tool label stays in
 * the accessibility tree, a 1600 px viewport keeps the full bar with no
 * overflow, a 1280 px one moves only the six least-used controls (since
 * Erase and Undo, task 30.2, less the retired Spawn item, task 34.1, plus
 * the Radiation group, subatomic tasks 3.13 and 3.28), and a 1024 px one only the
 * twelve least-used controls (Req 2.1, 4.5, 17.1, 17.5, 29.1, 29.3).
 */
import { expect } from "@open-wc/testing";
import { TOOLBAR_BUTTONS as ALL_BUTTONS } from "#utils/toolbarItems.js";
import { keysIn, mountAt, setup, unmount } from "./appToolbarTestKit.js";

/** The buttons drawn while no panel is closed: all but the Panels_Menu item (task 29.3). */
const TOOLBAR_BUTTONS = ALL_BUTTONS.filter((b) => b.key !== "panes");

const box = (el) => el.getBoundingClientRect();
const shown = (el) => box(el).width > 1 && box(el).height > 1;

describe("app-toolbar on a narrow viewport", () => {
  before(setup);
  afterEach(unmount);

  it("keeps one row of 44 px buttons inside a 768 px mount, with no sideways scroll", async () => {
    const { root } = await mountAt(768);
    const r = box(root);
    expect(
      r.width,
      "bar width (the narrow bar may come within 4 px of the edges)",
    ).to.be.at.most(768 - 8);
    expect(r.height, "one 44 px row plus padding and border").to.be.at.most(52);
    expect(r.left >= 0 && r.right <= 768, "inside the mount").to.equal(true);
    const bar = root.querySelector(".tb-bar");
    const tools = root.querySelector(".tb-tools");
    expect(bar.scrollWidth, "the row fits the bar").to.be.at.most(
      bar.clientWidth,
    );
    expect(
      getComputedStyle(tools).overflowX,
      "the row does not scroll",
    ).to.equal("visible");
    const btns = [...root.querySelectorAll(".tb-bar button")];
    expect(
      btns.at(-1).hasAttribute("data-tb-more-btn"),
      "ends in the more button",
    ).to.equal(true);
    expect(
      btns.length - 2 + keysIn(root.querySelector("[data-tb-more]")).length,
    ).to.equal(TOOLBAR_BUTTONS.length);
    const top = box(btns[0]).top;
    for (const b of btns) {
      const br = box(b);
      expect(
        Math.min(br.width, br.height),
        b.getAttribute("aria-label"),
      ).to.be.at.least(44);
      expect(
        br.top,
        `${b.getAttribute("aria-label")} on the first row`,
      ).to.equal(top);
      expect(
        br.right,
        `${b.getAttribute("aria-label")} inside the bar`,
      ).to.be.at.most(r.right);
    }
  });

  it("keeps the active Tool for assistive tech, not on screen, and the Slingshot Tool on screen", async () => {
    const { root } = await mountAt(768);
    const status = root.querySelector("[data-tb-status]");
    expect(status.getAttribute("role")).to.equal("status");
    expect(status.textContent).to.contain("Optical tweezer");
    expect(shown(status), "label hidden visually").to.equal(false);
    expect(
      root
        .querySelector('[data-toolbar-item="tweezer"]')
        .getAttribute("aria-pressed"),
    ).to.equal("true");
    const sling = root.querySelector('[data-toolbar-item="slingshot"]');
    expect([sling.tagName, sling.getAttribute("aria-pressed")]).to.deep.equal([
      "BUTTON",
      "false",
    ]);
    expect(
      shown(sling.querySelector("app-icon .icon")),
      "Slingshot icon on screen",
    ).to.equal(true);
  });

  it("shows the full bar with its labels and no overflow on an 1800 px viewport", async () => {
    const { el, root } = await mountAt(1800, undefined, 900);
    expect(box(root).height).to.be.at.most(52);
    expect(shown(root.querySelector("[data-tb-status]"))).to.equal(true);
    expect([
      el.overflow,
      root.querySelector("[data-tb-more-btn]"),
    ]).to.deep.equal(["", null]);
    expect(keysIn(root.querySelector(".tb-tools"))).to.deep.equal(
      TOOLBAR_BUTTONS.map((b) => b.key),
    );
  });

  it("moves only the seven least-used controls into the overflow on a 1280 px viewport (tasks 30.2, 34.1, 3.13, 3.28, 13.17)", async () => {
    // The Place_Tool's button and the Build group's separator took the 1280 px row past its room
    // (Labels and Autohide moved, task 30.1); Erase and Undo (task 30.2) moved the drawer and
    // clouds; the retired Spawn item's room (task 34.1) brings clouds back; the Radiation group
    // (subatomic task 3.13) moves clouds and the Hide_All_Toggle; its Cloud_Chamber_View toggle
    // (task 3.28) the Fullscreen_Toggle; its Radiation_Analysis toggle (task 13.17) Audio.
    const { el, root } = await mountAt(1280, undefined, 800);
    expect(box(root).height).to.be.at.most(52);
    expect(el.overflow).to.equal(
      "spark reset clear audio developer clouds panels fullscreen labels autohide",
    );
  });

  it("keeps its labels on a 1024 px viewport with only the twelve least-used controls in the overflow", async () => {
    // The 1024 px bar was 1 px from full before the Cloud_Mode button (task 21.5): 1015 of 1016 px.
    // Task 29.1 added Explore, Fit_View, and the Labels toggle (the first to overflow); the
    // Brand_Button (task 29.2) moved the Fullscreen_Toggle and audio out too; the Place_Tool
    // (task 30.1), Clear; Erase and Undo (task 30.2), Reset; the Radiation group (subatomic task
    // 3.13), Cool and Spark; its Cloud_Chamber_View toggle (task 3.28), Heat.
    const over = [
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
    const { el, root } = await mountAt(1024);
    expect(box(root).height).to.be.at.most(52);
    expect(shown(root.querySelector("[data-tb-status]"))).to.equal(true);
    expect(el.overflow).to.equal(over.join(" "));
    expect(keysIn(root.querySelector(".tb-tools"))).to.deep.equal(
      TOOLBAR_BUTTONS.map((b) => b.key).filter((k) => !over.includes(k)),
    );
  });
});
