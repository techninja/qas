/**
 * Sandbox event bindings — coordinates field and control event modules,
 * and mounts the focal-depth gauge over the canvas (task 14.2), the
 * Element_Palette, the Mode_Chip (task 30.1), the Renderer_Readout
 * (task 31.1), and the Cloud_Mode controls' gate (task 31.2).
 * @module pages/sandbox/sandboxEvents
 */

import { bindFieldEvents } from '#pages/sandbox/sandboxEventsField.js';
import { bindSpawnEvents } from '#pages/sandbox/sandboxEventsSpawn.js';
import { bindControlEvents } from '#pages/sandbox/sandboxEventsControls.js';
import { bindJsonEvents } from '#pages/sandbox/sandboxEventsJson.js';
import { bindLabGallery } from '#sim/labGalleryBind.js';
import { bindDrawer, bindPanels } from '#pages/sandbox/sandboxPanels.js';
import { bindToolbar } from '#pages/sandbox/sandboxEventsToolbar.js';
import { mountDepthGauge } from '#pages/sandbox/sandboxDepthGauge.js';
import { bindPalette } from '#pages/sandbox/sandboxPalette.js';
import { mountModeChip } from '#pages/sandbox/sandboxModeChip.js';
import { bindRendererReadout } from '#pages/sandbox/sandboxRendererReadout.js';
import { bindCloudGate } from '#pages/sandbox/sandboxCloudGate.js';

export function bindEvents() {
  bindFieldEvents();
  bindSpawnEvents();
  bindControlEvents();
  bindJsonEvents();
  bindLabGallery();
  bindPanels();
  bindDrawer();
  bindToolbar();
  // After the field binding has filled the spawn popover's element select.
  bindPalette();
  mountModeChip();
  mountDepthGauge();
  bindRendererReadout(); // the Developer_Drawer's Renderer_Readout (task 31.1)
  bindCloudGate(); // the Cloud_Mode button and Gaussian Splats toggle while no clouds draw (31.2)
}
