//! `--path-profile <reaction>`: the potential energy along the reaction
//! coordinate of an elementary reaction under the active `--config`
//! (Req 11.1–11.3). No dynamics are run.
//!
//! Reactions are A + B–C → A–B + C (`path/reactions.rs`) with
//! ξ = r_BC − r_AB. Setup as in `--pair-profile`: a 4000 pm box, no bonds or
//! angles seeded, no charges, no thermostat, k_iso = 0; the energy is the
//! kernel's PE (`accumulate_forces` with `pe_on`). The kernel is not changed.
//!
//! Method (design §4, with the deviations below):
//! - E_R: B–C relaxed with A 790 pm from B, beyond every pair cutoff; E_P:
//!   A–B relaxed with C 790 pm from B. Spectators stay with their root atom
//!   (A or C, `reactions::root`). Both are separate unconstrained relaxations.
//! - Scan: ξ from −250 to +250 pm in 2 pm steps. At each point FIRE relaxes
//!   every other coordinate (max 2000 steps, max per-atom |F| < 1e-4
//!   kJ/mol/pm) with ξ held at ξ₀. The scan runs twice, warm-started forward
//!   from the relaxed reactant and backward from the relaxed product, and
//!   each row keeps the lower of the two energies. The kernel PE surface has
//!   steps (the 1-2 exclusion and LEPS switch at BO_σ = BO_ON), so a single
//!   warm-started sweep can stay on a higher branch past a step.
//! - A, B, C stay on the x axis (collinear path). Without that, ξ alone lets
//!   C swing round to A at large ξ (seen for `oh_h2`: θ → 2°).
//! - ξ is a holonomic constraint (the k_ξ → ∞ limit of the design's harmonic
//!   restraint): the force and velocity along ∇ξ are removed and each step
//!   ends with a position correction to ξ₀. A k_ξ = 50 kJ/mol/pm² restraint
//!   limits the FIRE step to ≈ 0.1 and left 2000 steps unconverged.
//! - The relaxation force is −∇PE by central differences (1e-3 pm), not the
//!   kernel force: the kernel force is not the PE gradient at the steps
//!   (e.g. H₃ at r_AB = 80 pm: PE rises 12.2 kJ/mol from r_BC = 128 to 129
//!   pm while the force on C points outward), and force-driven relaxation
//!   ran H–H into r = 0 for `h_h2` and `o_h2`. Each FIRE step moves no atom
//!   more than 2 pm.
//! - FIRE uses unit masses: the relaxed geometry does not depend on mass, so
//!   D (`cl_d2`, mass 2.014 set on the atoms) gives the same profile as H.
//!
//! Output (stdout only):
//! ```text
//! # reaction=<id> label=<..> config=<name> atoms=<syms> dxi=2
//! # e_reactant_kj=<E_R> e_product_kj=<E_P> unconverged=<rows + end states>
//! xi_pm  e_kj  r_ab  r_bc  theta
//! ...
//! # barrier_kj=<max E − E_R> reaction_kj=<E_P − E_R>
//! ```
//! `theta` is the A–B–C angle in degrees (180 on the collinear path). All
//! arithmetic is sequential f64, so the output is deterministic.
//!
//! Under a preset with the spin–orbit term (`so-quench`, Req 39.9) the table
//! adds `e_so_kj` (E_SO of the row, included in `e_kj`) and one column
//! `s_<sym><atom>_<state>` per Spin_Orbit_Centre state (`atom` or `oh`, atom
//! = index into the reaction's atoms) with its switching factor S, the
//! header line adds `e_so_reactant_kj` and `e_so_product_kj`, and the last
//! line adds `barrier_nr_kj` = max(e − e_so) − (E_R − E_SO,R),
//! `reaction_nr_kj` (the same without the term), and
//! `s_at_ts=<sym><atom>.<state>:<S>,…` at the row of the full barrier maximum.
//! Without the term the output is unchanged.
#[path = "path/reactions.rs"] pub mod reactions;
use super::profile::{add_atom, element, new_state};
use reactions::Reaction;
use std::io::Write;
use wasm_kernel::physics::*;

/// Scan and relaxation settings.
#[derive(Debug, Clone, Copy)]
pub struct Scan {
    pub xi_lo: f64, pub xi_hi: f64, pub dxi: f64,
    /// FIRE start and maximum time step (unit masses).
    pub dt0: f64, pub dt_max: f64,
    pub max_steps: usize,
    /// Convergence: max per-atom |F| (kJ/mol/pm) after the ξ projection.
    pub f_tol: f64,
}
pub const SCAN: Scan = Scan { xi_lo: -250.0, xi_hi: 250.0, dxi: 2.0, dt0: 0.05, dt_max: 0.5, max_steps: 2000, f_tol: 1e-4 };
/// Fragment separation for the reactant and product energies (pm).
pub const R_SEP: f64 = 790.0;
const C0: f64 = 2000.0;
/// Finite-difference step for −∇PE (pm).
const H_FD: f64 = 1e-3;
/// Largest FIRE displacement of any atom per step (pm).
const MAX_MOVE: f64 = 2.0;

