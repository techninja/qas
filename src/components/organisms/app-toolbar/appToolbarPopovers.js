/** Popover markup kept beside the toolbar row. */
import { html } from "hybrids";
import { PANES_ID, PANES_KEY } from "#utils/toolbarPanes.js";
import {
  PALETTE_ID,
  PLACE_KEY,
  SOURCE_PALETTE_ID,
} from "#utils/toolbarPlace.js";
import {
  ELECTRON_KEY,
  PHOTON_KEY,
  SOURCE_KEY,
} from "#utils/toolbarRadiation.js";
import { MORE_ID, MORE_KEY } from "./appToolbarOverflow.js";
import { aboutSheet } from "./appToolbarBrand.js";

/** Render the overflow, About, Panels, element, and radiation popovers. */
export const toolbarPopovers = (host, h) => html`
  <div
    class="tb-more"
    id="${MORE_ID}"
    data-tb-more
    role="group"
    aria-label="More tools"
    hidden="${host.popover !== MORE_KEY}"
    onkeydown="${h.rove}"
  ></div>
  ${aboutSheet(host)}
  <div
    class="tb-panes"
    id="${PANES_ID}"
    data-tb-panes
    role="group"
    aria-label="Panels menu"
    hidden="${host.popover !== PANES_KEY}"
  ></div>
  <div
    class="tb-palette"
    id="${PALETTE_ID}"
    data-tb-palette
    role="group"
    aria-label="Element palette"
    hidden="${host.popover !== PLACE_KEY}"
  ></div>
  <div
    class="tb-palette tb-src-palette"
    id="${SOURCE_PALETTE_ID}"
    data-tb-source
    role="group"
    aria-label="Radiation source palette"
    hidden="${host.popover !== SOURCE_KEY && host.popover !== PHOTON_KEY && host.popover !== ELECTRON_KEY}"
  ></div>
`;
