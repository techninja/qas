/**
 * Browser tests for the Audio_Arm on the page's toolbar (task 32.1; Req 42.3,
 * 42.4, 42.7): the page's toolbar, palette, and pointer binding over a real
 * canvas, with a stored `ui.audio.arm`, driven by real (trusted) mouse and
 * key input. On the armed load the Audio toggle shows its armed face (the
 * audio-on glyph dimmed, an amber badge, not pressed, named "Audio armed,
 * starts on your first touch") and no AudioContext exists. The first tap on
 * the canvas still places its atom and starts audio, and the toggle then
 * shows its sounding face. A first click or Enter on the Audio toggle itself
 * starts audio once: it does not turn on and straight back off.
 * **Validates: Requirements 42.3, 42.4, 42.7**
 */
import { expect } from '@open-wc/testing';
import { sendKeys, sendMouse } from '@web/test-runner-commands';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { buildView } from '#sim/renderView.js';
import { setLastView } from '#sim/renderPick.js';
import { audioEngine } from '#utils/audioSynth.js';
import { ARMED_LABEL } from '#utils/toolbarAudio.js';
import { bindToolbar, syncToolbar } from '#pages/sandbox/sandboxEventsToolbar.js';
import { audioArmed, bindAudioArm, toggleAudio } from '#pages/sandbox/sandboxAudio.js';
import { bindPointerEvents } from '#pages/sandbox/sandboxFieldPointer.js';
import { bindPalette, chooseElement } from '#pages/sandbox/sandboxPalette.js';
import { item, mount, setWidth, settle, setup, unmount, wait } from './appToolbarTestKit.js';

let el, root, canvas, posted;
const audio = () => item(root, 'audio');
/** The toggle's name, pressed state, armed mark, and glyph. */
const face = () => {
  const b = audio();
  const icon = b.querySelector('app-icon').name;
  return [
    b.getAttribute('aria-label'),
    b.getAttribute('aria-pressed'),
    b.hasAttribute('data-armed'),
    icon,
  ];
};
const SOUNDING = ['Audio', 'true', false, 'audio-on'];
/**
 * Store the arm as an enable on an earlier visit did, then arm this "load"
 * and, unless it is already bound, bind the toolbar, as the page does.
 */
async function armedLoad(bind = true) {
  const rec = JSON.parse(localStorage.getItem('ui.audio') ?? '{}');
  localStorage.setItem('ui.audio', JSON.stringify({ ...rec, arm: true }));
  expect(bindAudioArm(), 'armed').to.equal(true);
  if (bind) expect(bindToolbar()).to.equal(true);
  await settle();
  expect(el.overflow.split(' '), 'the toggle is on the row').to.not.include('audio');
}
/** The centre of `e` in viewport px. @param {Element} e */
const centre = (e) => {
  const r = e.getBoundingClientRect();
  return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];
};

describe('Audio_Arm on the page toolbar', () => {
  before(async () => {
    localStorage.removeItem('ui.audio');
    await setup();
  });
  beforeEach(async () => {
    canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 700 });
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:700px';
    document.body.prepend(canvas);
    Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 0, pxPerPm: 0.5 });
    Object.assign(SimState, { atoms: [], bonds: [], fitRect: null });
    SimState.view = { mode: 'ortho', locality: 1, zoom: 1, panX: 0, panY: 0 };
    buildView(canvas);
    posted = [];
    const port = { post: ({ seq, ...m }) => posted.push(m), on: () => {} };
    bridge.client = createSimClient(port, { shared: false });
    ({ el, root } = await mount({ content: '<div data-tb-popover="place"></div>' }));
    // 1600 px, where the whole row fits: the Radiation_Analysis toggle (subatomic task 13.17)
    // moved Audio into the 1280 px overflow.
    await setWidth(el, 1600, 900);
    el.parentElement.style.pointerEvents = 'none'; // as #toolbarMount's pointer-events-none
  });
  afterEach(async () => {
    if (SimState.audioEnabled) toggleAudio(); // off: clears the arm
    bridge.client = null;
    setLastView(null);
    canvas.remove();
    await unmount();
  });
  after(() => localStorage.removeItem('ui.audio'));

  it('shows the armed face with no AudioContext; the first tap places its atom and starts audio', async () => {
    await armedLoad();
    bindPalette();
    bindPointerEvents(canvas);
    expect(face(), 'the armed face on load (Req 42.7)').to.deep.equal([
      ARMED_LABEL,
      'false',
      true,
      'audio-on',
    ]);
    const icon = audio().querySelector('app-icon');
    expect(getComputedStyle(icon.querySelector('.icon')).opacity, 'the glyph dimmed').to.equal(
      '0.5',
    );
    expect(getComputedStyle(icon, '::after').backgroundColor, 'the badge').to.equal(
      'rgb(251, 191, 36)',
    );
    expect(
      [audioEngine().context, SimState.audioEnabled],
      'no AudioContext (Req 42.4)',
    ).to.deep.equal([null, false]);
    chooseElement('O');
    item(root, 'place').click(); // a scripted click carries no gesture: still armed
    el.popover = '';
    await settle();
    expect(audioArmed()).to.equal(true);
    posted.length = 0;
    await sendMouse({ type: 'click', position: [900, 450] });
    const adds = posted.filter((m) => m.type === 'addAtom');
    expect(adds.length, 'the tap still placed its atom: not swallowed').to.equal(1);
    expect([SimState.audioEnabled, audioArmed()], 'the tap started audio (Req 42.3)').to.deep.equal(
      [true, false],
    );
    expect(audioEngine().context, 'an AudioContext now').to.not.equal(null);
    syncToolbar(el);
    await settle();
    expect(face(), 'the sounding face once started').to.deep.equal(SOUNDING);
  });

  it('a first click on the Audio toggle itself starts audio once, with no double toggle', async () => {
    await armedLoad();
    expect(face()[0]).to.equal(ARMED_LABEL);
    await sendMouse({ type: 'click', position: centre(audio()) });
    await settle();
    await wait(300); // past the toolbar's sync and an off's suspend delay
    expect([SimState.audioEnabled, audioArmed(), face()]).to.deep.equal([true, false, SOUNDING]);
    expect(JSON.parse(localStorage.getItem('ui.audio')).arm, 'still stored').to.equal(true);
    await sendMouse({ type: 'click', position: [900, 450] }); // the arm listener is gone
    expect(SimState.audioEnabled).to.equal(true);
  });

  it('Enter on the focused toggle starts audio once; a key elsewhere starts an armed load too', async () => {
    await armedLoad();
    audio().focus();
    await sendKeys({ press: 'Enter' });
    await settle();
    expect([SimState.audioEnabled, audioArmed(), face()]).to.deep.equal([true, false, SOUNDING]);
    toggleAudio(); // off: the arm is cleared, so arm a new load
    await armedLoad(false);
    audio().blur();
    await sendKeys({ press: 'a' });
    expect([SimState.audioEnabled, audioArmed()]).to.deep.equal([true, false]);
  });
});
