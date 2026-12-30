/**
 * Lab_Picker — responsive sheet (side ≥ 768 px landscape, bottom otherwise).
 * Design Component 4 / guided-labs task 1.15.
 * @module components/organisms/lab-picker
 */
import { define, html, dispatch } from 'hybrids';
import { EXPERIMENT_CATALOG } from '#data/experimentCatalog.js';
import { allEntries } from '#sim/pickerEntries.js';
import { pickerSections } from '#sim/pickerSections.js';
import { currentEntry } from '#sim/experimentState.js';
import { pickerTemplate } from './labPickerTemplate.js';

const MQ = '(min-width: 768px) and (orientation: landscape)';
const openers = new WeakMap();

export function openLabPicker(host, opener = host.ownerDocument.activeElement) {
  openers.set(host, opener);
  host.open = true;
}

function closeAndReturn(host) {
  host.open = false;
  const back = openers.get(host);
  openers.delete(host);
  if (back instanceof HTMLElement && back.isConnected) back.focus();
}

function onOpenChange(host, open, last) {
  if (open) {
    host._shape = window.matchMedia(MQ).matches ? 'side' : 'bottom';
    queueMicrotask(() => host.querySelector('.lp-sheet')?.focus({ preventScroll: true }));
  } else if (last) closeAndReturn(host);
  if (open || last) dispatch(host, 'lab-picker-toggle', { bubbles: true, detail: { open } });
}

function bindMq(host, _key) {
  const mq = window.matchMedia(MQ);
  const fn = () => {
    if (host.open) host._shape = mq.matches ? 'side' : 'bottom';
  };
  mq.addEventListener('change', fn);
  return () => mq.removeEventListener('change', fn);
}

function bindEscape(host, key) {
  const fn = (e) => {
    if (host[key] && e.key === 'Escape') closeAndReturn(host);
  };
  document.addEventListener('keydown', fn);
  return () => document.removeEventListener('keydown', fn);
}

export default define({
  tag: 'lab-picker',
  open: { value: false, reflect: true, connect: bindEscape, observe: onOpenChange },
  query: '',
  filterKind: '',
  filterDiff: '',
  filterTag: '',
  _shape: { value: 'side', connect: bindMq },
  _entries: () => allEntries({ catalog: EXPERIMENT_CATALOG }),
  sections: ({ query, filterKind, filterDiff, filterTag, _entries }) =>
    pickerSections(
      _entries,
      { query, kind: filterKind, difficulty: filterDiff, tag: filterTag },
      { activeId: currentEntry().id },
    ),
  render: {
    value: (host) => (host.open ? pickerTemplate(host, (h) => closeAndReturn(h)) : html``),
    shadow: false,
  },
});
