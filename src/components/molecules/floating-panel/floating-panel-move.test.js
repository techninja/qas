/**
 * Browser tests for moving and resizing <floating-panel> (tasks 9.3, 19.1):
 * a drag anywhere on the Panel_Header but its buttons, clamped inside the
 * layer and persisted (Req 3.5, 3.6, 3.11); a docked panel dragged by its
 * header becomes a window under the pointer (3.10); arrow-key nudges; and
 * the window resize grip (3.12).
 */
import { expect } from '@open-wc/testing';
import { resetMouse, sendKeys, sendMouse } from '@web/test-runner-commands';
import {
  $,
  LAYER,
  box,
  centre,
  drag,
  loadStyles,
  mount,
  root,
  settle,
  stored,
  unmount,
} from './floatingPanelTestKit.js';

describe('floating-panel moving and resizing', () => {
  before(() => loadStyles());
  afterEach(async () => {
    unmount();
    await resetMouse();
  });

  it('drags by the title and the summary line, clamps inside the layer, and persists', async () => {
    const el = await mount('x="40" y="30"', '<p class="s" data-fp-summary>sum</p>');
    await drag(
      $(el, '.fp-title'),
      [
        [3, 2],
        [100, 50],
      ],
      () => {
        expect([el.x, el.y]).to.deep.equal([140, 80]);
        expect(root(el).hasAttribute('data-dragging')).to.be.true;
      },
    );
    await drag($(el, '.s'), [
      [20, 10],
      [450, 450],
    ]);
    const r = box(root(el));
    expect([el.x, el.y]).to.deep.equal([
      Math.floor(LAYER.width - r.width),
      Math.floor(LAYER.height - r.height),
    ]);
    expect(r.right <= LAYER.width && r.bottom <= LAYER.height, 'inside the layer').to.be.true;
    expect(root(el).hasAttribute('data-dragging')).to.be.false;
    expect(stored()).to.deep.equal({ state: 'bar', x: el.x, y: el.y, dock: 'right', h: 0 });
    await drag($(el, '[data-fp-handle]'), [[-50, -20]]);
    expect([el.x, el.y], 'the move handle drags too').to.deep.equal([
      Math.floor(LAYER.width - r.width) - 50,
      Math.floor(LAYER.height - r.height) - 20,
    ]);
  });

  it('moves only past the slop, never from a header button or the window body', async () => {
    const el = await mount('state="window" x="40" y="30"', '<p class="c">body text</p>');
    await drag($(el, '.fp-title'), [[3, 2]]);
    expect([el.x, el.y, stored()], 'a 4 px wiggle is a press').to.deep.equal([40, 30, null]);
    await drag($(el, '[data-fp-to="docked"]'), [[60, 40]]);
    expect([el.state, el.x, el.y], 'no drag from a transition button').to.deep.equal([
      'window',
      40,
      30,
    ]);
    await drag($(el, '.c'), [[60, 40]]);
    expect([el.x, el.y], 'no drag from the body').to.deep.equal([40, 30]);
    $(el, '[data-fp-to="bar"]').dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, pointerId: 9 }),
    );
    await settle();
    expect(root(el).hasAttribute('data-dragging')).to.be.false;
  });

  it('turns a docked panel into a window under the pointer when its header is dragged', async () => {
    const el = await mount('state="docked"', '<p>a</p>');
    const r = box(root(el));
    expect([r.right, r.height]).to.deep.equal([LAYER.width, LAYER.height]);
    const [sx, sy] = centre($(el, '.fp-title'));
    await drag($(el, '.fp-title'), [
      [2, 2],
      [-150, 60],
    ]);
    expect([el.state, el.x, el.y]).to.deep.equal(['window', Math.round(r.left) - 150, 60]);
    const [tx, ty] = centre($(el, '.fp-title'));
    expect(
      [tx - (sx - 150), ty - (sy + 60)],
      'the grab point stays under the pointer',
    ).to.deep.equal([0, 0]);
    expect(stored()).to.include({ state: 'window', x: el.x, y: el.y });
  });

  it('nudges with arrow keys on the move handle, leaving the dock first', async () => {
    const el = await mount('x="40" y="30"');
    $(el, '[data-fp-handle]').focus();
    for (const press of ['ArrowRight', 'ArrowDown', 'Shift+ArrowLeft']) await sendKeys({ press });
    await settle();
    expect([el.x, el.y]).to.deep.equal([0, 40]);
    expect(stored()).to.include({ state: 'bar', x: 0, y: 40 });
    el.state = 'docked';
    await settle();
    const left = Math.round(box(root(el)).left);
    await sendKeys({ press: 'ArrowLeft' });
    await settle();
    expect([el.state, el.x, el.y]).to.deep.equal(['window', left - 10, 0]);
  });

  it('resizes a window with the grip inside the layer, and a double click refits it', async () => {
    const el = await mount(
      'state="window" x="20" y="100"',
      '<div style="height:2000px">long</div>',
    );
    const grip = $(el, '[data-fp-grip]');
    expect(root(el).offsetHeight).to.equal(LAYER.height * 0.4);
    await drag(grip, [[0, 60]]);
    expect([el.h, root(el).offsetHeight, stored().h]).to.deep.equal([220, 220, 220]);
    expect([el.x, el.y], 'the grip does not move the panel').to.deep.equal([20, 100]);
    await drag(grip, [[0, 200]]);
    expect([el.h, box(root(el)).bottom]).to.deep.equal([LAYER.height - 100, LAYER.height]);
    const [gx, gy] = centre(grip);
    await sendMouse({ type: 'move', position: [gx, gy] });
    grip.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await settle();
    expect([el.h, stored().h, root(el).offsetHeight]).to.deep.equal([0, 0, LAYER.height * 0.4]);
  });
});
