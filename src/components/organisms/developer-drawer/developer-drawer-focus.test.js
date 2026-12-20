/**
 * Browser tests for where focus returns when the Developer_Drawer closes (task 31.1 fix; Req
 * 15.4, 17.2). At 768 px the Toolbar's developer button sits in the closed Toolbar_Overflow, so
 * Escape and the close button return focus to the More button instead of the hidden opener;
 * with no More button rendered, focus goes to the Toolbar row; with the opener on the row
 * (1600 px, 1440 px until the Radiation_Analysis toggle of subatomic task 13.17), focus
 * returns to the opener as before.
 */
import { expect } from "@open-wc/testing";
import { sendKeys } from "@web/test-runner-commands";
import { bindToolbar } from "#pages/sandbox/sandboxEventsToolbar.js";
import {
  item,
  mountAt,
  settle,
  setup,
  unmount,
} from "../app-toolbar/appToolbarTestKit.js";
import { focusTarget } from "./developerDrawerFocus.js";
import "./developer-drawer.js";

const ID = "ddFocus";
/** @type {HTMLElement | null} */
let layer = null;

/** A drawer and a toolbar of `width` px that names it, bound as the page does. @param {number} width */
async function mountBoth(width) {
  layer = document.createElement("div");
  layer.style.cssText = `position:fixed;inset:0 auto auto 0;width:${width}px;height:700px`;
  layer.innerHTML = `<developer-drawer id="${ID}"></developer-drawer>`;
  document.body.append(layer);
  const { el, root } = await mountAt(width, { attrs: `drawer="${ID}"` }, 1024);
  expect(bindToolbar()).to.equal(true);
  await settle();
  const drawer = /** @type {any} */ (layer.firstElementChild);
  return {
    drawer,
    tb: el,
    root,
    dev: item(root, "developer"),
    panel: drawer.querySelector("[data-dd-root]"),
  };
}

/** Open the drawer from the developer button, through the More menu when it is there. */
async function openFrom(/** @type {any} */ m) {
  const more = /** @type {HTMLElement | null} */ (
    m.root.querySelector("[data-tb-more-btn]")
  );
  if (m.tb.overflow.split(" ").includes("developer")) {
    more?.click();
    await settle();
  }
  m.dev.click();
  await settle();
  expect(
    [m.drawer.open, document.activeElement],
    "open, focus in the drawer",
  ).to.deep.equal([true, m.panel]);
  return more;
}

describe("developer-drawer: focus on close", () => {
  before(async () => {
    await setup();
    const link = Object.assign(document.createElement("link"), {
      rel: "stylesheet",
    });
    link.href = new URL("./developer-drawer.css", import.meta.url).href;
    document.head.append(link);
    await new Promise((r) => (link.onload = r));
  });
  beforeEach(() => localStorage.removeItem("ui.drawer"));
  afterEach(async () => {
    layer?.remove();
    layer = null;
    localStorage.removeItem("ui.drawer");
    await unmount();
  });

  it("returns focus to the More button when the developer button is in the overflow", async () => {
    const m = await mountBoth(768);
    expect(
      m.tb.overflow.split(" "),
      "the developer button is in the More menu",
    ).to.include("developer");
    const more = await openFrom(m);
    expect(m.dev.getClientRects().length, "the opener is hidden").to.equal(0);
    await sendKeys({ press: "Escape" });
    await settle();
    expect([m.drawer.open, document.activeElement === more]).to.deep.equal([
      false,
      true,
    ]);
    await openFrom(m);
    m.panel.querySelector("[data-dd-close]").focus();
    await sendKeys({ press: "Enter" });
    await settle();
    expect(
      [m.drawer.open, document.activeElement === more],
      "the close button",
    ).to.deep.equal([false, true]);
  });

  it("falls back to the Toolbar row when no More button is rendered, and keeps a shown opener", async () => {
    const m = await mountBoth(768);
    const more = /** @type {HTMLElement} */ (
      m.root.querySelector("[data-tb-more-btn]")
    );
    more.style.display = "none";
    const target = focusTarget(m.dev);
    expect(target?.closest('[role="toolbar"]'), "a control of the row").to
      .exist;
    expect(target?.getClientRects().length).to.be.above(0);
    expect(focusTarget(null)).to.equal(null);
    more.style.display = "";
    layer?.remove();
    await unmount();
    const wide = await mountBoth(1800);
    expect(wide.tb.overflow.split(" ")).to.not.include("developer");
    await openFrom(wide);
    await sendKeys({ press: "Escape" });
    await settle();
    expect(document.activeElement, "the opener on the row").to.equal(wide.dev);
  });
});
