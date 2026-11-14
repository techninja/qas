/**
 * Reaction entry point — re-exports activated reactions, owns proton tunneling.
 * @module sim/reactions
 */

import SimState from '#store/SimState.js';
import { ELEMENTS } from '#data/elements.js';
import { getAtomById, getAtomBonds } from '#sim/atomManager.js';
import { createBond, addReactionLog } from '#sim/bondManager.js';
import { playQuantumSound } from '#utils/audioSynth.js';

export { checkAndRunActivatedReactions } from '#sim/reactionRules.js';

export function triggerProtonTunneling() {
  const oAtoms = SimState.atoms.filter((a) => a.symbol === 'O');
  for (let i = 0; i < SimState.bonds.length; i++) {
    const b = SimState.bonds[i],
      a1 = getAtomById(b.a),
      a2 = getAtomById(b.b);
    if (!a1 || !a2) continue;
    const isHX =
      (a1.symbol === 'H' && (a2.symbol === 'F' || a2.symbol === 'Cl')) ||
      (a2.symbol === 'H' && (a1.symbol === 'F' || a1.symbol === 'Cl'));
    if (isHX && oAtoms.length > 0) {
      const h = a1.symbol === 'H' ? a1 : a2,
        x = a1.symbol === 'H' ? a2 : a1,
        tO = oAtoms[0];
      SimState.bonds.splice(i, 1);
      x.charge = -1;
      x.electrons = ELEMENTS[x.symbol].Z + 1;
      h.charge = +1;
      h.electrons = 0;
      h.x = tO.x + (Math.random() - 0.5) * 40;
      h.y = tO.y - 48;
      createBond(tO, h, true);
      tO.charge = +1;
      h.charge = 0;
      playQuantumSound('tunnel', 320);
      addReactionLog(`H${x.symbol}+H₂O⇌H₃O⁺+${x.symbol}⁻`, -48, 'Proton Transfer');
      return;
    }
  }
  const fp = SimState.atoms.find(
    (a) => a.symbol === 'H' && a.charge > 0 && getAtomBonds(a.id).length === 0,
  );
  if (fp && oAtoms.length > 0) {
    fp.x = oAtoms[0].x + 42;
    fp.y = oAtoms[0].y - 42;
    createBond(oAtoms[0], fp, true);
    playQuantumSound('tunnel', 300);
    addReactionLog('H⁺+H₂O→H₃O⁺', -165, 'Solvation');
  }
}
