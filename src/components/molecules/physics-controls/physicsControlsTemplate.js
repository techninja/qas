/**
 * `<physics-controls>` rows: preset / speed / view selectors, and the bath,
 * γ, volume sliders with alignment and single step (split from
 * physics-controls.js).
 * @module components/molecules/physics-controls/physicsControlsTemplate
 */
import { html } from 'hybrids';
import { RANGES, formatGamma, SPEEDS, speedLabel } from './physicsControlsActions.js';
import {
  onBath,
  onGamma,
  onVolume,
  onAlign,
  onConfig,
  onSpeed,
  onViewMode,
  onLocality,
  onStep,
} from './physicsControlsHandlers.js';

import { groupPresets } from '#sim/presetCategories.js';
/** @typedef {import('./physics-controls.js').PhysicsControlsHost} PhysicsControlsHost */
/** One preset `<option>`. @param {string} n @param {string} config */
const presetOption = (n, config) =>
  html`<option value="${n}" selected="${n === config}">${n}</option>`;

/** Preset, sim speed (with rates) and view rows. @param {PhysicsControlsHost} host */
export function selectRows(host) {
  const { ready, config, configList, speed, rates, viewMode, locality } = host;
  const configs = configList ? configList.split('\n') : [];
  const speedIdx = Math.max(0, SPEEDS.indexOf(speed));
  return html`
    <label class="pc-row">
      <span class="pc-label">Preset</span>
      <select name="config" disabled="${!ready || !configs.length}" onchange="${onConfig}">
        ${groupPresets(configs).map((g) => (g.label ? html`<optgroup label="${g.label}">${g.names.map((n) => presetOption(n, config))}</optgroup>` : g.names.map((n) => presetOption(n, config))))}
      </select>
    </label>
    <label class="pc-row">
      <span class="pc-label">Sim speed</span>
      <select name="speed" disabled="${!ready}" onchange="${onSpeed}">
        ${SPEEDS.map(
          (m, i) =>
            html`<option value="${i}" selected="${i === speedIdx}">${speedLabel(m)}</option>`,
        )}
      </select>
      <span class="pc-value pc-rates" title="Sim and render run independently">${rates}</span>
    </label>
    <label class="pc-row">
      <span class="pc-label">View</span>
      <select name="view" onchange="${onViewMode}">
        <option value="ortho" selected="${viewMode === 'ortho'}">2D orthographic</option>
        <option value="persp" selected="${viewMode === 'persp'}">3D perspective</option>
      </select>
      <input
        type="range"
        name="locality"
        min="0.2"
        max="1"
        step="0.05"
        value="${locality}"
        title="Locality radius around the selected atom (right = whole box)"
        oninput="${onLocality}"
      />
      <span class="pc-value"
        >${locality >= 1 ? 'whole box' : `r ${Math.round(locality * 100)}%`}</span
      >
    </label>
  `;
}

/** Bath, γ and volume sliders; alignment toggle and step button. @param {PhysicsControlsHost} host */
export function sliderRows(host) {
  const { bath, gamma, volume, align, paused, ready } = host;
  const { bath: B, gamma: G, volume: V } = RANGES;
  return html`
    <label class="pc-row">
      <span class="pc-label">Bath T</span>
      <input
        type="range"
        name="bath"
        min="${B.min}"
        max="${B.max}"
        step="${B.step}"
        value="${bath}"
        disabled="${!ready}"
        oninput="${onBath}"
      />
      <span class="pc-value">${Math.round(bath)} K</span>
    </label>
    <label class="pc-row">
      <span class="pc-label">Friction γ</span>
      <input
        type="range"
        name="gamma"
        min="${G.min}"
        max="${G.max}"
        step="${G.step}"
        value="${gamma}"
        disabled="${!ready}"
        oninput="${onGamma}"
      />
      <span class="pc-value">${formatGamma(gamma)}</span>
    </label>
    <label class="pc-row">
      <span class="pc-label">Volume</span>
      <input
        type="range"
        name="volume"
        min="${V.min}"
        max="${V.max}"
        step="${V.step}"
        value="${volume}"
        disabled="${!ready}"
        onchange="${onVolume}"
      />
      <span class="pc-value">×${volume.toFixed(2)}</span>
    </label>
    <div class="pc-row">
      <label class="pc-toggle">
        <input
          type="checkbox"
          name="align"
          checked="${align}"
          disabled="${!ready}"
          onchange="${onAlign}"
        />
        <span>Plane alignment</span>
      </label>
      <app-button
        class="pc-step"
        label="Step ▸"
        color="cyan"
        disabled="${!ready || !paused}"
        onpress="${onStep}"
      ></app-button>
    </div>
  `;
}
