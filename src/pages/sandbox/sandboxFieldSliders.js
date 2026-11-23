/**
 * Morse scale, friction γ and launch speed sliders (split from sandboxEventsField.js).
 * @module pages/sandbox/sandboxFieldSliders
 */

import SimState from '#store/SimState.js';
import { wasmSetBath, wasmSetGamma } from '#sim/wasmBridge.js';
import { _formatEv, _formatSpeed, _speedToEv } from '#pages/sandbox/sandboxFieldUnits.js';

/** "γ fs⁻¹ (τ=…fs)" label text. */
const gammaLabel = (g) => {
  const tau = 1 / g;
  return `${g < 0.1 ? g.toFixed(3) : g.toFixed(2)} fs⁻¹ (τ=${tau < 10 ? tau.toFixed(1) : Math.round(tau)}fs)`;
};

function bindMorse() {
  const sliderMorse = document.getElementById('sliderMorseScale');
  const labelMorse = document.getElementById('labelMorseScale');
  if (!sliderMorse) return;
  sliderMorse.addEventListener('input', () => {
    const v = Number(sliderMorse.value);
    SimState.morseScale = v * 0.0000178;
    labelMorse.textContent = `×${(v / 18).toFixed(2)}`;
    wasmSetBath(SimState.bathTemp, SimState.morseScale);
  });
}

// Friction γ slider — log scale: v=0→0.001 fs⁻¹, v=14→0.05, v=75→0.30, v=100→0.60
// gamma = 10^(-3 + v * 3.78 / 100)
function bindGamma() {
  const sliderGamma = document.getElementById('sliderGamma');
  const labelGamma = document.getElementById('labelGamma');
  const gammaFromSlider = (v) => Math.pow(10, -3 + (v * 3.78) / 100);
  const sliderFromGamma = (g) => Math.round(((Math.log10(g) + 3) / 3.78) * 100);
  if (sliderGamma) {
    sliderGamma.addEventListener('input', () => {
      const g = gammaFromSlider(Number(sliderGamma.value));
      SimState.gamma = g;
      wasmSetGamma(g);
      labelGamma.textContent = gammaLabel(g);
    });
    // Don't send gamma here — scene load sets gamma via loadScene.
    // Only sync the label display.
    const g = gammaFromSlider(Number(sliderGamma.value));
    SimState.gamma = g;
    labelGamma.textContent = gammaLabel(g);
  }

  // Sync slider position when preset changes gamma
  document.addEventListener('preset-loaded', () => {
    if (sliderGamma) {
      sliderGamma.value = sliderFromGamma(SimState.gamma);
      labelGamma.textContent = gammaLabel(SimState.gamma);
    }
  });
}

// Launch speed slider — 6 decades: ~2meV nudge (H) → ~2GeV cosmic ray
// spd = 10^(-0.21 + v*6/100) pm/fs  (shifted +0.15 from previous to double energy at every point)
// v=0: 0.62 pm/fs (H: 2meV)  v=33: 62 pm/fs (H: 20eV)  v=67: 6200 pm/fs (H: 200keV)  v=100: 617k pm/fs (H: 2GeV)
function bindLaunch() {
  const sliderLaunch = document.getElementById('sliderLaunchEnergy');
  const labelLaunch = document.getElementById('labelLaunchEnergy');
  if (!sliderLaunch) return;
  const updateLaunch = () => {
    const v = Number(sliderLaunch.value);
    const spd = Math.pow(10, -0.21 + (v * 6) / 100);
    SimState.launchMaxSpeedPmFs = spd;
    const evH = _speedToEv(spd, 1);
    labelLaunch.textContent = `${_formatSpeed(spd)} · H:${_formatEv(evH)}`;
  };
  sliderLaunch.addEventListener('input', updateLaunch);
  updateLaunch();
}

/** Bind the field sliders. */
export function bindFieldSliders() {
  bindMorse();
  bindGamma();
  bindLaunch();
}
