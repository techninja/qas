/**
 * Sandbox event bindings — coordinates field and control event modules,
 * and mounts the focal-depth gauge over the canvas (task 14.2), the
 * Element_Palette, the Mode_Chip (task 30.1), the palette's Centre_Place
 * (task 34.1), the Renderer_Readout (task 31.1), the Cloud_Mode
 * controls' gate (task 31.2), the Radiation context (subatomic task 3.13),
 * and the Radiation_Analysis toggle (subatomic task 13.17).
 * @module pages/sandbox/sandboxEvents
 */

import { bindFieldEvents } from '#pages/sandbox/sandboxEventsField.js';
import { bindSpawnEvents } from '#pages/sandbox/sandboxEventsSpawn.js';
import { bindControlEvents } from '#pages/sandbox/sandboxEventsControls.js';
import { bindJsonEvents } from '#pages/sandbox/sandboxEventsJson.js';
import { bindLabPicker } from '#sim/labPickerBind.js';
import '#organisms/lab-gallery/lab-gallery.js';
import { bindDrawer, bindPanels } from '#pages/sandbox/sandboxPanels.js';
import { bindToolbar } from '#pages/sandbox/sandboxEventsToolbar.js';
import { mountDepthGauge } from '#pages/sandbox/sandboxDepthGauge.js';
import { bindPalette } from '#pages/sandbox/sandboxPalette.js';
import { bindCentrePlace } from '#pages/sandbox/sandboxPaletteCentre.js';
import { mountModeChip } from '#pages/sandbox/sandboxModeChip.js';
import { bindRendererReadout } from '#pages/sandbox/sandboxRendererReadout.js';
import { bindCloudGate } from '#pages/sandbox/sandboxCloudGate.js';
import { bindRadiation } from '#pages/sandbox/sandboxFieldRadiationBind.js';
import { bindRadiationAnalysis } from '#pages/sandbox/sandboxRadiationAnalysis.js';

export function bindEvents() {
  bindFieldEvents();
  bindSpawnEvents();
  bindControlEvents();
  bindJsonEvents();
  bindLabPicker();
  bindPanels();
  bindDrawer();
  bindToolbar();
  bindPalette(); // it alone holds the armed element and charge, so it waits for no select (34.1)
  bindCentrePlace(); // the palette's "Place O at centre", through the page placer (task 34.1)
  mountModeChip();
  mountDepthGauge();
  bindRendererReadout(); // the Developer_Drawer's Renderer_Readout (task 31.1)
  bindCloudGate(); // the Cloud_Mode button and Gaussian Splats toggle while no clouds draw (31.2)
  bindRadiation(); // the source palette, the layer gate, emission and counting (subatomic 3.13)
  bindRadiationAnalysis(); // the `analysis` toggle opens and closes its panel (subatomic 13.17)
}
