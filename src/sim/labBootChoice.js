/**
 * Pure boot decision: given the address fragment and stored progress,
 * choose exactly one of: share, starter, welcome, or plain.
 * Design Component 18 / guided-labs task 3.24.
 * Property 19: Boot chooses exactly one path.
 * @module sim/labBootChoice
 */

/**
 * @param {{ hash: string, progress: object, starterOk: boolean }} opts
 * @returns {{ kind: 'share', value: string }
 *          | { kind: 'starter' }
 *          | { kind: 'welcome', id: string }
 *          | { kind: 'plain' }}
 */
export function bootChoice({ hash, progress, starterOk }) {
  // 1. Share link takes precedence
  if (typeof hash === 'string') {
    const frag = hash.startsWith('#') ? hash.slice(1) : hash;
    if (frag.startsWith('lab=') || frag.startsWith('pkg=')) return { kind: 'share', value: frag };
  }

  // 2. First visit → starter lab
  if (!progress?.firstVisitDone) {
    if (starterOk) return { kind: 'starter' };
    return { kind: 'plain' };
  }

  // 3. Unfinished lab → welcome back
  const last = progress?.last;
  if (last && typeof last === 'string') {
    const entry = progress?.labs?.[last];
    if (entry && !entry.done) return { kind: 'welcome', id: last };
  }

  // 4. Default
  return { kind: 'plain' };
}
