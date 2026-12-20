/** Neutron-activation and superheavy-chain catalog records. */
import { clockWhy } from "./experimentCatalogSubatomicClock.js";

export const ACTIVATION_EXPERIMENTS = [
  {
    id: "neutron_activation",
    name: "Neutron activation: ¹²⁷I + n → ¹²⁸I → ¹²⁸Xe",
    layman: "Make iodine radioactive with neutrons",
    icon: "☢️",
    equation: "¹²⁷I + n → ¹²⁸I + γ → ¹²⁸Xe⁺ + e⁻ + ν̄",
    dH: "−863400000",
    tags: [
      "subatomic",
      "radioactive",
      "neutron capture",
      "beta decay",
      "isotopes",
      "nuclear",
    ],
    decayClock: {
      scale: 3.33e15,
      nuclide: "I-128",
      halfLife: "24.99 m",
      shownS: 5,
    },
    crossSection: { scale: 1e8 },
    marker: {
      text: "decay clock ×3.3×10¹⁵ · cross sections ×10⁸",
      why:
        `${clockWhy("3.3×10¹⁵", "iodine-128’s 25 minutes", "5 s")} ` +
        "Neutron capture cross sections are 10⁸ times the measured ones (¹²⁷I: 6.15 b), so that " +
        "captures happen within seconds in a box a few nanometres wide: the capture rate is illustrative.",
    },
    desc:
      "Iodine molecules (I₂) and a source of slow neutrons on the left. The neutrons come from the " +
      "marked block at the left edge of the box, a moderated source that sends out one thermal " +
      "neutron (about 26 meV) every 0.75 s at 1× speed, in any direction; the Scene beam toggle " +
      "under Source stops it. When an iodine-127 nucleus " +
      "catches a neutron it becomes iodine-128 and flashes γ rays, whose kick throws the atom out of " +
      "its molecule. Iodine-128 is radioactive: it shoots out an electron and becomes xenon, or now " +
      "and then (7 %) takes in an electron and becomes tellurium. Its half-life is 25 minutes; the " +
      "decay clock runs 3.3×10¹⁵ times faster, so half of it is gone in about 5 s at 1× speed.",
  },
  {
    id: "superheavy_chain",
    name: "Superheavy α chain ²⁹⁴Og → ²⁹⁰Lv → ²⁸⁶Fl → ²⁸²Cn",
    layman: "Watch the heaviest element decay",
    icon: "☢️",
    equation: "²⁹⁴Og → ²⁹⁰Lv + α → ²⁸⁶Fl + 2α → ²⁸²Cn + 3α",
    dH: "−3205200000",
    tags: [
      "subatomic",
      "radioactive",
      "alpha decay",
      "decay chain",
      "superheavy",
      "nuclear",
    ],
    decayClock: {
      scale: 1.44e11,
      nuclide: "Fl-286",
      halfLife: "130 ms",
      shownS: 10,
    },
    marker: { text: 'decay clock ×1.4×10¹¹', why: clockWhy('1.4×10¹¹', 'flerovium-286’s 130 ms', '10 s') }, // prettier-ignore
    desc:
      "12 atoms of oganesson-294, the heaviest element known. Each shoots out an α particle and " +
      "becomes livermorium-290, then flerovium-286, then copernicium-282. About five ²⁹⁴Og atoms " +
      "have ever been observed, so these twelve are a thought experiment. In nature the chain ends " +
      "when ²⁸⁶Fl or ²⁸²Cn splits by fission. Fission is not modelled here, so ²⁸²Cn stays. The " +
      "simulation runs far slower than real time, and the decay clock runs 1.4×10¹¹ times faster: " +
      "flerovium’s 130 ms half-life shows as about 10 s at 1× speed, livermorium’s 9 ms as 0.7 s " +
      "and oganesson’s 0.7 ms as a twentieth of a second.",
  },
];
