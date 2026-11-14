/**
 * Procedural quantum audio synthesizer using Web Audio API.
 * @module utils/audioSynth
 */

import SimState from '#store/SimState.js';

/** Lazily initialize AudioContext on first use. */
export function initAudioIfNeeded() {
  if (!SimState.audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) SimState.audioCtx = new Ctx();
  }
  if (SimState.audioCtx?.state === 'suspended') SimState.audioCtx.resume();
}

/**
 * @param {'bond'|'break'|'tunnel'} type
 * @param {number} [energyKj]
 */
export function playQuantumSound(type, energyKj = 300) {
  if (!SimState.audioEnabled) return;
  initAudioIfNeeded();
  const ctx = SimState.audioCtx;
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);

  if (type === 'bond') {
    const base = 260 + Math.min(400, energyKj * 0.6);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base * 0.75, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.35, now + 0.18);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.start(now);
    osc.stop(now + 0.25);
  } else if (type === 'break') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.22);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    osc.start(now);
    osc.stop(now + 0.24);
  } else {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.start(now);
    osc.stop(now + 0.16);
  }
}
