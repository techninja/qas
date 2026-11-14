/**
 * Sandbox event bindings — coordinates field and control event modules.
 * @module pages/sandbox/sandboxEvents
 */

import { bindFieldEvents } from '#pages/sandbox/sandboxEventsField.js';
import { bindSpawnEvents } from '#pages/sandbox/sandboxEventsSpawn.js';
import { bindControlEvents } from '#pages/sandbox/sandboxEventsControls.js';
import { bindModalEvents } from '#pages/sandbox/sandboxEventsModal.js';
import { bindLabDrawer } from '#sim/experimentLibrary.js';

export function bindEvents() {
  bindFieldEvents();
  bindSpawnEvents();
  bindControlEvents();
  bindModalEvents();
  bindLabDrawer();
}