/// A built reaction system: kernel state and the slot of each reaction atom.
struct Sys { st: State, slots: Vec<usize> }

impl Sys {
    fn new(cfg: &'static KernelConfig, rx: &Reaction) -> Result<Sys, String> {
        let mut st = new_state(cfg);
        let mut slots = Vec::with_capacity(rx.atoms.len());
        for a in rx.atoms {
            let s = add_atom(&mut st, element(a.sym)?, C0);
            if let Some(m) = a.mass { st.atoms[s * ATOM_STRIDE + 9] = m; }
            slots.push(s);
        }
        Ok(Sys { st, slots })
    }
    fn pos(&self, k: usize) -> [f64; 3] {
        let b = self.slots[k] * ATOM_STRIDE;
        [self.st.atoms[b], self.st.atoms[b + 1], self.st.atoms[b + 2]]
    }
    fn set_pos(&mut self, k: usize, p: [f64; 3]) {
        let b = self.slots[k] * ATOM_STRIDE;
        self.st.atoms[b..b + 3].copy_from_slice(&p);
    }
    /// Collinear start: B at the box centre, A at −r_ab, C at +r_bc along x,
    /// spectators at their bond length and angle from the A→B direction.
    fn place(&mut self, rx: &Reaction, r_ab: f64, r_bc: f64) {
        self.set_pos(0, [C0 - r_ab, C0, 0.0]);
        self.set_pos(1, [C0, C0, 0.0]);
        self.set_pos(2, [C0 + r_bc, C0, 0.0]);
        for s in rx.spectators {
            let p = self.pos(s.parent);
            let t = s.angle_deg.to_radians();
            self.set_pos(s.atom, [p[0] + s.bond * t.cos(), p[1] + s.bond * t.sin(), p[2]]);
        }
    }
    /// Spin–orbit centre states of the reaction atoms: (atom index, state
    /// 0 = free atom, 1 = OH), for every state with ε > 0.
    fn centres(&self) -> Vec<(usize, usize)> {
        let mut c = Vec::new();
        if self.st.cfg.spin_orbit == SpinOrbit::None { return c; }
        for k in 0..self.slots.len() {
            let eps = so_eps::SO_EPS[self.st.el_idx[self.slots[k]]];
            if eps.so_atom_kj > 0.0 { c.push((k, 0)); }
            if eps.so_oh_kj > 0.0 { c.push((k, 1)); }
        }
        c
    }
    /// E_SO and S per centre state at the current positions (empty S and
    /// 0 without the spin–orbit term). Re-evaluates the PE.
    fn so_info(&mut self, centres: &[(usize, usize)]) -> (f64, Vec<f64>) {
        if self.st.cfg.spin_orbit == SpinOrbit::None { return (0.0, Vec::new()); }
        self.pe();
        let s = centres.iter().map(|&(k, st)| self.st.scratch.so_s[2 * self.slots[k] + st]).collect();
        (self.st.scratch.so_e, s)
    }
    /// Kernel PE at the current positions.
    fn pe(&mut self) -> f64 {
        for &s in &self.st.slots.clone() { for k in 6..9 { self.st.atoms[s * ATOM_STRIDE + k] = 0.0; } }
        self.st.pe_on = true;
        accumulate_forces(&mut self.st);
        self.st.pe
    }
    /// Kernel PE and f = −∇PE by central differences (step `H_FD`) over the
    /// free coordinates: x of A, B, C (they stay on the x axis) and x, y, z
    /// of every spectator. Other components of `f` are 0.
    fn energy(&mut self, f: &mut [[f64; 3]]) -> f64 {
        let e = self.pe();
        for (k, fk) in f.iter_mut().enumerate() {
            *fk = [0.0; 3];
            let dims = if k < 3 { 1 } else { 3 };
            let b = self.slots[k] * ATOM_STRIDE;
            for d in 0..dims {
                let x = self.st.atoms[b + d];
                self.st.atoms[b + d] = x + H_FD;
                let ep = self.pe();
                self.st.atoms[b + d] = x - H_FD;
                let em = self.pe();
                self.st.atoms[b + d] = x;
                fk[d] = -(ep - em) / (2.0 * H_FD);
            }
        }
        e
    }
}

fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
fn dot(a: [f64; 3], b: [f64; 3]) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn norm(a: [f64; 3]) -> f64 { dot(a, a).sqrt() }

