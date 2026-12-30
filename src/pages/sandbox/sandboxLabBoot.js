/**
 * Lab_Boot: replaces the two loadPreset('hf_water') calls in sandbox-view.js.
 * Reads the fragment and progress, fetches the Starter_Lab, and either starts
 * a lab or falls back to the plain hf_water preset.
 * Design Component 18 / guided-labs task 3.24.
 * @module pages/sandbox/sandboxLabBoot
 */
import { loadPreset } from '#sim/presets.js';
import { loadProgress } from '#sim/labProgress.js';
import { bootChoice } from '#sim/labBootChoice.js';
import { startLab } from './sandboxLab.js';

const STARTER_URL = '/data/labs/make-water.qaslab.json';
const FALLBACK_ID = 'hf_water';

let _starterPkg = null;
let _fetchPromise = null;

/** Prefetch the Starter_Lab package during the app boot stage. */
export function prefetchStarter() {
  if (_fetchPromise) return _fetchPromise;
  _fetchPromise = fetch(STARTER_URL)
    .then((r) => (r.ok ? r.json() : null))
    .then((pkg) => {
      _starterPkg = pkg;
      return pkg;
    })
    .catch(() => {
      console.warn('[lab-boot] starter fetch failed, using fallback');
      return null;
    });
  return _fetchPromise;
}

/**
 * Boot the lab or fall back to hf_water.
 * Returns the load promise that the Startup_Loader's scene Boot_Stage waits on.
 */
export async function labBoot() {
  await _fetchPromise; // ensure prefetch has settled before reading _starterPkg
  const progress = loadProgress();
  const starterOk = Boolean(_starterPkg);
  const choice = bootChoice({
    hash: typeof location !== 'undefined' ? location.hash : '',
    progress,
    starterOk,
  });

  if (choice.kind === 'starter' && _starterPkg) {
    startLab(_starterPkg);
    return loadPreset(_starterPkg.scene?.builtin ?? FALLBACK_ID);
  }

  if (choice.kind === 'welcome') {
    _showWelcomeBack(choice.id, progress);
  }

  // share handled by sandboxLabShare (Phase C); plain falls through
  return loadPreset(FALLBACK_ID);
}

function _showWelcomeBack(labId, progress) {
  const card = document.querySelector('welcome-back');
  if (!card) return;
  const entry = progress.labs[labId];
  card.labId = labId;
  card.labTitle = entry?.title ?? labId;
  card.hidden = false;
}
