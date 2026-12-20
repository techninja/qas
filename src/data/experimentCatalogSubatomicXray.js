/** X-ray-tube Experiment_Catalog entry (subatomic task 7.6, Req 16.4, 16.5). */
export const XRAY_TUBE_EXPERIMENT = Object.freeze({
  id: "xray_tube",
  name: "Copper X-ray tube: lines and continuum",
  layman: "Fire electrons at a copper target",
  icon: "〽️",
  equation: "e⁻ + Cu → e⁻ + Cu⁺ + X-ray photons",
  dH: "0",
  tags: ["subatomic", "x-ray", "electron beam", "spectrum", "copper"],
  xrayTube: true,
  marker: {
    text: "rates, cross sections and continuum illustrative",
    why: "The copper Kα and Kβ energies are sourced. The 100 pm encounter geometry stands in for interaction cross sections; the Range_Scale ×5×10⁸, nearest-atom material and deposition, single-vacancy K-shell model, 85:15 Kα/Kβ choice, 5×5 target and one-electron-per-frame beam, and uniform bremsstrahlung shape are illustrative.",
  },
  desc: "A steady 100 keV electron beam strikes a copper-63 target. Decelerating electrons emit a broad bremsstrahlung continuum, while inner-shell vacancies emit copper Kα and Kβ lines near 8.05 and 8.91 keV. Use Radiation → Spectra for the Spectrum view; Energy shows the same photon births on its energy axis. X-rays are invisible, so rays use the labelled cyan-white X-ray stand-in palette.",
});
