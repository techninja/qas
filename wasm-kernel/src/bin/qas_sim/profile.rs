//! `--pair-profile A,B`: the pure two-atom pair energy curve of the active
//! `--config` (T3 "O–H bond energetics").
//!
//! Two atoms (A at the origin of a 4000 pm box, B at distance r along x), no
//! bonds seeded, no charges, no thermostat, as in
//! `tests/diag_water.rs` `pair_profiles`. For r from 790 pm down to 0.6·r0 in
//! 0.5 pm steps it calls `accumulate_forces` and writes one stdout row:
//!
//! `r_pm  pe_kj  f_kj_per_pm  u_eff_kj`
//!
//! - `pe_kj` is the kernel's reported potential energy `st.pe`.
//! - `f_kj_per_pm` is the x force on B (positive = repulsive).
//! - `u_eff_kj` is −∫F dr from 790 pm inward (trapezoid), the energy the
//!   dynamics actually feel; it can differ from `pe_kj` where forces and PE
//!   are not consistent (G15).
//!
//! A first `# pair=A-B config=<name> de=<param> r0=<param>` line names the
//! table parameters. The flag needs no scene or frame count and changes no
//! other output.

use std::io::Write;
use wasm_kernel::layout::{el_mass, EL_SYMS};
use wasm_kernel::physics::*;
use wasm_kernel::scenes::{EL_TABLE, PAIR_TABLE};

/// Largest separation of the profile (pm), beyond the pair cutoffs.
pub const R_FAR: f64 = 790.0;
/// Step (pm).
pub const DR: f64 = 0.5;

/// Element index of `sym` in `EL_SYMS`.
pub fn element(sym: &str) -> Result<usize, String> {
    EL_SYMS.iter().position(|&s| s == sym).ok_or_else(|| {
        format!("--pair-profile: unknown element '{sym}'; valid: {}", EL_SYMS.join(","))
    })
}

/// Parse `A,B` into two element indices.
pub fn parse_pair(v: &str) -> Result<(usize, usize), String> {
    let (a, b) = v.split_once(',').ok_or_else(|| format!("--pair-profile needs A,B, got '{v}'"))?;
    Ok((element(a.trim())?, element(b.trim())?))
}

/// Empty 4000 pm box under `cfg`: tables loaded, no thermostat (also used by `path.rs`).
pub fn new_state(cfg: &'static KernelConfig) -> State {
    let mut st = State::new();
    st.cfg = cfg;
    st.align = cfg.align;
    st.el_table[..EL_TABLE.len()].copy_from_slice(&EL_TABLE);
    st.load_pair_table(&PAIR_TABLE);
    st.width_pm = 4000.0; st.height_pm = 4000.0; st.depth_pm = 4000.0; st.pad_pm = 75.0;
    st.bath_temp = 298.0;
    set_gamma(&mut st, 0.0);
    st
}

/// Add one atom of element `el` at (x, 2000, 0) with zero velocity; returns its slot.
pub fn add_atom(st: &mut State, el: usize, x: f64) -> usize {
    let slot = (0..MAX_ATOMS).find(|&k| !st.active[k]).expect("free slot");
    let b = slot * ATOM_STRIDE;
    let eb = el * EL_STRIDE;
    st.atoms[b..b + 14].copy_from_slice(&[x, 2000.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        el_mass(el), 0.0, st.el_table[eb], st.el_table[eb + 1], st.bath_temp]);
    st.reax[slot * REAX_STRIDE..slot * REAX_STRIDE + 3]
        .copy_from_slice(&[st.el_table[eb + 2], st.el_table[eb + 3], st.el_table[eb + 4]]);
    st.el_idx[slot] = el;
    st.active[slot] = true;
    st.rebuild_slots();
    slot
}

/// `(de, r0)` table parameters and the rows `(r, pe, f, u_eff)`, r descending.
pub fn profile(cfg: &'static KernelConfig, a: usize, b: usize) -> (f64, f64, Vec<[f64; 4]>) {
    let (de, r0, ..) = pair_params(&new_state(cfg), a, b);
    let mut rows: Vec<[f64; 4]> = Vec::new();
    let mut r = R_FAR;
    while r >= 0.6 * r0 {
        let mut st = new_state(cfg);
        add_atom(&mut st, a, 2000.0);
        let j = add_atom(&mut st, b, 2000.0 + r);
        st.pe_on = true;
        accumulate_forces(&mut st);
        let f = st.atoms[j * ATOM_STRIDE + 6];
        let u = match rows.last() { Some(p) => p[3] + 0.5 * (f + p[2]) * DR, None => 0.0 };
        rows.push([r, st.pe, f, u]);
        r -= DR;
    }
    (de, r0, rows)
}

/// Write the profile for `cfg` and pair `(a, b)` to `out`.
pub fn run(cfg: &'static KernelConfig, a: usize, b: usize, out: &mut dyn Write) -> Result<(), String> {
    let (de, r0, rows) = profile(cfg, a, b);
    let w = |e: std::io::Error| format!("write failed: {e}");
    writeln!(out, "# pair={}-{} config={} de={de} r0={r0}", EL_SYMS[a], EL_SYMS[b], cfg.name).map_err(w)?;
    writeln!(out, "r_pm\tpe_kj\tf_kj_per_pm\tu_eff_kj").map_err(w)?;
    for [r, pe, f, u] in rows {
        writeln!(out, "{r:.1}\t{pe:.6}\t{f:.6}\t{u:.6}").map_err(w)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_pair_accepts_symbols_and_rejects_unknown() {
        assert_eq!(parse_pair("H,O").unwrap(), (0, 3));
        assert!(parse_pair("H").is_err());
        assert!(parse_pair("H,Xx").is_err());
    }

    #[test]
    fn baseline_h_o_profile_has_a_well_and_u_eff_matches_force() {
        let (_, r0, rows) = profile(DEFAULT_CONFIG, 0, 3);
        assert!(rows.len() > 100);
        assert_eq!(rows[0][3], 0.0);
        let (k, umin) = rows.iter().enumerate()
            .fold((0, f64::MAX), |m, (k, r)| if r[3] < m.1 { (k, r[3]) } else { m });
        assert!(umin < 0.0, "no attractive well");
        assert!((rows[k][0] - r0).abs() < 0.5 * r0, "well far from r0");
        // Trapezoid: consecutive u differ by the mean force times DR.
        let d = rows[k][3] - rows[k - 1][3];
        assert!((d - 0.5 * (rows[k][2] + rows[k - 1][2]) * DR).abs() < 1e-9);
    }
}