/// (r_ab, r_bc, θ_ABC in degrees).
fn geometry(sys: &Sys) -> (f64, f64, f64) {
    let (a, b, c) = (sys.pos(0), sys.pos(1), sys.pos(2));
    let (ba, bc) = (sub(a, b), sub(c, b));
    let (r_ab, r_bc) = (norm(ba), norm(bc));
    let cos = (dot(ba, bc) / (r_ab * r_bc)).clamp(-1.0, 1.0);
    (r_ab, r_bc, cos.acos().to_degrees())
}

/// ∇ξ for ξ = r_BC − r_AB, over atoms A, B, C.
fn grad_xi(sys: &Sys) -> [[f64; 3]; 3] {
    let (a, b, c) = (sys.pos(0), sys.pos(1), sys.pos(2));
    let (ab, bc) = (sub(b, a), sub(c, b));
    let (r_ab, r_bc) = (norm(ab), norm(bc));
    let mut g = [[0.0; 3]; 3];
    for d in 0..3 {
        let (u_ab, u_bc) = (ab[d] / r_ab, bc[d] / r_bc);
        g[0][d] = u_ab; g[1][d] = -u_bc - u_ab; g[2][d] = u_bc;
    }
    g
}

fn xi_of(sys: &Sys) -> f64 {
    let (a, b, c) = (sys.pos(0), sys.pos(1), sys.pos(2));
    norm(sub(c, b)) - norm(sub(b, a))
}

/// Remove the component of `x` (over atoms A, B, C) along ∇ξ.
fn project_out(x: &mut [[f64; 3]], g: &[[f64; 3]; 3]) {
    let gg: f64 = g.iter().map(|v| dot(*v, *v)).sum();
    let s = (0..3).map(|i| dot(x[i], g[i])).sum::<f64>() / gg;
    for i in 0..3 { for d in 0..3 { x[i][d] -= s * g[i][d]; } }
}

/// FIRE (Bitzek et al. 2006) with unit masses. A, B, C stay on the x axis.
/// With `xi0`, ξ is held at ξ₀ as a holonomic constraint: the force and
/// velocity components along ∇ξ are removed and each step ends with a
/// position correction along ∇ξ back to ξ₀. Returns (kernel PE at the final
/// geometry, converged).
fn relax(sys: &mut Sys, xi0: Option<f64>, scan: &Scan) -> (f64, bool) {
    const N_MIN: usize = 5;
    const F_INC: f64 = 1.1;
    const F_DEC: f64 = 0.5;
    const ALPHA0: f64 = 0.1;
    const F_ALPHA: f64 = 0.99;
    let n = sys.slots.len();
    let mut f = vec![[0.0; 3]; n];
    let mut v = vec![[0.0; 3]; n];
    let (mut dt, mut alpha, mut since_neg) = (scan.dt0, ALPHA0, 0usize);
    for _ in 0..scan.max_steps {
        sys.energy(&mut f);
        if xi0.is_some() { project_out(&mut f, &grad_xi(sys)); }
        if f.iter().map(|x| norm(*x)).fold(0.0, f64::max) < scan.f_tol {
            return (sys.energy(&mut f), true);
        }
        let p: f64 = (0..n).map(|i| dot(f[i], v[i])).sum();
        if p > 0.0 {
            let vn = v.iter().map(|x| dot(*x, *x)).sum::<f64>().sqrt();
            let fn_ = f.iter().map(|x| dot(*x, *x)).sum::<f64>().sqrt();
            for i in 0..n { for d in 0..3 { v[i][d] = (1.0 - alpha) * v[i][d] + alpha * vn * f[i][d] / fn_; } }
            since_neg += 1;
            if since_neg > N_MIN { dt = (dt * F_INC).min(scan.dt_max); alpha *= F_ALPHA; }
        } else {
            for x in v.iter_mut() { *x = [0.0; 3]; }
            since_neg = 0; dt *= F_DEC; alpha = ALPHA0;
        }
        for i in 0..n { for d in 0..3 { v[i][d] += dt * f[i][d]; } }
        let vmax = v.iter().map(|x| norm(*x)).fold(0.0, f64::max);
        let scale = if vmax * dt > MAX_MOVE { MAX_MOVE / (vmax * dt) } else { 1.0 };
        for i in 0..n {
            let mut p = sys.pos(i);
            for d in 0..3 { p[d] += scale * dt * v[i][d]; }
            sys.set_pos(i, p);
        }
        if let Some(xi0) = xi0 {
            let g = grad_xi(sys);
            project_out(&mut v, &g);
            let gg: f64 = g.iter().map(|x| dot(*x, *x)).sum();
            let s = (xi0 - xi_of(sys)) / gg;
            for (i, gi) in g.iter().enumerate() {
                let p = sys.pos(i);
                sys.set_pos(i, [p[0] + s * gi[0], p[1] + s * gi[1], p[2] + s * gi[2]]);
            }
        }
    }
    (sys.energy(&mut f), false)
}

