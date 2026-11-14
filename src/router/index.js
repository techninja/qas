/**
 * App router — mounts the sandbox view.
 * @module router
 */

import { html, define, router } from 'hybrids';
import SandboxView from '#pages/sandbox/sandbox-view.js';

export default define({
  tag: 'app-router',
  stack: router(SandboxView, { url: '/' }),
  render: {
    value: ({ stack }) => html`<div class="app-router">${stack}</div>`,
    shadow: false,
  },
});
