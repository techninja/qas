/**
 * The Inspector's neutron-capture line (subatomic-expansion task 3.23, Req
 * 31.7): the selected nuclide's thermal absorption cross section from the
 * Capture_Table (Sears 1992), the Cross_Section_Scale next to it with an
 * Illustrative_Marker when it is not 1, the captures since the load, and
 * the last capture when it changed this atom. The record comes from the
 * Sim_Worker's `captureInfo` read (`simCoreCaptureCmds.js`), fetched when the
 * shown nuclide changes and at most once a second; `captureView` is pure, so
 * node tests drive it. The scene card comes with task 3.33.
 * @module sim/inspectorCompCapture
 */
import SimState from '#store/SimState.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { nuclideText, superscript } from '#sim/nuclideFormat.js';

/** Why the scaled cross sections are an Illustrative_Marker quantity. */
export const SCALE_WHY =
  'Cross sections × k (the cross-section scale), so that captures happen within seconds in a box a ' +
  'few nanometres wide: the capture rates are illustrative. The split of a capture’s energy over ' +
  '1–3 γ rays is illustrative too.';
/** Where σ comes from. */
export const SIGMA_TITLE =
  'Thermal (2200 m/s, 0.0253 eV) neutron absorption cross section, V. F. Sears, Neutron News 3 ' +
  '(1992), via NIST NCNR; σ falls as 1/v, so slower neutrons are captured more often.';
const CHANNEL = { np: '(n,p)', na: '(n,α)', nf: 'fission' };
/** Refetch the record at most this often (ms). */
const REFRESH_MS = 1000;

/** `k` as text: 5×10⁶, 10¹², 250. @param {number} k */
export function scaleText(k) {
  if (k >= 1e4 && Number.isFinite(k)) {
    const e = Math.floor(Math.log10(k));
    const m = Number((k / 10 ** e).toPrecision(2));
    return m === 1 ? `10${superscript(e)}` : `${m}×10${superscript(e)}`;
  }
  return String(Number(k.toPrecision(3)));
}

/** σ in barns as text: 0.333 b, 6.15 b, 2.59×10⁵ b. @param {number} b */
export const barnText = (b) => `${b >= 1e4 ? scaleText(b) : String(Number(b.toPrecision(3)))} b`;

/**
 * The line of a `captureInfo` record (of the shown nuclide), or a dash while
 * there is none (no worker yet, or the layer off).
 * @param {any} info
 * @returns {{ text: string, title: string, illustrative: boolean, why: string }}
 */
export function captureView(info) {
  const off = { text: 'n capture: —', title: SIGMA_TITLE, illustrative: false, why: SCALE_WHY };
  if (typeof info?.scale !== 'number') return off;
  const k = Number(info.scale);
  const scaled = k !== 1;
  const row = info.row;
  let text;
  if (!row) text = 'n capture: no thermal data, not captured';
  else if (row.limit) text = `n capture: σ < ${barnText(row.sigma)} (upper limit), not captured`;
  else if (row.channel !== 'ng')
    text = `absorbs neutrons by ${CHANNEL[row.channel]}, not simulated yet`;
  else text = `n capture: σ ${barnText(row.sigma)}${scaled ? ` × ${scaleText(k)}` : ''}`;
  const count = info.captured ? ` · ${info.captured} capture${info.captured === 1 ? '' : 's'}` : '';
  const l = info.last;
  const last = l?.here ? `; last ${lastText(l)}` : '';
  const kText = scaled ? `cross sections ×${scaleText(k)}` : 'tabulated cross sections';
  return {
    text: `${text}${count}${last}`,
    title: `${SIGMA_TITLE} ${kText}.`,
    illustrative: scaled,
    why: SCALE_WHY,
  };
}

/** "¹²⁷I + n → ¹²⁸I, 6.83 MeV in 2 γ" of a Capture_Event record. @param {any} l */
export function lastText(l) {
  const out = l.n_gamma ? `${(l.e_star_kev / 1e3).toFixed(2)} MeV in ${l.n_gamma} γ` : 'breaks up';
  return `${nuclideText(l.z0, l.n0)} + n → ${nuclideText(l.z1, l.n1)}, ${out}`;
}

/** @type {{ key: string, at: number, info: any, busy: boolean }} */
const cache = { key: '', at: -Infinity, info: null, busy: false };

/**
 * The capture line of the shown atom (`id`, composition `c`) from the last
 * record, asking the Sim_Worker for a new one, while the Subatomic_Layer is
 * on, when the nuclide changed or a second passed; `again` renders the
 * section once the reply lands. With the layer off it shows a dash.
 * @param {number} id @param {{ z: number, n: number }} c @param {() => void} again
 */
export function captureLine(id, c, again) {
  const key = `${id}:${c.z}:${c.n}`;
  const now = Date.now();
  const client = SimState.subatomic === true ? bridge.client : null;
  if (typeof client?.request !== 'function') return captureView(null);
  if (!cache.busy && (cache.key !== key || now - cache.at > REFRESH_MS)) {
    cache.busy = true;
    Promise.resolve(client.request('captureInfo', { id, z: c.z, n: c.n }))
      .then((info) => Object.assign(cache, { key, at: Date.now(), info }))
      .catch(() => Object.assign(cache, { key, at: Date.now(), info: null }))
      .finally(() => {
        cache.busy = false;
        again();
      });
  }
  return captureView(cache.key === key ? cache.info : null);
}
