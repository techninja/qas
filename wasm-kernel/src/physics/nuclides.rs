// Nuclide_Table (subatomic-expansion Req 7, design D8, task 1.4).
//
// The tables are generated: `scripts/tables/subatomic/build.js` writes
// `reference/nuclides.subatomic.v1.json` (the single source, with per-entry
// citations and uncertainties) and `src/tables/nuclides.inc` from AME2020,
// NUBASE2020 and ENSDF (IAEA LiveChart); `scripts/tables/subatomic/check.js`
// fails when the include differs from the JSON. Nothing in the step loop
// reads these tables yet; the Atom_Composition model (task 1.6) and the
// Decay_Engine (task 3.2) do.
//
// Layout: `NUCLIDES` sorted by (Z, A, isomer); each radioactive entry owns
// `n_modes` consecutive `DECAY_MODES`, each mode `n_levels` consecutive
// `DECAY_LEVELS` (the daughter levels it feeds, branch = fraction of the
// mode), and each level `n_gammas` consecutive `GAMMAS_KEV` (its dominant γ
// cascade) and, for β⁻/β⁺, one `BETA_CDF` row. Energies in keV, masses in u
// (neutral atom), half-lives in s.

/// `half_life_s` of a stable Nuclide.
pub const STABLE: f64 = f64::INFINITY;
/// `DecayLevel::cdf` of a level with no β spectrum (EC, α, IT).
pub const NO_CDF: u16 = u16::MAX;
/// Samples of a β spectrum CDF: T = k·T_max/64, k = 0 … 64.
pub const BETA_CDF_POINTS: usize = 65;

/// Radioactive decay mode (Req 8.2).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DecayKind { BetaMinus, BetaPlus, ElectronCapture, Alpha, Isomeric }

/// One Nuclide: a (Z, N) ground state or isomer.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Nuclide {
    pub sym: &'static str,
    pub z: u8,
    pub n: u16,
    /// 0 = ground state, 1 = first isomer (`e_exc_kev` above it).
    pub isomer: u8,
    pub e_exc_kev: f64,
    /// Neutral-atom mass (u) and its uncertainty.
    pub mass_u: f64,
    pub mass_unc_u: f64,
    /// `STABLE` for a stable Nuclide (uncertainty 0 then).
    pub half_life_s: f64,
    pub half_life_unc_s: f64,
    /// Isotopic abundance (fraction); 0 when not primordial.
    pub abundance: f64,
    pub first_mode: u16,
    pub n_modes: u8,
}

/// One decay mode of a Nuclide.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct DecayMode {
    pub kind: DecayKind,
    /// Index of the daughter in `NUCLIDES`.
    pub daughter: u16,
    /// Fraction of all decays of the parent.
    pub branch: f64,
    pub q_kev: f64,
    pub q_unc_kev: f64,
    pub first_level: u16,
    pub n_levels: u8,
}

/// One daughter level fed by a decay mode.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct DecayLevel {
    pub e_kev: f64,
    /// Fraction of the mode's decays that feed this level.
    pub branch: f64,
    /// β endpoint (Q − E_level), α kinetic energy, or 0 (EC, IT).
    pub particle_kev: f64,
    pub first_gamma: u16,
    pub n_gammas: u8,
    /// Row of `BETA_CDF`, or `NO_CDF`.
    pub cdf: u16,
}

include!("../tables/nuclides.inc");

impl Nuclide {
    /// Mass number Z + N.
    pub fn a(&self) -> u16 { self.z as u16 + self.n }
    pub fn is_stable(&self) -> bool { self.n_modes == 0 }
    pub fn modes(&self) -> &'static [DecayMode] {
        let s: &'static [DecayMode] = &DECAY_MODES;
        &s[self.first_mode as usize..self.first_mode as usize + self.n_modes as usize]
    }
}

impl DecayMode {
    pub fn levels(&self) -> &'static [DecayLevel] {
        let s: &'static [DecayLevel] = &DECAY_LEVELS;
        &s[self.first_level as usize..self.first_level as usize + self.n_levels as usize]
    }
}

