/**
 * Long-press tooltips and the Toolbar_Overflow menu (task 29.1): a press held
 * past `TIP_MS` on a Toolbar button shows its tooltip and the release does
 * not activate it, while a tap activates; a press that moves is no long
 * press; keyboard activation is never suppressed; the "more" menu lists each
 * item's label beside its icon; and choosing an item of any kind from the
 * overflow closes the menu with focus on the more button (the checkpoint 27
 * bug), while a disabled item leaves it open.
 * **Validates: Requirements 38.3, 38.4, 38.5, 38.7, 38.8**
 */
import { expect } from "@open-wc/testing";
import { sendKeys, sendMouse } from "@web/test-runner-commands";
import { TIP_MS } from "./appToolbarTip.js";
import {
  item,
  mount,
  mountAt,
  record,
  settle,
  setup,
  unmount,
  wait,
} from "./appToolbarTestKit.js";

const box = (/** @type {Element} */ el) => el.getBoundingClientRect();
/** Press `el` with the mouse for `ms`, optionally moving `dx` px while held. */
async function press(el, ms, dx = 0) {
  const r = box(el);
  const [x, y] = [
    Math.round(r.x + r.width / 2),
    Math.round(r.y + r.height / 2),
  ];
  await sendMouse({ type: "move", position: [x, y] });
  await sendMouse({ type: "down" });
  if (dx) await sendMouse({ type: "move", position: [x + dx, y] });
  await wait(ms);
  await sendMouse({ type: "up" });
  await settle();
}

describe("app-toolbar long-press tooltips and the more menu", () => {
  before(setup);
  afterEach(unmount);

  it("a long press shows the tooltip without activating; a tap activates", async () => {
    const { el, root, trapTool } = await mount();
    const tip = el.querySelector("[data-tb-tip]");
    const actions = record(el, "toolbar-action");
    expect([tip.getAttribute("role"), tip.hidden]).to.deep.equal([
      "tooltip",
      true,
    ]);
    const hot = item(root, "hot");
    await press(hot, TIP_MS + 150);
    expect([actions, tip.hidden, tip.textContent]).to.deep.equal([
      [],
      false,
      "Heat the bath",
    ]);
    const [t, b] = [box(tip), box(hot)];
    expect(t.top, "under its button").to.be.at.least(b.bottom);
    expect(
      Math.abs(t.left + t.width / 2 - (b.left + b.width / 2)),
      "centred on it",
    ).to.be.below(2);
    await press(item(root, "afm"), TIP_MS + 150);
    expect(trapTool.tool().id, "a long press selects no Tool").to.equal(
      "tweezer",
    );
    expect(tip.textContent).to.equal(
      "AFM tip: strong grab that can break bonds",
    );
    await press(hot, 30);
    expect(
      [actions, tip.hidden],
      "a tap activates; the tooltip went",
    ).to.deep.equal([[{ action: "hot" }], true]);
    await press(item(root, "afm"), 30);
    expect(trapTool.tool().id).to.equal("afm");
  });

  it("a press that moves is no long press; keyboard activation is never suppressed", async () => {
    const { el, root } = await mountAt(1800);
    const tip = el.querySelector("[data-tb-tip]");
    const actions = record(el, "toolbar-action");
    const spark = item(root, "spark");
    await press(spark, TIP_MS + 150, 30);
    expect(
      [tip.hidden, actions],
      "moved first: no tooltip, no click",
    ).to.deep.equal([true, []]);
    // A long press released off its button sends no click, so nothing consumes the suppression...
    const [x, y] = [
      Math.round(box(spark).x + 20),
      Math.round(box(spark).y + 20),
    ];
    await sendMouse({ type: "move", position: [x, y] });
    await sendMouse({ type: "down" });
    await wait(TIP_MS + 150);
    expect(tip.hidden, "the tooltip shows while held").to.equal(false);
    await sendMouse({ type: "move", position: [x, y + 300] });
    await sendMouse({ type: "up" });
    await settle();
    // ...and still the keyboard activates the button.
    spark.focus();
    await sendKeys({ press: "Enter" });
    expect(actions).to.deep.equal([{ action: "spark" }]);
  });

  it("lists each overflowed item with its label beside its icon", async () => {
    const { root } = await mountAt(768);
    root.querySelector("[data-tb-more-btn]").click();
    await settle();
    const items = [
      ...root.querySelectorAll("[data-tb-more] [data-toolbar-item]"),
    ];
    expect(items.length).to.be.above(0);
    for (const b of items) {
      const text = b.querySelector(".tb-text");
      const [ib, tb] = [box(b.querySelector("app-icon")), box(text)];
      expect(text.textContent, "the full label").to.equal(
        b.getAttribute("aria-label"),
      );
      expect(
        [tb.width > 0, tb.left >= ib.right],
        `${text.textContent} beside its icon`,
      ).to.deep.equal([true, true]);
      expect(box(b).height).to.be.at.least(44);
    }
  });

  it("choosing any item kind from the overflow closes it, focus on the more button", async () => {
    const { el, root } = await mountAt(
      390,
      { attrs: 'drawer="noDrawer"' },
      844,
    );
    const more = root.querySelector("[data-tb-more-btn]");
    const pop = root.querySelector("[data-tb-more]");
    const kinds = {
      reset: "action",
      audio: "toggle",
      developer: "drawer",
      autohide: "toggle",
    };
    for (const [key, kind] of Object.entries({
      ...kinds,
      labels: "toggle",
      fit: "action",
    })) {
      more.click();
      await settle();
      expect([el.popover, pop.contains(item(root, key))], key).to.deep.equal([
        "more",
        true,
      ]);
      item(root, key).click();
      await settle();
      expect(
        [el.popover, pop.hidden, document.activeElement === more],
        `${key} (${kind})`,
      ).to.deep.equal(["", true, true]);
    }
    more.click();
    await settle();
    item(root, "brand").click();
    await settle();
    expect(
      [el.popover, pop.hidden],
      "the About_Sheet replaced it",
    ).to.deep.equal(["brand", true]);
    el.popover = "more";
    await settle();
    item(root, "step").click(); // disabled while running: nothing ran
    await settle();
    expect(el.popover, "a disabled item leaves the menu open").to.equal("more");
  });
});
