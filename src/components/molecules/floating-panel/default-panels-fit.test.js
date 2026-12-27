/**
 * Browser tests: the shipped default-view Floating_Panels (src/index.html
 * #panelLayer) render sized Icon_Set glyphs in their Panel_Headers with only
 * the component stylesheets the page loads (shared.css is not loaded): the
 * handle's 20 px panel glyph and the 16 px direct-transition and close
 * glyphs (task 29.3), each header glyph is a UI_ICONS name, every panel starts as a one-row bar and
 * opens to a window of at most 40 % of the layer height, and the panels
 * re-clamp inside the layer when the layer itself shrinks (Req 3.3, 3.5,
 * 3.7, 16.1, 16.2).
 */
import { expect } from '@open-wc/testing';
import { UI_ICONS } from '#utils/uiIcons.js';
import { loadStyles, settle } from './floatingPanelTestKit.js';

const IDS = ['inspector', 'species', 'reaction-log', 'energy'];
const clear = () => IDS.forEach((id) => localStorage.removeItem(`ui.panel.${id}`));
const rootBox = (p) => p.querySelector('[data-fp-root]').getBoundingClientRect();

/** [Icon_Set name, width, height] of each glyph in the panel head. */
const glyphs = (p) =>
  [...p.querySelectorAll('.fp-head app-icon')].map((i) => {
    const r = i.querySelector('.icon').getBoundingClientRect();
    return [i.name, Math.round(r.width), Math.round(r.height)];
  });

let layer;
const panels = () => [...layer.querySelectorAll(':scope > floating-panel')];
before(async () => {
  await loadStyles(['../../atoms/app-icon/app-icon.css', '../energy-readout/energy-readout.css']);
  clear();
  const html = await (await fetch('/src/index.html')).text();
  const shipped = new DOMParser().parseFromString(html, 'text/html').getElementById('panelLayer');
  layer = document.importNode(shipped, true);
  layer.style.cssText =
    'position:fixed;inset:0 auto auto 0;width:1024px;height:700px;font-size:16px';
  document.body.append(layer);
  await settle();
});
after(() => {
  layer.remove();
  clear();
});

describe('default panels: icons and fit', () => {
  it('gives every panel a UI_ICONS glyph on its move handle', () => {
    expect(panels().map((p) => p.getAttribute('panel-id'))).to.have.members(IDS);
    for (const p of panels())
      expect(Object.hasOwn(UI_ICONS, p.icon), `${p.label} icon "${p.icon}"`).to.be.true;
  });

  /** Back to the bar where it was (a window re-clamps a bottom panel upwards). */
  const restore = async (p, { x, y }) => {
    Object.assign(p, { state: 'bar', x, y });
    await settle();
  };

  it('renders the 20 px handle glyph and 16 px button glyphs in every Panel_State (task 29.3)', async () => {
    for (const p of panels()) {
      const at = { x: p.x, y: p.y };
      const dock = p.panelId === 'energy' ? 'panel-dock-left' : 'panel-dock';
      for (const [state, actions] of [
        ['bar', ['panel-open', dock]],
        ['window', ['panel-collapse', dock]],
        ['docked', ['panel-collapse', 'panel-float']],
      ]) {
        p.state = state;
        await settle();
        expect(glyphs(p), `${p.label} in ${state}`).to.deep.equal([
          [p.icon, 20, 20],
          ...[...actions, 'close'].map((a) => [a, 16, 16]),
        ]);
      }
      await restore(p, at);
    }
  });

  it('starts every panel as a one-row bar and opens it to at most 40 % of the layer', async () => {
    for (const p of panels()) {
      const at = { x: p.x, y: p.y };
      expect([p.state, rootBox(p).height], p.label).to.deep.equal(['bar', 46]);
      p.state = 'window';
      await settle();
      expect(rootBox(p).height, `${p.label} window`).to.be.at.most(700 * 0.4);
      await restore(p, at);
    }
  });

  it('keeps the bottom panels inside the layer when the layer shrinks', async () => {
    const bottom = (p) => rootBox(p).bottom;
    const low = panels().filter((p) => ['reaction-log', 'energy'].includes(p.panelId));
    for (const p of low) expect(bottom(p), p.label).to.be.within(690, 700);
    // The page header grows once Tailwind and the web fonts apply: the layer shrinks, the window does not resize.
    layer.style.height = '640px';
    await settle();
    for (const p of panels()) expect(bottom(p), p.label).to.be.at.most(640);
    for (const p of low) expect(bottom(p), p.label).to.be.within(630, 640);
  });
});
