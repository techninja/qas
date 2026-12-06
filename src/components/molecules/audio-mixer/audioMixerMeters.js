/**
 * `<audio-mixer>` activity meters (split from audio-mixer.js; design §26,
 * Req 33.33, 33.34): a requestAnimationFrame loop that reads each meter once
 * per render frame (`mixer.meters()`, the AnalyserNode RMS of each
 * Mixer_Channel and of the output) and sets each bar's width. It runs only
 * while the section is open: the `<details>` around the mixer is open and so
 * is the Developer_Drawer around it (either may be absent). A
 * MutationObserver on their `open` attributes starts and stops it, so a
 * closed mixer schedules no frame and reads no analyser.
 * @module components/molecules/audio-mixer/audioMixerMeters
 */
import { meterStep } from '#utils/audioMeter.js';

/** @typedef {{ mixer: { meters?: () => Record<string, number> | null } } & HTMLElement} MeterHost */

/**
 * Whether the section around `host` is open.
 * @param {HTMLElement} host
 */
export function sectionOpen(host) {
  const details = /** @type {HTMLDetailsElement | null} */ (host.closest('details'));
  const drawer = /** @type {(HTMLElement & { open?: boolean }) | null} */ (
    host.closest('developer-drawer')
  );
  return host.isConnected && (!details || details.open) && (!drawer || !!drawer.open);
}

/**
 * Paint one meter frame: each `[data-meter]` bar to its shown level.
 * @param {HTMLElement} host
 * @param {Record<string, number> | null | undefined} levels
 * @param {Record<string, number>} shown  the bars' current levels (updated)
 */
export function paintMeters(host, levels, shown) {
  for (const el of host.querySelectorAll('[data-meter]')) {
    const name = /** @type {HTMLElement} */ (el).dataset.meter;
    const v = meterStep(shown[name], levels?.[name] ?? 0);
    if (v === shown[name]) continue;
    shown[name] = v;
    const bar = /** @type {HTMLElement | null} */ (el.firstElementChild);
    if (bar) bar.style.transform = `scaleX(${v.toFixed(3)})`;
  }
}

/**
 * Run the meters while the section is open; returns the disconnect.
 * @param {MeterHost} host
 */
export function watchMeters(host) {
  let raf = 0;
  let live = true;
  /** @type {Record<string, number>} */
  const shown = {};
  const tick = () => {
    raf = live ? requestAnimationFrame(tick) : 0;
    if (live) paintMeters(host, host.mixer?.meters?.(), shown);
  };
  const sync = () => {
    const open = live && sectionOpen(host);
    if (open && !raf) raf = requestAnimationFrame(tick);
    if (!open && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
  const watch = new MutationObserver(sync);
  for (const el of [host.closest('details'), host.closest('developer-drawer')])
    if (el) watch.observe(el, { attributes: true, attributeFilter: ['open'] });
  sync();
  return () => {
    live = false;
    watch.disconnect();
    sync();
  };
}