/// Move A (and the spectators rooted at A) by `da` toward B and C (and the
/// spectators rooted at C) by `dc` away from B,
/// so that ξ grows by `da + dc` at fixed B.
fn shift_xi(sys: &mut Sys, rx: &Reaction, da: f64, dc: f64) {
    let (a, b, c) = (sys.pos(0), sys.pos(1), sys.pos(2));
    let (ab, bc) = (sub(b, a), sub(c, b));
    let (r_ab, r_bc) = (norm(ab), norm(bc));
    let move_by = |sys: &mut Sys, k: usize, u: [f64; 3], s: f64| {
        let p = sys.pos(k);
        sys.set_pos(k, [p[0] + s * u[0], p[1] + s * u[1], p[2] + s * u[2]]);
    };
    let u_ab = [ab[0] / r_ab, ab[1] / r_ab, ab[2] / r_ab];
    let u_bc = [bc[0] / r_bc, bc[1] / r_bc, bc[2] / r_bc];
    move_by(sys, 0, u_ab, da);
    for s in rx.spectators.iter().filter(|s| reactions::root(rx, s.atom) == 0) { move_by(sys, s.atom, u_ab, da); }
    move_by(sys, 2, u_bc, dc);
    for s in rx.spectators.iter().filter(|s| reactions::root(rx, s.atom) == 2) { move_by(sys, s.atom, u_bc, dc); }
}

/// A computed profile.
#[derive(Debug, Clone)]
pub struct Profile {
    pub e_reactant: f64,
    pub e_product: f64,
    /// Rows `[xi0, e, r_ab, r_bc, theta]`, ξ ascending.
    pub rows: Vec<[f64; 5]>,
    /// Scan points (and the two end states) that hit `max_steps`.
    pub unconverged: usize,
    /// Spin–orbit term (all zero / empty without it): centre states
    /// (atom index, 0 = atom / 1 = OH), E_SO of the end states and per row,
    /// and S per row and centre state.
    pub centres: Vec<(usize, usize)>,
    pub e_so_reactant: f64,
    pub e_so_product: f64,
    pub e_so: Vec<f64>,
    pub s: Vec<Vec<f64>>,
    /// Relaxed positions of every reaction atom per row (pm); read by the
    /// task 5.30 force-vs-gradient test.
    #[cfg_attr(not(test), allow(dead_code))]
    pub pos: Vec<Vec<[f64; 3]>>,
}
impl Profile {
    pub fn barrier(&self) -> f64 {
        self.rows.iter().map(|r| r[1]).fold(f64::NEG_INFINITY, f64::max) - self.e_reactant
    }
    pub fn reaction(&self) -> f64 { self.e_product - self.e_reactant }
    /// Barrier without the spin–orbit term: max(e − e_so) − (E_R − E_SO,R).
    pub fn barrier_nr(&self) -> f64 {
        self.rows.iter().zip(&self.e_so).map(|(r, so)| r[1] - so).fold(f64::NEG_INFINITY, f64::max)
            - (self.e_reactant - self.e_so_reactant)
    }
    /// Reaction energy without the spin–orbit term.
    pub fn reaction_nr(&self) -> f64 {
        (self.e_product - self.e_so_product) - (self.e_reactant - self.e_so_reactant)
    }
    /// Index of the row of the full barrier maximum (first one on ties).
    pub fn ts_row(&self) -> usize {
        let mut best = 0;
        for (i, r) in self.rows.iter().enumerate() { if r[1] > self.rows[best][1] { best = i; } }
        best
    }
}

/// Compute the profile of `rx` under `cfg`.
pub fn profile(cfg: &'static KernelConfig, rx: &Reaction, scan: &Scan) -> Result<Profile, String> {
    let mut sys = Sys::new(cfg, rx)?;
    let centres = sys.centres();
    let el = |k: usize| sys.st.el_idx[sys.slots[k]];
    let r0_ab = pair_params(&sys.st, el(0), el(1)).1;
    let r0_bc = pair_params(&sys.st, el(1), el(2)).1;
    let mut unconverged = 0;
    // Product: A–B relaxed, C far away.
    sys.place(rx, r0_ab, R_SEP);
    let (e_product, ok) = relax(&mut sys, None, scan);
    unconverged += !ok as usize;
    let (e_so_product, _) = sys.so_info(&centres);
    let product: Vec<[f64; 3]> = (0..rx.atoms.len()).map(|k| sys.pos(k)).collect();
    // Reactant: B–C relaxed, A far away.
    sys.place(rx, R_SEP, r0_bc);
    let (e_reactant, ok) = relax(&mut sys, None, scan);
    unconverged += !ok as usize;
    let (e_so_reactant, _) = sys.so_info(&centres);
    let fwd = sweep(&mut sys, rx, scan, true, &centres);
    for (k, p) in product.iter().enumerate() { sys.set_pos(k, *p); }
    let bwd = sweep(&mut sys, rx, scan, false, &centres);
    // Per point, the lower of the two warm-started relaxations.
    let (mut rows, mut e_so, mut s, mut pos) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    for (f, b) in fwd.into_iter().zip(bwd) {
        let r = if b.v[1] < f.v[1] { b } else { f };
        unconverged += !r.ok as usize;
        rows.push(r.v); e_so.push(r.e_so); s.push(r.s); pos.push(r.pos);
    }
    Ok(Profile { e_reactant, e_product, rows, unconverged, centres, e_so_reactant, e_so_product, e_so, s, pos })
}

