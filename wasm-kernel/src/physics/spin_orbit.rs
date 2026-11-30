// QAS physics — spin–orbit term of the `so-quench` preset (Req 39, design
// D24 / Component 22).
//
// E_SO = −Σᵢ (ε_atom·S(x_atom,i) + ε_OH·S(x_OH,i)) over the Spin_Orbit_Centres
// (elements with a non-zero `SO_EPS` entry). With bᵢ = Σⱼ BO_ij (the bond
// order the overcoordination sum `bo_sum` uses) and bᵢᴴ its part to H
// partners, the added bond orders are x_atom = bᵢ and, for O only,
// x_OH = |bᵢᴴ − 1| + (bᵢ − bᵢᴴ). S(x) is 1 for x ≤ p, 0 for x ≥ q, and the
// C² smootherstep 1 − (10u³ − 15u⁴ + 6u⁵), u = (x − p)/(q − p), between.
//
// Forces are the exact negative gradient through dBO_ij/dr: each pair (i, j)
// gets the pair force (∂E/∂BO_ij)·dBO_ij/dr along the bond, the same
// convention as the overcoordination force in `forces.rs`. The pair-table
// D_e rebase Δ = ε_A + ε_B − ε_AB (`rebase_de`) is applied by
// `State::apply_pair_overrides`. Neither is used unless `cfg.spin_orbit` is
// `SpinOrbit::Quench` (Req 39.12).
use super::config::SpinOrbit;
use super::forces::taper_for;
use super::pair;
use super::scratch::PairGeom;
use super::so_eps::SO_EPS;
use super::types::*;

/// Switching factor S(x) and dS/dx for plateau `p` and Quench_Bond_Order `q`.
#[inline]
pub fn switch(x: f64, p: f64, q: f64) -> (f64, f64) {
    if x <= p { return (1.0, 0.0); }
    if x >= q { return (0.0, 0.0); }
    let w = q - p;
    let u = (x - p) / w;
    let u2 = u * u;
    let s = 1.0 - u2 * u * (10.0 - 15.0 * u + 6.0 * u2);
    let ds = -30.0 * u2 * (1.0 - u) * (1.0 - u) / w;
    (s, ds)
}

/// True when element `el` is a Spin_Orbit_Centre (atom or OH state with ε > 0).
#[inline]
pub fn is_centre(el: usize) -> bool {
    SO_EPS[el].so_atom_kj > 0.0 || SO_EPS[el].so_oh_kj > 0.0
}

/// ε of the diatomic A–B (kJ/mol): OH X ²Π for O–H, else 0 (closed-shell or
/// Σ diatomics have no first-order splitting).
#[inline]
pub fn eps_diatomic(a: usize, b: usize) -> f64 {
    if a == 0 { SO_EPS[b].so_oh_kj } else if b == 0 { SO_EPS[a].so_oh_kj } else { 0.0 }
}

/// Well-depth rebase Δ = ε_A + ε_B − ε_AB added to the pair-table D_e of
/// every bonding pair under `so-quench` (Req 39.7), so that the diatomic
/// dissociation energy to the lowest fine-structure levels is unchanged.
#[inline]
pub fn rebase_de(a: usize, b: usize) -> f64 {
    SO_EPS[a].so_atom_kj + SO_EPS[b].so_atom_kj - eps_diatomic(a, b)
}

/// Bond order of pair (i, j) at distance r as `forces.rs` adds it to
/// `bo_sum` (tapered BO_σ under `morse-taper`, plus BO_π under
/// `valence-pi`), and its derivative d/dr.
#[inline]
fn valence_bo(st: &State, i: usize, j: usize, ei: usize, ej: usize, r: f64) -> (f64, f64) {
    let (_, r0_pt, _, noble, r_pi, p_bo3, p_bo4) = pair_params(st, ei, ej);
    if noble { return (0.0, 0.0); }
    let r0 = morse_override(st, i, j).map_or(r0_pt, |o| o.1);
    let (bs, ds) = if st.cfg.morse_taper {
        let (ts, te) = taper_for(st, ei, ej);
        pair::bond_order_sigma_tapered(r, r0, ts, te)
    } else {
        let b = bond_order_sigma(r, r0);
        (b, if r <= r0 || b == 0.0 { 0.0 } else { -2.0 * ABO * ((r - r0) / r0) / r0 * b })
    };
    if st.cfg.valence_pi {
        (bs + bond_order_pi(r, r_pi, p_bo3, p_bo4), ds + pair::bond_order_pi_deriv(r, r_pi, p_bo3, p_bo4))
    } else { (bs, ds) }
}