impl DecayLevel {
    pub fn gammas_kev(&self) -> &'static [f64] {
        let s: &'static [f64] = &GAMMAS_KEV;
        &s[self.first_gamma as usize..self.first_gamma as usize + self.n_gammas as usize]
    }
    pub fn cdf(&self) -> Option<&'static [f64; BETA_CDF_POINTS]> {
        if self.cdf == NO_CDF { None } else { Some(&BETA_CDF[self.cdf as usize]) }
    }
}

/// Index in `NUCLIDES` of the (Z, N) ground state, if tabulated.
pub fn find(z: u8, n: u16) -> Option<u16> { find_state(z, n, 0) }

/// Index in `NUCLIDES` of the (Z, N) state `isomer` (0 = ground), if tabulated.
pub fn find_state(z: u8, n: u16, isomer: u8) -> Option<u16> {
    NUCLIDES.iter().position(|e| e.z == z && e.n == n && e.isomer == isomer).map(|k| k as u16)
}

/// Index of the most abundant isotope of Z (the Natural_Mode neutron count,
/// Req 2.3), if the table has a primordial isotope of Z.
pub fn most_abundant(z: u8) -> Option<u16> {
    let mut best: Option<usize> = None;
    for (k, e) in NUCLIDES.iter().enumerate() {
        if e.z != z || e.isomer != 0 || e.abundance <= 0.0 { continue; }
        if best.map_or(true, |b| e.abundance > NUCLIDES[b].abundance) { best = Some(k); }
    }
    best.map(|k| k as u16)
}

/// Largest Z in the table (Req 4.3: every Z up to it must be representable).
pub fn max_z() -> u8 { NUCLIDES.iter().map(|e| e.z).max().unwrap_or(0) }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tritium_row_is_the_sourced_one() {
        let t = &NUCLIDES[find(1, 2).unwrap() as usize];
        assert_eq!((t.sym, t.a(), t.mass_u, t.mass_unc_u), ("H", 3, 3.01604928132, 8e-11));
        assert_eq!(t.half_life_s, 12.32 * (365.24219878 * 86400.0));
        let [m] = t.modes() else { panic!("one mode") };
        assert_eq!((m.kind, m.branch, m.q_kev, m.q_unc_kev), (DecayKind::BetaMinus, 1.0, 18.59202, 0.00006));
        let d = &NUCLIDES[m.daughter as usize];
        assert_eq!((d.sym, d.z, d.n, d.half_life_s), ("He", 2, 1, STABLE));
        let [l] = m.levels() else { panic!("one level") };
        assert_eq!((l.e_kev, l.particle_kev, l.gammas_kev().len()), (0.0, 18.59202, 0));
        let c = l.cdf().unwrap();
        assert_eq!((c[0], c[BETA_CDF_POINTS - 1]), (0.0, 1.0));
        assert!(c.windows(2).all(|w| w[0] <= w[1]));
    }

    #[test]
    fn natural_isotopes_and_isomers() {
        let ab = |z| { let e = &NUCLIDES[most_abundant(z).unwrap() as usize]; (e.sym, e.a()) };
        assert_eq!([ab(1), ab(2), ab(3), ab(6), ab(11), ab(19), ab(26)],
                   [("H", 1), ("He", 4), ("Li", 7), ("C", 12), ("Na", 23), ("K", 39), ("Fe", 56)]);
        let m = &NUCLIDES[find_state(11, 13, 1).unwrap() as usize];
        assert_eq!((m.e_exc_kev, m.modes().len()), (472.2074, 2));
        assert!(m.modes().iter().any(|x| x.kind == DecayKind::Isomeric
            && NUCLIDES[x.daughter as usize].isomer == 0 && x.levels()[0].gammas_kev() == [472.2023]));
        assert_eq!(find(6, 5), None);
        assert_eq!(max_z(), 84);
    }

    #[test]
    fn index_ranges_stay_inside_the_tables() {
        for e in NUCLIDES.iter() {
            for m in e.modes() {
                assert!((m.daughter as usize) < NUCLIDES.len());
                for l in m.levels() {
                    let _ = l.gammas_kev();
                    assert_eq!(l.cdf().is_some(), matches!(m.kind, DecayKind::BetaMinus | DecayKind::BetaPlus));
                }
            }
        }
    }
}