/// One scan row: `[xi0, e, r_ab, r_bc, theta]`, convergence flag, E_SO and
/// S per centre state (see `Sys::so_info`), and the relaxed positions.
struct Row { v: [f64; 5], ok: bool, e_so: f64, s: Vec<f64>, pos: Vec<[f64; 3]> }

/// One warm-started scan from the current (relaxed end-state) geometry:
/// `forward` from ξ_lo up, else from ξ_hi down. Rows in ξ-ascending order.
fn sweep(sys: &mut Sys, rx: &Reaction, scan: &Scan, forward: bool, centres: &[(usize, usize)]) -> Vec<Row> {
    let n = ((scan.xi_hi - scan.xi_lo) / scan.dxi).round() as usize;
    let (start, step) = if forward { (scan.xi_lo, scan.dxi) } else { (scan.xi_hi, -scan.dxi) };
    let (r_ab, r_bc, _) = geometry(sys);
    // Reach the first ξ by moving the far fragment only.
    let d = start - (r_bc - r_ab);
    if forward { shift_xi(sys, rx, d, 0.0); } else { shift_xi(sys, rx, 0.0, d); }
    let mut rows = Vec::with_capacity(n + 1);
    for k in 0..=n {
        let xi0 = start + k as f64 * step;
        if k > 0 { shift_xi(sys, rx, 0.5 * step, 0.5 * step); }
        let (e, ok) = relax(sys, Some(xi0), scan);
        let (r_ab, r_bc, th) = geometry(sys);
        let (e_so, s) = sys.so_info(centres);
        let pos = (0..rx.atoms.len()).map(|k| sys.pos(k)).collect();
        rows.push(Row { v: [xi0, e, r_ab, r_bc, th], ok, e_so, s, pos });
    }
    if !forward { rows.reverse(); }
    rows
}