/// Add the spin–orbit forces to `atoms[6..9]`, write `scratch.so_s` and
/// `scratch.so_e`, and return (virial Σ r·f contribution, E_SO). Returns
/// (0, 0) and touches nothing when `cfg.spin_orbit` is `None`.
pub fn accumulate(st: &mut State, pair_list: &[(u16, u16)], geom: &[PairGeom]) -> (f64, f64) {
    let SpinOrbit::Quench { plateau_bo: p, quench_bo: q } = st.cfg.spin_orbit else { return (0.0, 0.0) };
    let mut b = std::mem::take(&mut st.scratch.so_b);
    let mut g = std::mem::take(&mut st.scratch.so_g);
    let mut s = std::mem::take(&mut st.scratch.so_s);
    for &k in &st.slots { b[2 * k] = 0.0; b[2 * k + 1] = 0.0; }
    for (pi, &(i, j)) in pair_list.iter().enumerate() {
        let (i, j) = (i as usize, j as usize);
        let (ei, ej) = (st.el_idx[i], st.el_idx[j]);
        if !is_centre(ei) && !is_centre(ej) { continue; }
        let (bo, _) = valence_bo(st, i, j, ei, ej, geom[pi].r);
        if bo == 0.0 { continue; }
        b[2 * i] += bo; b[2 * j] += bo;
        if ej == 0 { b[2 * i + 1] += bo; }
        if ei == 0 { b[2 * j + 1] += bo; }
    }
    let mut e = 0.0;
    for &k in &st.slots {
        let eps = SO_EPS[st.el_idx[k]];
        let (bk, bh) = (b[2 * k], b[2 * k + 1]);
        if eps.so_atom_kj > 0.0 {
            let (sa, dsa) = switch(bk, p, q);
            e -= eps.so_atom_kj * sa;
            s[2 * k] = sa; g[3 * k] = -eps.so_atom_kj * dsa;
        } else { s[2 * k] = 0.0; g[3 * k] = 0.0; }
        if eps.so_oh_kj > 0.0 {
            let x = (bh - 1.0).abs() + (bk - bh);
            let (so, dso) = switch(x, p, q);
            e -= eps.so_oh_kj * so;
            let gd = -eps.so_oh_kj * dso;
            s[2 * k + 1] = so;
            g[3 * k + 1] = if bh >= 1.0 { gd } else { -gd };
            g[3 * k + 2] = gd;
        } else { s[2 * k + 1] = 0.0; g[3 * k + 1] = 0.0; g[3 * k + 2] = 0.0; }
    }
    // ∂E_SO/∂BO_ij of the centre in slot k whose partner has element `pe`.
    let dedb = |g: &[f64], k: usize, pe: usize| g[3 * k] + if pe == 0 { g[3 * k + 1] } else { g[3 * k + 2] };
    let mut w_vir = 0.0;
    for (pi, &(i, j)) in pair_list.iter().enumerate() {
        let (i, j) = (i as usize, j as usize);
        let (ei, ej) = (st.el_idx[i], st.el_idx[j]);
        if !is_centre(ei) && !is_centre(ej) { continue; }
        let gsum = dedb(&g, i, ej) + dedb(&g, j, ei);
        if gsum == 0.0 { continue; }
        let PairGeom { dx, dy, dz, r, .. } = geom[pi];
        let (_, db) = valence_bo(st, i, j, ei, ej, r);
        if db == 0.0 { continue; }
        let f = gsum * db;
        let (nx, ny, nz) = (dx / r, dy / r, dz / r);
        st.atoms[i*ATOM_STRIDE+6] += nx*f; st.atoms[i*ATOM_STRIDE+7] += ny*f; st.atoms[i*ATOM_STRIDE+8] += nz*f;
        st.atoms[j*ATOM_STRIDE+6] -= nx*f; st.atoms[j*ATOM_STRIDE+7] -= ny*f; st.atoms[j*ATOM_STRIDE+8] -= nz*f;
        w_vir -= r * f;
    }
    st.scratch.so_b = b;
    st.scratch.so_g = g;
    st.scratch.so_s = s;
    st.scratch.so_e = e;
    (w_vir, e)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn switch_limits_and_derivative() {
        let (p, q) = (0.1, 0.4);
        assert_eq!(switch(0.0, p, q), (1.0, 0.0));
        assert_eq!(switch(p, p, q), (1.0, 0.0));
        assert_eq!(switch(q, p, q), (0.0, 0.0));
        assert_eq!(switch(1.0, p, q), (0.0, 0.0));
        let mut last = 1.0;
        for k in 1..100 {
            let x = p + (q - p) * k as f64 / 100.0;
            let (sv, ds) = switch(x, p, q);
            assert!(sv <= last && ds <= 0.0);
            let h = 1e-6;
            let fd = (switch(x + h, p, q).0 - switch(x - h, p, q).0) / (2.0 * h);
            assert!((fd - ds).abs() < 1e-6, "x={x} fd={fd} ds={ds}");
            last = sv;
        }
    }
    #[test]
    fn rebase_values_match_design() {
        // H=0, O=3, Cl=9 in EL_SYMS.
        assert_eq!(rebase_de(0, 9), 3.5184);
        assert!((rebase_de(0, 3) - 0.1001).abs() < 1e-12);
        assert!((rebase_de(3, 0) - 0.1001).abs() < 1e-12);
        assert_eq!(rebase_de(3, 3), 2.0 * 0.9328);
        assert_eq!(rebase_de(9, 9), 2.0 * 3.5184);
        assert_eq!(rebase_de(0, 0), 0.0);
        assert!(is_centre(9) && is_centre(3) && !is_centre(0) && !is_centre(2));
    }
    fn loaded(cfg: &str) -> State {
        let mut st = State::new();
        st.set_config(cfg).unwrap();
        st.load_pair_table(&crate::scenes::PAIR_TABLE);
        st
    }
    #[test]
    fn rebase_applies_only_under_so_quench_and_is_undone() {
        let base = loaded("baseline");
        let so = loaded("so-quench");
        let k = |a: usize, b: usize| (a * N_ELEMENTS + b) * PAIR_STRIDE;
        assert_eq!(so.pair_table[k(0, 9)], base.pair_table[k(0, 9)] + 3.5184);
        assert_eq!(so.pair_table[k(0, 3)], base.pair_table[k(0, 3)] + rebase_de(0, 3));
        assert_eq!(so.pair_table[k(0, 0)], base.pair_table[k(0, 0)]);
        for p in 0..N_ELEMENTS * N_ELEMENTS {
            for c in 1..PAIR_STRIDE { assert_eq!(so.pair_table[p * PAIR_STRIDE + c], base.pair_table[p * PAIR_STRIDE + c]); }
        }
        let mut back = loaded("so-quench");
        back.set_config("baseline").unwrap();
        assert_eq!(back.pair_table.iter().map(|x| x.to_bits()).collect::<Vec<_>>(),
                   base.pair_table.iter().map(|x| x.to_bits()).collect::<Vec<_>>());
    }
    /// Free Cl: E_SO = −ε, force 0; HCl at r0: E_SO = 0; and the force at a
    /// stretched H–Cl inside the switching window is −dE/dr (central difference).
    #[test]
    fn cl_h_energy_limits_and_force() {
        let mut st = loaded("so-quench");
        st.width_pm = 4000.0; st.height_pm = 4000.0; st.depth_pm = 4000.0;
        for (slot, el, x) in [(0usize, 9usize, 2000.0), (1, 0, 2600.0)] {
            st.atoms[slot * ATOM_STRIDE] = x; st.atoms[slot * ATOM_STRIDE + 1] = 2000.0;
            st.atoms[slot * ATOM_STRIDE + 9] = 1.0;
            st.el_idx[slot] = el; st.active[slot] = true;
        }
        st.rebuild_slots();
        let at = |st: &mut State, r: f64| -> (f64, f64) {
            st.atoms[ATOM_STRIDE] = 2000.0 + r;
            for s in 0..2 { for c in 6..9 { st.atoms[s * ATOM_STRIDE + c] = 0.0; } }
            st.pe_on = true;
            crate::physics::accumulate_forces(st);
            (st.scratch.so_e, st.atoms[ATOM_STRIDE + 6])
        };
        assert_eq!(at(&mut st, 600.0).0, -3.5184);
        assert_eq!(st.scratch.so_s[0], 1.0);
        let r0 = pair_params(&st, 0, 9).1;
        assert_eq!(at(&mut st, r0).0, 0.0);
        // Find r with S strictly inside (0, 1), then compare the SO force on H
        // (total force minus the force without the term) with −dE_SO/dr.
        let mut r = r0;
        while { at(&mut st, r); let s = st.scratch.so_s[0]; !(s > 0.2 && s < 0.8) } { r += 0.5; assert!(r < 400.0); }
        let h = 1e-4;
        let fd = -(at(&mut st, r + h).0 - at(&mut st, r - h).0) / (2.0 * h);
        let (_, f_tot) = at(&mut st, r);
        // Same (rebased) pair table, spin–orbit term off.
        let cfg = st.cfg;
        st.cfg = Box::leak(Box::new(crate::physics::KernelConfig { spin_orbit: SpinOrbit::None, ..*cfg }));
        let (_, f_nr) = at(&mut st, r);
        let f_so = f_tot - f_nr;
        assert!(fd.abs() > 1e-3, "fd {fd}");
        assert!((f_so - fd).abs() < 1e-5 * fd.abs().max(1.0), "f_so {f_so} fd {fd} at r {r}");
    }
}
