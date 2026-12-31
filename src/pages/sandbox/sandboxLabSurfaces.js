/**
 * Wires the Lab_Summary card and Welcome_Back_Card to their events.
 * Called from initLabWire after DOM ready.
 * Design Components 16, 18 / guided-labs task 3.28.
 * @module pages/sandbox/sandboxLabSurfaces
 */
import { celebrate } from './sandboxLabCelebrate.js';
import { startLab } from './sandboxLab.js';
import { loadProgress } from '#sim/labProgress.js';
import { loadPreset } from '#sim/presets.js';
import { LAB_LIST } from '#data/labs/labList.js';

/** Wire the summary card and welcome-back card. Call once after DOM ready. */
export function initLabSurfaces() {
  document.addEventListener('lab-complete', _onComplete);
  document.addEventListener('lab-summary:next', _onNext);
  document.addEventListener('lab-summary:replay', _onReplay);
  document.addEventListener('lab-summary:keep', _onKeep);
  document.addEventListener('lab-summary:pick', _onPick);
  document.addEventListener('welcome-back:continue', _onWelcomeContinue);
  document.addEventListener('welcome-back:pick', _onPick);
  document.addEventListener('welcome-back:free', _onKeep);
}

function _onComplete(e) {
  celebrate(undefined, undefined);
  const summary = document.getElementById('labSummary');
  if (!summary) return;
  summary.lab = e.detail?.lab ?? null;
  summary.timeTakenMs = 0;
  summary.hidden = false;
}

function _onNext(e) {
  _hideSummary();
  const lab = e.detail?.lab;
  if (!lab) return;
  const idx = LAB_LIST.indexOf(lab.id ?? '');
  const nextId = idx >= 0 ? LAB_LIST[idx + 1] : null;
  if (nextId)
    fetch(`/data/labs/${nextId}.qaslab.json`)
      .then((r) => r.json())
      .then((pkg) => startLab(pkg))
      .catch(() => {});
}

function _onReplay(e) {
  _hideSummary();
  const lab = e.detail?.lab;
  if (lab) startLab({ lab, scene: lab.scene ?? { builtin: 'hf_water' }, layers: lab.layers ?? {} });
}

function _onKeep() {
  _hideSummary();
}

function _onPick() {
  _hideSummary();
  document.dispatchEvent(
    new CustomEvent('toolbar-action', { detail: { key: 'lab' }, bubbles: true }),
  );
}

function _onWelcomeContinue(e) {
  _hideWelcome();
  const progress = loadProgress();
  const id = e.detail?.id;
  if (!id) return;
  // Load the lab package from labList (deferred); for now load the scene preset
  const entry = progress.labs[id];
  if (entry) loadPreset(id).catch(() => loadPreset('hf_water'));
}

function _hideSummary() {
  const el = document.getElementById('labSummary');
  if (el) el.hidden = true;
}

function _hideWelcome() {
  const el = document.getElementById('welcomeBack');
  if (el) el.hidden = true;
}