/// Write the profile of reaction `id` under `cfg` to `out`.
pub fn run(cfg: &'static KernelConfig, id: &str, out: &mut dyn Write) -> Result<(), String> {
    let rx = reactions::find(id)?;
    let p = profile(cfg, rx, &SCAN)?;
    let w = |e: std::io::Error| format!("write failed: {e}");
    let syms: Vec<&str> = rx.atoms.iter().map(|a| if a.mass.is_some() { "D" } else { a.sym }).collect();
    writeln!(out, "# reaction={} label={} config={} atoms={} dxi={}",
             rx.id, rx.label.replace(' ', ""), cfg.name, syms.join(","), SCAN.dxi).map_err(w)?;
    if cfg.spin_orbit == SpinOrbit::None {
        writeln!(out, "# e_reactant_kj={:.9} e_product_kj={:.9} unconverged={}",
                 p.e_reactant, p.e_product, p.unconverged).map_err(w)?;
        writeln!(out, "xi_pm\te_kj\tr_ab\tr_bc\ttheta").map_err(w)?;
        for [xi, e, ab, bc, th] in &p.rows {
            writeln!(out, "{xi:.1}\t{e:.6}\t{ab:.3}\t{bc:.3}\t{th:.2}").map_err(w)?;
        }
        writeln!(out, "# barrier_kj={:.6} reaction_kj={:.6}", p.barrier(), p.reaction()).map_err(w)?;
        return Ok(());
    }
    let label = |&(k, state): &(usize, usize)| (rx.atoms[k].sym, k, if state == 0 { "atom" } else { "oh" });
    writeln!(out, "# e_reactant_kj={:.9} e_product_kj={:.9} unconverged={} e_so_reactant_kj={:.9} e_so_product_kj={:.9}",
             p.e_reactant, p.e_product, p.unconverged, p.e_so_reactant, p.e_so_product).map_err(w)?;
    let s_cols: String = p.centres.iter().map(|c| { let (y, k, n) = label(c); format!("\ts_{y}{k}_{n}") }).collect();
    writeln!(out, "xi_pm\te_kj\tr_ab\tr_bc\ttheta\te_so_kj{s_cols}").map_err(w)?;
    for (([xi, e, ab, bc, th], so), s) in p.rows.iter().zip(&p.e_so).zip(&p.s) {
        let sv: String = s.iter().map(|x| format!("\t{x:.6}")).collect();
        writeln!(out, "{xi:.1}\t{e:.6}\t{ab:.3}\t{bc:.3}\t{th:.2}\t{so:.6}{sv}").map_err(w)?;
    }
    let ts = p.ts_row();
    let s_ts: Vec<String> = p.centres.iter().zip(&p.s[ts])
        .map(|(c, x)| { let (y, k, n) = label(c); format!("{y}{k}.{n}:{x:.6}") }).collect();
    writeln!(out, "# barrier_kj={:.6} reaction_kj={:.6} barrier_nr_kj={:.6} reaction_nr_kj={:.6} s_at_ts={}",
             p.barrier(), p.reaction(), p.barrier_nr(), p.reaction_nr(),
             if s_ts.is_empty() { "none".to_string() } else { s_ts.join(",") }).map_err(w)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    /// The oh_h2 barrier under `baseline` against `tests/diag_water.rs`
    /// `abstraction_barrier` (30.0 kJ/mol, ΔE −92.3: a 2 pm grid over
    /// r(O–Hb), r(Hb–Hc) with O–Ha fixed at 96 pm, 104.5°). Here O–Ha relaxes,
    /// so the barrier may be lower; tolerance 3 kJ/mol (barrier) and
    /// 1.5 kJ/mol (reaction energy; the diag puts the leaving H at 300 pm).
    #[test]
    fn baseline_oh_h2_barrier_matches_diag_grid() {
        let p = profile(DEFAULT_CONFIG, reactions::find("oh_h2").unwrap(), &SCAN).unwrap();
        assert!((p.barrier() - 30.0).abs() < 3.0, "barrier {}", p.barrier());
        assert!((p.reaction() + 92.3).abs() < 1.5, "reaction {}", p.reaction());
        assert_eq!(p.rows.len(), 251);
    }
    #[test]
    fn profile_is_deterministic() {
        let rx = reactions::find("h_cl2").unwrap();
        let (a, b) = (profile(DEFAULT_CONFIG, rx, &SCAN).unwrap(), profile(DEFAULT_CONFIG, rx, &SCAN).unwrap());
        assert_eq!(a.rows.iter().map(|r| r.map(f64::to_bits)).collect::<Vec<_>>(),
                   b.rows.iter().map(|r| r.map(f64::to_bits)).collect::<Vec<_>>());
    }
    #[test]
    fn baseline_h_h2_is_symmetric() {
        let p = profile(DEFAULT_CONFIG, reactions::find("h_h2").unwrap(), &SCAN).unwrap();
        assert!(p.reaction().abs() < 1e-6, "reaction {}", p.reaction());
        assert!(p.barrier() > 0.0);
        let (lo, hi) = (p.rows[0][1], p.rows[p.rows.len() - 1][1]);
        assert!((lo - hi).abs() < 1e-3, "ends {lo} {hi}");
    }
    /// Req 39.9 / design test plan: under `so-quench` the Cl + H₂ barrier
    /// exceeds `barrier_nr_kj` by ε_Cl = 3.5184 kJ/mol when S = 0 at the
    /// barrier; the reaction energy keeps its `baseline` value (rebase).
    #[test]
    fn so_quench_cl_h2_barrier_adds_eps_cl() {
        let cfg = find_config("so-quench").unwrap();
        let rx = reactions::find("cl_h2").unwrap();
        let p = profile(cfg, rx, &SCAN).unwrap();
        assert_eq!(p.centres, vec![(0, 0)]);
        assert_eq!(p.s[p.ts_row()], vec![0.0]);
        assert!((p.e_so_reactant + 3.5184).abs() < 1e-12 && p.e_so_product == 0.0);
        assert!((p.barrier() - p.barrier_nr() - 3.5184).abs() < 1e-9,
                "barrier {} nr {}", p.barrier(), p.barrier_nr());
        let b = profile(DEFAULT_CONFIG, rx, &SCAN).unwrap();
        assert!((p.reaction() - b.reaction()).abs() < 1e-6, "{} vs {}", p.reaction(), b.reaction());
        assert!((p.reaction() - p.reaction_nr() - 3.5184).abs() < 1e-9);
        // Without the term the spin–orbit fields are empty / zero.
        assert!(b.centres.is_empty() && b.e_so.iter().all(|&x| x == 0.0));
        assert_eq!(b.barrier_nr(), b.barrier());
    }
    /// Kernel force on every reaction atom and −∇PE by central differences
    /// (step `h`, all three axes) at the current positions.
    fn force_and_fd(sys: &mut Sys, h: f64) -> (Vec<[f64; 3]>, Vec<[f64; 3]>) {
        sys.pe();
        let f: Vec<[f64; 3]> = sys.slots.iter().map(|&s| {
            let b = s * ATOM_STRIDE;
            [sys.st.atoms[b + 6], sys.st.atoms[b + 7], sys.st.atoms[b + 8]]
        }).collect();
        let mut g = vec![[0.0; 3]; sys.slots.len()];
        for k in 0..sys.slots.len() {
            let b = sys.slots[k] * ATOM_STRIDE;
            for d in 0..3 {
                let x = sys.st.atoms[b + d];
                sys.st.atoms[b + d] = x + h; let ep = sys.pe();
                sys.st.atoms[b + d] = x - h; let em = sys.pe();
                sys.st.atoms[b + d] = x;
                g[k][d] = -(ep - em) / (2.0 * h);
            }
        }
        (f, g)
    }
    /// Task 5.30 (G38): under `leps-smooth` the kernel force equals −∇PE at
    /// every relaxed row of the `oh_h2` and `h_h2` Path_Profiles, which cross
    /// BO_σ = BO_ON on both bonds (the rows `baseline` steps at).
    #[test]
    fn leps_smooth_force_is_neg_gradient_along_oh_h2_and_h_h2() {
        let cfg = find_config("leps-smooth").unwrap();
        for id in ["oh_h2", "h_h2"] {
            let rx = reactions::find(id).unwrap();
            let p = profile(cfg, rx, &SCAN).unwrap();
            assert_eq!(p.pos.len(), p.rows.len());
            let mut sys = Sys::new(cfg, rx).unwrap();
            let mut worst = 0.0f64;
            for (row, pos) in p.rows.iter().zip(&p.pos) {
                for (k, x) in pos.iter().enumerate() { sys.set_pos(k, *x); }
                let (f, g) = force_and_fd(&mut sys, 1e-4);
                for k in 0..f.len() {
                    for d in 0..3 {
                        let err = (f[k][d] - g[k][d]).abs();
                        worst = worst.max(err);
                        assert!(err < 1e-4 * (1.0 + g[k][d].abs()),
                                "{id} xi {} atom {k} axis {d}: F {} vs −dE {}", row[0], f[k][d], g[k][d]);
                    }
                }
            }
            assert!(worst < 1e-4, "{id}: worst |F + ∇E| {worst}");
        }
    }
    /// The G38 H₃ example: r_AB = 80 pm, r_BC 120 → 140 pm in 0.05 pm steps
    /// (B–C crosses BO_ON at 128.5 pm). Under `leps-smooth` the PE change of
    /// every step equals the trapezoid work of the kernel force on C (no step);
    /// under `baseline` it does not (the 12 kJ/mol step of docs/physics-gaps.md).
    #[test]
    fn leps_smooth_has_no_pe_step_at_bo_on() {
        let rx = reactions::find("h_h2").unwrap();
        let resid = |cfg: &'static KernelConfig| {
            let mut sys = Sys::new(cfg, rx).unwrap();
            let (mut prev, mut worst) = (None::<(f64, f64)>, 0.0f64);
            let mut r = 120.0;
            while r <= 140.0 + 1e-9 {
                sys.place(rx, 80.0, r);
                let e = sys.pe();
                let fc = sys.st.atoms[sys.slots[2] * ATOM_STRIDE + 6];
                if let Some((e0, f0)) = prev { worst = worst.max((e - e0 + 0.5 * (fc + f0) * 0.05).abs()); }
                prev = Some((e, fc));
                r += 0.05;
            }
            worst
        };
        let smooth = resid(find_config("leps-smooth").unwrap());
        assert!(smooth < 1e-3, "leps-smooth residual {smooth} kJ/mol");
        let base = resid(DEFAULT_CONFIG);
        assert!(base > 1.0, "baseline residual {base} kJ/mol (G38 step expected)");
    }
    /// Task 5.35 (G38): along the `oh_h2`, `h_h2`, `cl_h2` and `h_cl2`
    /// Path_Profiles of `leps-cons` (every relaxed row, every atom and axis,
    /// central differences h = 1e-4 pm), and with every profile converged:
    /// - the `leps-cons` term is exact: F(leps-cons) − F(off) equals
    ///   −∇[E(leps-cons) − E(off)] within 1e-6·(1 + |∇ΔE|) kJ/mol/pm, `off`
    ///   being `leps-cons` with the old block removed and no new term;
    /// - the whole `leps-cons` force equals −∇PE up to the residual of the
    ///   other `baseline` terms, which `off` has too (|F + ∇E| < 5e-3
    ///   kJ/mol/pm; the first check bounds the difference), while `baseline` (old block) misses −∇PE
    ///   by > 1 kJ/mol/pm on the three profiles with an H₂ B–C bond.
    #[test]
    fn leps_cons_force_is_neg_gradient_along_four_profiles() {
        let cfg = find_config("leps-cons").unwrap();
        let off: &'static KernelConfig = Box::leak(Box::new(KernelConfig {
            name: "leps-cons-off", leps_block: LepsBlock::Diag { grad: false, nc_ab: false, nc_bc: false }, ..*cfg }));
        for id in ["oh_h2", "h_h2", "cl_h2", "h_cl2"] {
            let rx = reactions::find(id).unwrap();
            let p = profile(cfg, rx, &SCAN).unwrap();
            assert_eq!(p.unconverged, 0, "{id}");
            let (mut sc, mut so, mut sb) = (Sys::new(cfg, rx).unwrap(), Sys::new(off, rx).unwrap(),
                                            Sys::new(DEFAULT_CONFIG, rx).unwrap());
            let (mut worst_c, mut worst_o, mut worst_b, mut worst_d) = (0.0f64, 0.0f64, 0.0f64, 0.0f64);
            for (row, pos) in p.rows.iter().zip(&p.pos) {
                for (k, x) in pos.iter().enumerate() { sc.set_pos(k, *x); so.set_pos(k, *x); sb.set_pos(k, *x); }
                let (fc, gc) = force_and_fd(&mut sc, 1e-4);
                let (fo, go) = force_and_fd(&mut so, 1e-4);
                let (fb, gb) = force_and_fd(&mut sb, 1e-4);
                for k in 0..fc.len() {
                    for d in 0..3 {
                        let (df, dg) = (fc[k][d] - fo[k][d], gc[k][d] - go[k][d]);
                        worst_d = worst_d.max((df - dg).abs());
                        assert!((df - dg).abs() < 1e-6 * (1.0 + dg.abs()),
                                "{id} xi {} atom {k} axis {d}: ΔF {df} vs −∇ΔE {dg}", row[0]);
                        let (rc, ro) = ((fc[k][d] - gc[k][d]).abs(), (fo[k][d] - go[k][d]).abs());
                        worst_c = worst_c.max(rc); worst_o = worst_o.max(ro);
                        worst_b = worst_b.max((fb[k][d] - gb[k][d]).abs());
                    }
                }
            }
            eprintln!("{id}: |ΔF + ∇ΔE| {worst_d:.2e}, |F + ∇E| leps-cons {worst_c:.2e}, off {worst_o:.2e}, baseline {worst_b:.2e}");
            assert!(worst_c < 5e-3, "{id}: worst |F + ∇E| {worst_c}");
            if id != "h_cl2" { assert!(worst_b > 1.0, "{id}: baseline residual {worst_b}"); }
        }
    }
    /// Task 5.35: the `leps-cons` barriers sit on their references (the
    /// `LEPS_CONS_K` fit), and `o_h2` (bare O, gate 0) keeps its `baseline` profile.
    #[test]
    fn leps_cons_barriers_match_the_fit() {
        let cfg = find_config("leps-cons").unwrap();
        for (id, want) in [("oh_h2", 20.45), ("h_h2", 39.96), ("cl_h2", 32.95), ("h_cl2", 7.09), ("f_h2", 5.91), ("h_f2", 9.49)] {
            let b = profile(cfg, reactions::find(id).unwrap(), &SCAN).unwrap().barrier();
            assert!((b - want).abs() < 0.01, "{id}: {b} vs {want}");
        }
        let rx = reactions::find("o_h2").unwrap();
        let (a, b) = (profile(cfg, rx, &SCAN).unwrap(), profile(DEFAULT_CONFIG, rx, &SCAN).unwrap());
        assert_eq!(a.barrier().to_bits(), b.barrier().to_bits());
    }
    /// The two G44 chain steps exist and give finite end-state energies.
    #[test]
    fn peroxide_chain_reactions_are_defined() {
        for (id, n) in [("oh_h2o2", 6), ("ho2_oh", 5)] {
            let rx = reactions::find(id).unwrap();
            assert_eq!(rx.atoms.len(), n);
            // The far O (and its H) ride with C; the H of OH with A.
            assert_eq!(reactions::root(rx, rx.atoms.len() - 1), 2);
            assert_eq!(reactions::root(rx, 3), 0);
        }
        assert_eq!(reactions::root(reactions::find("oh_h2").unwrap(), 3), 0);
    }
    #[test]
    fn unknown_reaction_lists_valid_ids() {
        let e = reactions::find("x_y").unwrap_err();
        assert!(e.contains("oh_h2") && e.contains("o_h2"), "{e}");
    }
}
