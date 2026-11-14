/**
 * Thermal domain classification and temperature formatting.
 * @module utils/thermalDomain
 */

/**
 * @param {number} tempK
 * @returns {{ name:string, badgeClass:string, desc:string, wikiUrl:string }}
 */
export function getThermalDomain(tempK) {
  if (tempK <= 5)
    return {
      name: 'Bose–Einstein Condensate',
      badgeClass:
        'text-[11px] mono font-bold uppercase px-2 py-0.5 rounded bg-indigo-500/25 text-indigo-200 border border-indigo-400/50',
      desc: 'Macroscopic quantum ground state (~0 K): kinetic drift collapses and de Broglie matter waves expand into a coherent superfluid halo.',
      wikiUrl: 'https://en.wikipedia.org/wiki/State_of_matter',
    };
  if (tempK <= 190)
    return {
      name: 'Cryogenic Trap',
      badgeClass:
        'text-[11px] mono font-bold uppercase px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40',
      desc: 'Ultracold molecular regime: sluggish translational drift; even weak halogen bonds (F–F at 155 kJ/mol) stay locked inside deep Morse wells.',
      wikiUrl: 'https://en.wikipedia.org/wiki/State_of_matter',
    };
  if (tempK <= 380)
    return {
      name: 'Room Temperature',
      badgeClass:
        'text-[11px] mono font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40',
      desc: 'Standard ambient thermal bath: water molecules stabilize, proton transfer equilibria operate smoothly, and covalent bonds vibrate near zero-point r₀.',
      wikiUrl: 'https://en.wikipedia.org/wiki/Water',
    };
  if (tempK <= 1400)
    return {
      name: 'Excited Thermal Gas',
      badgeClass:
        'text-[11px] mono font-bold uppercase px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40',
      desc: 'High-velocity gas collisions: weak bonds (F–F 155 kJ/mol, Cl–Cl 240 kJ/mol) vibrate violently and begin thermally dissociating into radicals.',
      wikiUrl: 'https://en.wikipedia.org/wiki/Bond_dissociation_energy',
    };
  if (tempK <= 3800)
    return {
      name: 'Thermal Pyrolysis',
      badgeClass:
        'text-[11px] mono font-bold uppercase px-2 py-0.5 rounded bg-orange-500/25 text-orange-300 border border-orange-500/50',
      desc: 'Bond-dissociation regime: extreme kinetic energy overcomes Morse potential barriers (327–565 kJ/mol), snapping molecules into free atoms.',
      wikiUrl: 'https://en.wikipedia.org/wiki/Bond_dissociation_energy',
    };
  return {
    name: 'Super Plasma',
    badgeClass:
      'text-[11px] mono font-bold uppercase px-2 py-0.5 rounded bg-rose-500/30 text-rose-200 border border-rose-400/60 animate-pulse',
    desc: 'Total bond dissociation & thermal ionization: no chemical bonds survive! Electrons strip into an electrified plasma soup—while Argon still refuses to bond.',
    wikiUrl: 'https://en.wikipedia.org/wiki/Plasma_(physics)',
  };
}

const LOG_MIN = Math.log10(0.5); // ~0 K floor
const LOG_MAX = Math.log10(8000);

/** Convert linear slider position (0–1000) → K */
export function sliderToK(pos) {
  if (pos <= 0) return 0;
  return Math.round(Math.pow(10, LOG_MIN + (pos / 1000) * (LOG_MAX - LOG_MIN)));
}

/** Convert K → linear slider position (0–1000) */
export function kToSlider(k) {
  if (k <= 0) return 0;
  return Math.round(((Math.log10(Math.max(0.5, k)) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * 1000);
}

/**
 * @param {number} tempK
 * @returns {string}
 */
export function formatTempUnits(tempK) {
  if (tempK <= 0) return '0.001 K · -273.15°C · -459.67°F';
  const c = Math.round(tempK - 273.15);
  const f = Math.round((tempK - 273.15) * 1.8 + 32);
  return `${tempK} K · ${c}°C · ${f}°F`;
}
