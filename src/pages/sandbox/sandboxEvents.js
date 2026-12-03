/**
 * Sandbox event bindings — coordinates field and control event modules,
 * and mounts the focal-depth gauge over the canvas (task 14.2).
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

export function bindEvents() {
  bindFieldEvents();
  bindSpawnEvents();
  bindControlEvents();
  bindJsonEvents();
  bindLabGallery();
  bindPanels();
  bindDrawer();
  bindToolbar();
  mountDepthGauge();
}
