/**
 * The Radiation context's page binding (subatomic-expansion tasks 3.13 and
 * 3.28; Req 17.4, 17.5, 17.8, 18.3–18.5, 34.9): the source palette with its
 * scene-beam toggle (task 15.5, `sandboxFieldBeamControl.js`), the layer
 * gate, the Cloud_Chamber_View toggle, and two listeners.
 *
 * On every new Snapshot the page mirrors (`onSnapshot`, `snapshotTick.js`), in
 * order, it
 * 1. on a new epoch (a scene load, reset, or clear) removes the sources, the
 *    Geiger_Counter's detector, and the mirrored particles;
 * 2. mirrors the Snapshot's particles for the sprites (`particleMirror.js`);
 * 3. sends the sources' due emissions as `particle` Commands (a nucleon
 *    source's as `emitNucleon`, task 3.32) while the Snapshot has the
 *    Subatomic_Layer on (`emitSources`).
 * The page's Snapshot reader takes the newest Snapshot once per animation
 * frame, so a Snapshot the worker published between two frames is not seen
 * there; `radiationStats().skipped` counts those by the publish sequence.
 *
 * On every Track_Delivery (`onTrackDelivery`, task 3.28), the track vertices
 * and Photon_Rays of each published Snapshot, every one in order whether or
 * not the mirror saw that Snapshot, it
 * 4. adds them to the Track_Buffer (`ingestTracks`, rendererTracks.js);
 * 5. counts them at the detector (`countGeiger`), which calls the
 *    `onGeigerHit` listeners.
 * `radiationStats()` counts the deliveries, their vertices, and any gap in
 * their numbering (`lost`, none expected). Nothing here calls the kernel.
 * @module pages/sandbox/sandboxFieldRadiationBind
 */
import { bridge } from '#sim/wasmBridgeState.js';
import { onSnapshot, onTrackDelivery } from '#sim/snapshotTick.js';
import { clearParticles, mirrorParticles } from '#sim/particleMirror.js';
import { ingestTracks } from '#sim/rendererTracks.js';
import { setLegendRangeScale } from '#sim/rendererTracksLegend.js';
import { clearSources, emitSources } from '#pages/sandbox/sandboxFieldRadiationSource.js';
import { countGeiger, removeGeiger } from '#pages/sandbox/sandboxFieldRadiationGeiger.js';
import { setSpectrometerDraft, setSpectrometerRegion } from '#sim/spectrometerRegion.js';
import {
  bindSourcePalette,
  renderSourcePalette,
} from '#pages/sandbox/sandboxFieldRadiationPalette.js';
import { bindSceneBeam } from '#pages/sandbox/sandboxFieldBeamControl.js';
import { bindRadiationGate } from '#pages/sandbox/sandboxFieldRadiationGate.js';
import { bindCloudChamber } from '#pages/sandbox/sandboxCloudChamber.js';

/** Snapshots seen, particles sent, publish-sequence gaps; Track_Deliveries, vertices, lost. */
const stats = { snapshots: 0, sent: 0, skipped: 0, deliveries: 0, vertices: 0, lost: 0 };
/** The binding's counters (live checks and tests). */
export const radiationStats = () => ({ ...stats });

/** Send one `particle` (or a nucleon source's `emitNucleon`, task 3.32) Command, fire and forget. */
const sendParticle = (/** @type {object} */ args, type = 'particle') =>
  bridge.client?.send(type, args);
/** Ask the worker for the Range_Scale (`trackInfo`, a read, not logged) for the legend. */
const readRangeScale = () =>
  bridge.client
    ?.request('trackInfo')
    .then((i) => setLegendRangeScale(i.rangeScale))
    .catch(() => {});

/**
 * The Snapshot listener, over `send` (the `particle` and `emitNucleon` Commands).
 * @param {Document} doc @param {(args: object, type?: string) => unknown} [send]
 * @returns {(snap?: import('#sim/simProtocolDecode.js').Snapshot) => void}
 */
export function radiationListener(doc, send = sendParticle) {
  let epoch = /** @type {number | null} */ (null);
  let seq = -1;
  return (snap) => {
    if (!snap) return;
    if (snap.epoch !== epoch) {
      if (epoch !== null) {
        clearSources(doc);
        removeGeiger();
        setSpectrometerRegion(null);
        setSpectrometerDraft(null);
      }
      clearParticles();
      [epoch, seq] = [snap.epoch, -1];
    }
    if (seq >= 0 && snap.seq > seq + 1) stats.skipped += snap.seq - seq - 1;
    seq = snap.seq;
    stats.snapshots++;
    mirrorParticles(snap);
    if (snap.subatomic) stats.sent += emitSources(snap.frame, snap.box[2], send);
  };
}

/**
 * The Track_Delivery listener: the Track_Buffer, then the Geiger_Counter.
 * @param {(d: any) => unknown} [ingest]  the Track_Buffer (tests pass their own)
 * @returns {(d: import('#sim/simCoreTracks.js').TrackDelivery) => void}
 */
export function radiationTracks(ingest = ingestTracks) {
  let [epoch, next] = [NaN, 0];
  return (d) => {
    if (d.epoch !== epoch) {
      [epoch, next] = [d.epoch, 0];
      readRangeScale(); // the legend's Range_Scale, once per epoch with tracks
    }
    if (d.n > next) stats.lost += d.n - next;
    next = d.n + 1;
    stats.deliveries++;
    stats.vertices += d.nTrackVerts;
    ingest(d);
    countGeiger(d);
  };
}

/**
 * Bind the Radiation context on the page (sandboxEvents.js); returns the unbind.
 * @param {Document} [doc]
 */
export function bindRadiation(doc = document) {
  bindSourcePalette(doc);
  const stopBeam = bindSceneBeam(doc, () => renderSourcePalette(doc)); // task 15.5
  const stopGate = bindRadiationGate(doc);
  const stopChamber = bindCloudChamber(doc);
  const off = onSnapshot(radiationListener(doc));
  const offTracks = onTrackDelivery(radiationTracks());
  return () => {
    stopBeam();
    stopGate();
    stopChamber();
    off();
    offTracks();
  };
}
