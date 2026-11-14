/**
 * Sandbox event bindings — coordinates field and control event modules.
 * @module pages/sandbox/sandboxEvents
 */

import { bindFieldEvents } from '#pages/sandbox/sandboxEventsField.js';
import { bindControlEvents } from '#pages/sandbox/sandboxEventsControls.js';

export function bindEvents() {
  bindFieldEvents();
  bindControlEvents();
}
