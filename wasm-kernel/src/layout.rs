// layout.rs — seed-deterministic scene packing from SMILES + count/ratio.
// No stored xyz. Same code path for CLI and browser.

use crate::scenes::{A, B, Ang, PAIR_TABLE, EL_TABLE};
// libm on both targets so native and wasm32 layouts are bit-identical (Req 8.3).
use libm::{cos, sin, sqrt};

// ── Element symbol → index ────────────────────────────────────────────────────
/// Element symbols by kernel element index (`N_ELEMENTS` entries). The 16
/// elements of the start of subatomic-expansion keep indices 0–15; He, Li, Be,
/// B, Ne are appended at 16–20 (task 1.4), in the order of realism D23.
pub const EL_SYMS: &[&str] = &["H","C","N","O","F","Na","Mg","P","S","Cl","Ar","K","Ca","Fe","Br","I",
                               "He","Li","Be","B","Ne"];
const _: () = assert!(EL_SYMS.len() == crate::physics::N_ELEMENTS);

fn el_idx(sym: &str) -> usize {
    EL_SYMS.iter().position(|&s| s == sym).unwrap_or(0)
}

/// Atomic mass (u) of element index `idx` (`EL_SYMS` order); 1.0 if unknown.
/// He, Li, Be, B, Ne (indices 16–20): IUPAC CIAAW abridged standard atomic
/// weights, conventional values for the interval elements Li and B
/// (https://www.ciaaw.org/atomic-weights.htm).
pub fn el_mass(idx: usize) -> f64 {
    const MASSES: &[f64] = &[1.008,12.011,14.007,15.999,18.998,22.990,24.305,
                              30.974,32.06,35.45,39.948,39.098,40.078,55.845,79.904,126.904,
                              4.0026,6.94,9.0122,10.81,20.180];
    MASSES.get(idx).copied().unwrap_or(1.0)
}

// ── Minimal SMILES parser ─────────────────────────────────────────────────────
// Supports: atoms (`EL_SYMS`), bracket atoms `[<A>?<symbol><charge>?]`,
// =double bond, #triple bond (task 5.32, G43), branches (...), . separator.
// No rings.
//
// Bracket atoms (subatomic task 1.6, Req 2.2, 4.1): optional isotope digits
// A, an element symbol (two letters when that is an element, else one; any
// of the 118 elements), then optional text in which the first `+` or `-`
// starts the charge: `+`, `-`, `+2`, `-2`, `++`, `--`. Hydrogen counts,
// chirality and atom classes in a bracket are ignored. The atom gets the
// symbol's element index, or `composition::UNSUPPORTED_EL` when the element
// has no Element_Table row, and a `Label` with Z, A and the charge. A
// bracket whose text starts with no element symbol keeps the old reading:
// the text after the digits as one symbol, element 0 when unknown. Before
// this, the digits were skipped and a charged bracket such as `[Na+]` read
// as the unknown symbol `Na+` (H); no catalog SMILES has an isotope, a
// charge or a symbol outside `EL_SYMS` in a bracket (tests/catalog_smiles.rs).

use crate::physics::composition;

/// Composition label of one SMILES atom (subatomic task 1.6). An atom outside
/// brackets, or with an unknown bracket symbol, has the default (z = 0).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Label {
    /// Z of the bracket symbol.
    pub z: u8,
    /// Mass number from the isotope digits; 0 when absent.
    pub a: u16,
    /// Charge written in the bracket; None when absent.
    pub charge: Option<i8>,
}

impl Label {
    /// True when the label defines more than the element: an isotope, a
    /// charge, or a Z without an Element_Table row. Such an atom takes its
    /// composition from the label (`composition::apply_label`).
    pub fn applies(&self) -> bool {
        self.z > 0 && (self.a > 0 || self.charge.is_some() || composition::el_of_z(self.z).is_none())
    }
}

pub struct Molecule {
    pub atoms: Vec<usize>,
    pub bonds: Vec<(usize, usize, u8)>,
    /// One `Label` per atom.
    pub labels: Vec<Label>,
}

/// The charge of a bracket's text after its symbol: the first `+` or `-`,
/// then digits (`+2`) or repeats of the sign (`++`); None without a sign.
fn bracket_charge(rest: &[char]) -> Option<i8> {
    let p = rest.iter().position(|&c| c == '+' || c == '-')?;
    let sign = if rest[p] == '+' { 1i32 } else { -1 };
    let mut k = p + 1;
    let mut mag = 0i32;
    while k < rest.len() && rest[k].is_ascii_digit() {
        mag = (mag * 10 + rest[k].to_digit(10).unwrap_or(0) as i32).min(i8::MAX as i32);
        k += 1;
    }
    if k == p + 1 {
        mag = 1;
        while k < rest.len() && rest[k] == rest[p] { mag = (mag + 1).min(i8::MAX as i32); k += 1; }
    }
    Some((sign * mag) as i8)
}

/// Element index and `Label` of the text between `[` and `]`.
fn parse_bracket(body: &[char]) -> (usize, Label) {
    let mut k = 0;
    let mut a = 0u32;
    while k < body.len() && body[k].is_ascii_digit() {
        a = (a * 10 + body[k].to_digit(10).unwrap_or(0)).min(u16::MAX as u32);
        k += 1;
    }
    let sym = |n: usize| -> Option<u8> {
        let s: String = body.get(k..k + n)?.iter().collect();
        if !body[k].is_ascii_uppercase() || (n == 2 && !body[k + 1].is_ascii_lowercase()) { return None; }
        composition::z_of_symbol(&s)
    };
    let (z, len) = match sym(2) { Some(z) => (z, 2), None => match sym(1) { Some(z) => (z, 1), None => (0, 0) } };
    if z == 0 {
        let s: String = body[k..].iter().collect();
        return (el_idx(&s), Label::default());
    }
    let el = composition::el_of_z(z).unwrap_or(composition::UNSUPPORTED_EL);
    (el, Label { z, a: a as u16, charge: bracket_charge(&body[k + len..]) })
}

pub fn parse_smiles(smiles: &str) -> Molecule {
    let mut atoms: Vec<usize> = Vec::new();
    let mut bonds: Vec<(usize, usize, u8)> = Vec::new();
    let mut labels: Vec<Label> = Vec::new();
    let chars: Vec<char> = smiles.chars().collect();
    let mut i = 0;
    let mut stack: Vec<Option<usize>> = Vec::new();
    let mut prev: Option<usize> = None;
    let mut next_order: u8 = 1;

    while i < chars.len() {
        match chars[i] {
            '.' => { prev = None; next_order = 1; i += 1; }
            '=' => { next_order = 2; i += 1; }
            '#' => { next_order = 3; i += 1; }
            '(' => { stack.push(prev); i += 1; }
            ')' => { if let Some(p) = stack.pop() { prev = p; } next_order = 1; i += 1; }
            '[' => {
                let close = chars[i + 1..].iter().position(|&c| c == ']').map_or(chars.len(), |p| i + 1 + p);
                let (el, label) = parse_bracket(&chars[i + 1..close]);
                let slot = atoms.len();
                atoms.push(el);
                labels.push(label);
                if let Some(p) = prev { bonds.push((p, slot, next_order)); }
                prev = Some(slot); next_order = 1; i = close + 1;
            }
            c if c.is_ascii_uppercase() => {
                let sym = if i+1 < chars.len() && chars[i+1].is_ascii_lowercase() {
                    let s: String = [chars[i], chars[i+1]].iter().collect(); i += 2; s
                } else { i += 1; c.to_string() };
                let slot = atoms.len();
                atoms.push(el_idx(&sym));
                labels.push(Label::default());
                if let Some(p) = prev { bonds.push((p, slot, next_order)); }
                prev = Some(slot); next_order = 1;
            }
            _ => { i += 1; }
        }
    }
    Molecule { atoms, bonds, labels }
}

// ── Geometry helpers ──────────────────────────────────────────────────────────

fn pair_r0(ei: usize, ej: usize) -> f64 {
    let (a, b) = if ei <= ej { (ei, ej) } else { (ej, ei) };
    PAIR_TABLE[(a * crate::physics::N_ELEMENTS + b) * crate::physics::PAIR_STRIDE + 1]
}

/// Triple-bond Morse rows (De kJ/mol, r0 pm, α 1/Å) by element pair for a
/// SMILES `#` bond (G43): N≡N is `config::NN_TRIPLE` (N₂ D_e, r_e, ω_e).
/// Pairs without a row seed a `#` bond with the table row.
fn triple_row(ei: usize, ej: usize) -> Option<(f64, f64, f64)> {
    let t = crate::physics::config::NN_TRIPLE;
    match (ei.min(ej), ei.max(ej)) { (2, 2) => Some((t.0, t.1, t.2)), _ => None }
}

/// Seeded bond length of an element pair at SMILES bond order `order`: the
/// triple row's r0 for a `#` bond with a row, else the pair-table r0.
fn bond_r0(ei: usize, ej: usize, order: u8) -> f64 {
    match (order, triple_row(ei, ej)) { (3, Some(t)) => t.1, _ => pair_r0(ei, ej) }
}

fn uff_angle(center_el: usize) -> f64 {
    match center_el {
        3 => 104.5_f64.to_radians(),
        _ => 109.5_f64.to_radians(),
    }
}

fn perp(ux: f64, uy: f64, uz: f64) -> (f64, f64, f64) {
    if ux.abs() < 0.9 {
        let l = sqrt(uz*uz + uy*uy).max(1e-10);
        (0.0, uz/l, -uy/l)
    } else {
        let l = sqrt(uz*uz + ux*ux).max(1e-10);
        (-uz/l, 0.0, ux/l)
    }
}

fn rodrigues(vx: f64, vy: f64, vz: f64, ax: f64, ay: f64, az: f64, angle: f64) -> (f64, f64, f64) {
    let c = cos(angle); let s = sin(angle);
    let dot = vx*ax + vy*ay + vz*az;
    let rx = vx*c + (ay*vz - az*vy)*s + ax*dot*(1.0-c);
    let ry = vy*c + (az*vx - ax*vz)*s + ay*dot*(1.0-c);
    let rz = vz*c + (ax*vy - ay*vx)*s + az*dot*(1.0-c);
    (rx, ry, rz)
}

// ── 3D molecule layout ────────────────────────────────────────────────────────

pub fn layout_molecule(mol: &Molecule) -> Vec<[f64; 3]> {
    let n = mol.atoms.len();
    let mut pos = vec![[0.0f64; 3]; n];
    let mut placed = vec![false; n];
    if n == 0 { return pos; }

    placed[0] = true;

    let mut adj: Vec<Vec<(usize, f64)>> = vec![Vec::new(); n];
    for &(i, j, order) in &mol.bonds {
        let r = bond_r0(mol.atoms[i], mol.atoms[j], order);
        adj[i].push((j, r));
        adj[j].push((i, r));
    }

    let mut queue = std::collections::VecDeque::new();
    queue.push_back(0usize);

    while let Some(cur) = queue.pop_front() {
        let unplaced: Vec<(usize, f64)> = adj[cur].iter()
            .filter(|&&(nb,_)| !placed[nb]).cloned().collect();
        let placed_nb: Vec<usize> = adj[cur].iter()
            .filter(|&&(nb,_)| placed[nb]).map(|&(nb,_)| nb).collect();

        let theta = uff_angle(mol.atoms[cur]);
        let n_unplaced = unplaced.len();

        for (k, (nb, r)) in unplaced.iter().enumerate() {
            let dir = if placed_nb.is_empty() {
                if k == 0 { [1.0, 0.0, 0.0] } else {
                    let phi = k as f64 * 2.0 * std::f64::consts::PI / n_unplaced as f64;
                    [cos(theta), sin(theta) * cos(phi), sin(theta) * sin(phi)]
                }
            } else {
                let pn = placed_nb[0];
                let dx = pos[cur][0]-pos[pn][0];
                let dy = pos[cur][1]-pos[pn][1];
                let dz = pos[cur][2]-pos[pn][2];
                let len = sqrt(dx*dx+dy*dy+dz*dz).max(1e-10);
                let (ux, uy, uz) = (dx/len, dy/len, dz/len);
                let (px, py, pz) = perp(ux, uy, uz);
                let bend = std::f64::consts::PI - theta;
                let (nx, ny, nz) = rodrigues(ux, uy, uz, px, py, pz, bend);
                let phi = k as f64 * 2.0 * std::f64::consts::PI / n_unplaced as f64;
                let (fx, fy, fz) = rodrigues(nx, ny, nz, ux, uy, uz, phi);
                let fl = sqrt(fx*fx+fy*fy+fz*fz).max(1e-10);
                [fx/fl, fy/fl, fz/fl]
            };
            pos[*nb][0] = pos[cur][0] + dir[0] * r;
            pos[*nb][1] = pos[cur][1] + dir[1] * r;
            pos[*nb][2] = pos[cur][2] + dir[2] * r;
            placed[*nb] = true;
            queue.push_back(*nb);
        }
    }
    pos
}

// ── xorshift64 RNG (same as kernel) ──────────────────────────────────────────

#[inline]
fn xorshift(s: &mut u64) -> u64 {
    *s ^= *s << 13; *s ^= *s >> 7; *s ^= *s << 17; *s
}

#[inline]
fn rand_f64(s: &mut u64) -> f64 {
    (xorshift(s) >> 11) as f64 * (1.0 / (1u64 << 53) as f64)
}

fn rand_rotation(rng: &mut u64) -> [f64; 9] {
    let u1 = rand_f64(rng);
    let u2 = rand_f64(rng) * 2.0 * std::f64::consts::PI;
    let u3 = rand_f64(rng) * 2.0 * std::f64::consts::PI;
    let s1 = sqrt(1.0 - u1); let s2 = sqrt(u1);
    let (qx, qy, qz, qw) = (s1*sin(u2), s1*cos(u2), s2*sin(u3), s2*cos(u3));
    [
        1.0-2.0*(qy*qy+qz*qz), 2.0*(qx*qy-qz*qw),     2.0*(qx*qz+qy*qw),
        2.0*(qx*qy+qz*qw),     1.0-2.0*(qx*qx+qz*qz), 2.0*(qy*qz-qx*qw),
        2.0*(qx*qz-qy*qw),     2.0*(qy*qz+qx*qw),     1.0-2.0*(qx*qx+qy*qy),
    ]
}

fn rotate(p: [f64;3], m: &[f64;9]) -> [f64;3] {
    [m[0]*p[0]+m[1]*p[1]+m[2]*p[2],
     m[3]*p[0]+m[4]*p[1]+m[5]*p[2],
     m[6]*p[0]+m[7]*p[1]+m[8]*p[2]]
}

// ── Shared molecule placement ─────────────────────────────────────────────────

struct MolTemplate {
    mol:       Molecule,
    local_pos: Vec<[f64;3]>,
    cx: f64, cy: f64, cz: f64,
    mol_r: f64,
}

impl MolTemplate {
    fn new(smiles: &str) -> Self {
        let mol = parse_smiles(smiles);
        let local_pos = layout_molecule(&mol);
        let n = local_pos.len().max(1) as f64;
        let cx = local_pos.iter().map(|p| p[0]).sum::<f64>() / n;
        let cy = local_pos.iter().map(|p| p[1]).sum::<f64>() / n;
        let cz = local_pos.iter().map(|p| p[2]).sum::<f64>() / n;
        let mol_r = local_pos.iter()
            .map(|p| { let (dx, dy, dz) = (p[0]-cx, p[1]-cy, p[2]-cz); sqrt(dx*dx+dy*dy+dz*dz) })
            .fold(0.0f64, f64::max);
        MolTemplate { mol, local_pos, cx, cy, cz, mol_r }
    }
}

/// Place template `t` at (tx, ty, tz) after `rot`: one `A` (and its
/// `Label`) per atom, its seeded bonds and its angles. An atom's partial
/// charge is `charges[k]`, else its bracket charge, else 0.
#[allow(clippy::too_many_arguments)]
fn place_molecule(
    t: &MolTemplate,
    charges: &[f64],
    bond_de: &[f64],
    tx: f64, ty: f64, tz: f64,
    rot: &[f64;9],
    atoms: &mut Vec<A>,
    bonds: &mut Vec<B>,
    angles: &mut Vec<Ang>,
    labels: &mut Vec<Label>,
) {
    let base_slot = atoms.len();

    for (k, &el) in t.mol.atoms.iter().enumerate() {
        let lp = [t.local_pos[k][0]-t.cx, t.local_pos[k][1]-t.cy, t.local_pos[k][2]-t.cz];
        let rp = rotate(lp, rot);
        let label = t.mol.labels[k];
        let charge = charges.get(k).copied().unwrap_or_else(|| label.charge.map_or(0.0, f64::from));
        atoms.push(A { x: tx+rp[0], y: ty+rp[1], z: tz+rp[2],
                        mass: el_mass(el), charge, el });
        labels.push(label);
    }

    for (bi, &(i, j, order)) in t.mol.bonds.iter().enumerate() {
        let ei = t.mol.atoms[i]; let ej = t.mol.atoms[j];
        let base = (ei.min(ej) * crate::physics::N_ELEMENTS + ei.max(ej)) * crate::physics::PAIR_STRIDE;
        let tri = if order == 3 { triple_row(ei, ej) } else { None };
        let r0    = tri.map_or(PAIR_TABLE[base + 1], |t| t.1);
        let alpha = tri.map_or(PAIR_TABLE[base + 2], |t| t.2);
        let de = if let Some(&d) = bond_de.get(bi) { d }
                 else if let Some(t) = tri { t.0 }
                 else if order == 2 { PAIR_TABLE[base] * 1.8 }
                 else { PAIR_TABLE[base] };
        bonds.push(B { i: base_slot+i, j: base_slot+j, de, r0, alpha });
    }

    for c in 0..t.mol.atoms.len() {
        let nb: Vec<usize> = t.mol.bonds.iter()
            .filter_map(|&(i,j,_)| if i==c {Some(j)} else if j==c {Some(i)} else {None})
            .collect();
        if nb.len() < 2 { continue; }
        let theta0 = uff_angle(t.mol.atoms[c]);
        let cos0 = cos(theta0);
        let sin2 = 1.0 - cos0*cos0;
        let kt = EL_TABLE[t.mol.atoms[c]*crate::physics::EL_STRIDE + 3] * 0.5;
        for pi in 0..nb.len() {
            for pj in (pi+1)..nb.len() {
                angles.push(Ang {
                    c: base_slot+c,
                    j: base_slot+nb[pi],
                    k: base_slot+nb[pj],
                    cos0, sin2, kt,
                    r0ba: pair_r0(t.mol.atoms[nb[pi]], t.mol.atoms[c]),
                    r0bc: pair_r0(t.mol.atoms[nb[pj]], t.mol.atoms[c]),
                });
            }
        }
    }
}

// ── Component descriptor (for pack_fill) ─────────────────────────────────────

pub struct Component {
    pub smiles:  &'static str,
    pub count:   usize,
    pub charges: &'static [f64],
    pub bond_de: &'static [f64],
}

// ── Species descriptor (for grid_fill) ───────────────────────────────────────
// ratio drives stoichiometry: species are assigned to grid cells proportionally.

pub struct Species {
    pub smiles:  &'static str,
    pub ratio:   usize,
    pub charges: &'static [f64],
    pub bond_de: &'static [f64],
}

// ── PackedScene ───────────────────────────────────────────────────────────────

pub struct PackedScene {
    pub atoms:  Vec<A>,
    pub bonds:  Vec<B>,
    pub angles: Vec<Ang>,
    /// The SMILES `Label` of each atom (same order as `atoms`).
    pub labels: Vec<Label>,
}

impl PackedScene {
    fn empty() -> Self { PackedScene { atoms: Vec::new(), bonds: Vec::new(), angles: Vec::new(), labels: Vec::new() } }
}

// ── pack_fill — random placement with rejection sampling ──────────────────────

pub fn pack_fill(
    components: &[Component],
    width: f64, height: f64, depth: f64,
    pad: f64, min_sep_pm: f64, seed: u64,
) -> PackedScene {
    let mut rng = seed;
    let mut atoms: Vec<A> = Vec::new();
    let mut bonds: Vec<B> = Vec::new();
    let mut angles: Vec<Ang> = Vec::new();
    let mut labels: Vec<Label> = Vec::new();

    let xlo = pad; let xhi = width  - pad;
    let ylo = pad; let yhi = height - pad;
    let zlo = -(depth * 0.5 - pad);
    let zhi =  depth * 0.5 - pad;

    let templates: Vec<MolTemplate> = components.iter()
        .map(|c| MolTemplate::new(c.smiles)).collect();

    let max_count = components.iter().map(|c| c.count).max().unwrap_or(0);
    for round in 0..max_count {
        for (ci, comp) in components.iter().enumerate() {
            if round >= comp.count { continue; }
            let t = &templates[ci];

            let (tx, ty, tz) = 'place: {
                for _ in 0..2000 {
                    let tx = xlo + rand_f64(&mut rng) * (xhi - xlo);
                    let ty = ylo + rand_f64(&mut rng) * (yhi - ylo);
                    let tz = zlo + rand_f64(&mut rng) * (zhi - zlo);
                    let ok = atoms.iter().all(|a| {
                        let dx = a.x-tx; let dy = a.y-ty; let dz = a.z-tz;
                        sqrt(dx*dx+dy*dy+dz*dz) > min_sep_pm + t.mol_r
                    });
                    if ok { break 'place (tx, ty, tz); }
                }
                (xlo + rand_f64(&mut rng)*(xhi-xlo),
                 ylo + rand_f64(&mut rng)*(yhi-ylo),
                 zlo + rand_f64(&mut rng)*(zhi-zlo))
            };

            let rot = rand_rotation(&mut rng);
            place_molecule(t, comp.charges, comp.bond_de,
                           tx, ty, tz, &rot,
                           &mut atoms, &mut bonds, &mut angles, &mut labels);
        }
    }

    PackedScene { atoms, bonds, angles, labels }
}

// ── grid_fill — jittered lattice with seeded species shuffle ─────────────────
//
// Algorithm:
//   1. Compute total molecules = n_total (distributed by ratio).
//   2. Find smallest nx×ny×nz grid with cell size = spacing_pm that fits domain.
//   3. Build assignment list: [0,0,...,1,1,...] by ratio, Fisher-Yates shuffle.
//   4. For each cell: place molecule at cell_center + jitter(±20% spacing),
//      random rotation. Guarantees every species has same-species neighbors
//      only at distance ≥ spacing_pm * (ratio+1)/ratio on average.

pub fn grid_fill(
    species: &[Species],
    n_total: usize,
    spacing_pm: f64,
    width: f64, height: f64, depth: f64,
    pad: f64,
    seed: u64,
) -> PackedScene {
    let mut rng = seed;
    let mut atoms: Vec<A> = Vec::new();
    let mut bonds: Vec<B> = Vec::new();
    let mut angles: Vec<Ang> = Vec::new();
    let mut labels: Vec<Label> = Vec::new();

    let templates: Vec<MolTemplate> = species.iter()
        .map(|s| MolTemplate::new(s.smiles)).collect();

    // Largest molecule radius — used as floor for spacing
    let max_mol_r = templates.iter().map(|t| t.mol_r).fold(0.0f64, f64::max);
    let _min_spacing = spacing_pm.max(max_mol_r * 2.5);

    // Grid dimensions: find smallest grid where cell >= spacing_pm
    let uw = (width  - 2.0*pad).max(1.0);
    let uh = (height - 2.0*pad).max(1.0);
    let ud = (depth  - 2.0*pad).max(1.0);
    let nx = ((uw / spacing_pm).ceil() as usize).max(1);
    let ny = ((uh / spacing_pm).ceil() as usize).max(1);
    let nz = ((ud / spacing_pm).ceil() as usize).max(1);
    let n_cells = nx * ny * nz;
    // Actual cell dimensions fit exactly into domain
    let cx_size = uw / nx as f64;
    let cy_size = uh / ny as f64;
    let cz_size = ud / nz as f64;

    // Build species assignment per cell using a ratio-striped pattern.
    // Cells are assigned in repeating ratio cycles: [s0]*ratio[0], [s1]*ratio[1], ...
    // This guarantees each minority species is surrounded by majority species.
    // A seeded Fisher-Yates shuffle is then applied within each ratio-cycle block
    // to add spatial variety while preserving local mixing.
    let ratio_sum: usize = species.iter().map(|s| s.ratio).sum();
    // Build one cycle
    let cycle: Vec<usize> = species.iter().enumerate()
        .flat_map(|(si, sp)| std::iter::repeat(si).take(sp.ratio))
        .collect();
    // Tile cycles to fill n_cells, then shuffle within each cycle block
    let mut assignment: Vec<usize> = Vec::with_capacity(n_cells);
    let mut cell_rng = rng; // separate RNG for assignment so placement RNG is unaffected
    for block_start in (0..n_cells).step_by(ratio_sum) {
        let block_end = (block_start + ratio_sum).min(n_cells);
        let mut block: Vec<usize> = cycle[..block_end - block_start].to_vec();
        // Fisher-Yates within block
        for i in (1..block.len()).rev() {
            // Reduce in u64: `as usize` first would truncate on wasm32.
            let j = (xorshift(&mut cell_rng) % (i as u64 + 1)) as usize;
            block.swap(i, j);
        }
        assignment.extend_from_slice(&block);
    }

    // Place molecules in grid cells, evenly distributed across all cells
    let n_place = n_total.min(n_cells);
    let stride = if n_place < n_cells { n_cells / n_place } else { 1 };
    for mol_idx in 0..n_place {
        let idx = (mol_idx * stride) % n_cells;
        let ix = idx % nx;
        let iy = (idx / nx) % ny;
        let iz = idx / (nx * ny);

        // Cell center in domain coordinates
        let cx = pad + (ix as f64 + 0.5) * cx_size;
        let cy = pad + (iy as f64 + 0.5) * cy_size;
        let cz = -(ud * 0.5) + (iz as f64 + 0.5) * cz_size;

        // Jitter ±5% of smallest cell dimension
        let jitter = cx_size.min(cy_size).min(cz_size) * 0.05;
        let tx = cx + (rand_f64(&mut rng) * 2.0 - 1.0) * jitter;
        let ty = cy + (rand_f64(&mut rng) * 2.0 - 1.0) * jitter;
        let tz = cz + (rand_f64(&mut rng) * 2.0 - 1.0) * jitter;

        let si = assignment[mol_idx];
        let sp = &species[si];
        let t  = &templates[si];
        let rot = rand_rotation(&mut rng);
        place_molecule(t, sp.charges, sp.bond_de,
                       tx, ty, tz, &rot,
                       &mut atoms, &mut bonds, &mut angles, &mut labels);
    }

    PackedScene { atoms, bonds, angles, labels }
}

// ── Shared helpers for the appended layouts ──────────────────────────────────

/// Minimum-image distance in the periodic box (z centred on 0).
fn mic_dist(ax: f64, ay: f64, az: f64, bx: f64, by: f64, bz: f64, w: f64, h: f64, d: f64) -> f64 {
    let wrap = |v: f64, l: f64| if l > 0.0 { v - l * libm::round(v / l) } else { v };
    let (dx, dy, dz) = (wrap(bx - ax, w), wrap(by - ay, h), wrap(bz - az, d));
    sqrt(dx*dx + dy*dy + dz*dz)
}

/// Species index per molecule: ratio cycles tiled to `n`, then a seeded
/// Fisher-Yates shuffle of the whole list.
fn ratio_assignment(species: &[Species], n: usize, rng: &mut u64) -> Vec<usize> {
    let cycle: Vec<usize> = species.iter().enumerate()
        .flat_map(|(si, sp)| std::iter::repeat(si).take(sp.ratio.max(1)))
        .collect();
    let mut out: Vec<usize> = (0..n).map(|k| cycle[k % cycle.len()]).collect();
    for i in (1..out.len()).rev() {
        let j = (xorshift(rng) % (i as u64 + 1)) as usize;
        out.swap(i, j);
    }
    out
}

// ── grid_fill_free — add molecules in the free cells of an existing layout ───
//
// Cells are laid out as in grid_fill (cell size ≥ spacing_pm). Each of the
// `n` molecules goes to the cell whose centre is farthest (minimum image)
// from every atom already placed, including earlier additions, then gets a
// ±5% jitter and a random rotation. Existing atoms are not moved, so the
// base layout stays identical to the scene it extends.

pub fn grid_fill_free(
    scene: &mut PackedScene,
    species: &[Species],
    n: usize,
    spacing_pm: f64,
    width: f64, height: f64, depth: f64,
    pad: f64,
    seed: u64,
) {
    let mut rng = seed;
    if species.is_empty() || n == 0 { return; }
    let templates: Vec<MolTemplate> = species.iter().map(|s| MolTemplate::new(s.smiles)).collect();
    let uw = (width  - 2.0*pad).max(1.0);
    let uh = (height - 2.0*pad).max(1.0);
    let ud = (depth  - 2.0*pad).max(1.0);
    let nx = ((uw / spacing_pm).ceil() as usize).max(1);
    let ny = ((uh / spacing_pm).ceil() as usize).max(1);
    let nz = ((ud / spacing_pm).ceil() as usize).max(1);
    let (sx, sy, sz) = (uw / nx as f64, uh / ny as f64, ud / nz as f64);
    let centers: Vec<[f64;3]> = (0..nx*ny*nz).map(|idx| {
        let (ix, iy, iz) = (idx % nx, (idx / nx) % ny, idx / (nx * ny));
        [pad + (ix as f64 + 0.5) * sx, pad + (iy as f64 + 0.5) * sy, -(ud * 0.5) + (iz as f64 + 0.5) * sz]
    }).collect();
    let mut used = vec![false; centers.len()];
    let assignment = ratio_assignment(species, n, &mut rng);
    let jitter = sx.min(sy).min(sz) * 0.05;

    for &si in assignment.iter().take(n.min(centers.len())) {
        // Farthest free cell; ties keep the lowest cell index.
        let mut best: Option<(usize, f64)> = None;
        for (k, c) in centers.iter().enumerate() {
            if used[k] { continue; }
            let dmin = scene.atoms.iter()
                .map(|a| mic_dist(c[0], c[1], c[2], a.x, a.y, a.z, width, height, depth))
                .fold(f64::INFINITY, f64::min);
            if best.map_or(true, |(_, b)| dmin > b) { best = Some((k, dmin)); }
        }
        let Some((k, _)) = best else { break };
        used[k] = true;
        let c = centers[k];
        let tx = c[0] + (rand_f64(&mut rng) * 2.0 - 1.0) * jitter;
        let ty = c[1] + (rand_f64(&mut rng) * 2.0 - 1.0) * jitter;
        let tz = c[2] + (rand_f64(&mut rng) * 2.0 - 1.0) * jitter;
        let rot = rand_rotation(&mut rng);
        let sp = &species[si];
        place_molecule(&templates[si], sp.charges, sp.bond_de, tx, ty, tz, &rot,
                       &mut scene.atoms, &mut scene.bonds, &mut scene.angles, &mut scene.labels);
    }
}

// ── bcc_fill — body-centred cubic lattice of molecules ───────────────────────
//
// `cells` unit cells per axis, two sites per cell (corner and body centre,
// offset by a quarter cell so both sublattices sit inside the box), so
// 2·cells³ molecules. Unit cell = usable box length / cells per axis. Each
// molecule gets a ±5% jitter and a random rotation.

pub fn bcc_fill(
    species: &[Species],
    cells: usize,
    width: f64, height: f64, depth: f64,
    pad: f64,
    seed: u64,
) -> PackedScene {
    let mut rng = seed;
    let mut scene = PackedScene::empty();
    if species.is_empty() || cells == 0 { return scene; }
    let templates: Vec<MolTemplate> = species.iter().map(|s| MolTemplate::new(s.smiles)).collect();
    let uw = (width  - 2.0*pad).max(1.0);
    let uh = (height - 2.0*pad).max(1.0);
    let ud = (depth  - 2.0*pad).max(1.0);
    let (ax, ay, az) = (uw / cells as f64, uh / cells as f64, ud / cells as f64);
    let n = 2 * cells * cells * cells;
    let assignment = ratio_assignment(species, n, &mut rng);
    let jitter = ax.min(ay).min(az) * 0.05;

    let mut m = 0;
    for iz in 0..cells { for iy in 0..cells { for ix in 0..cells { for b in 0..2 {
        let off = 0.25 + 0.5 * b as f64;
        let cx = pad + (ix as f64 + off) * ax;
        let cy = pad + (iy as f64 + off) * ay;
        let cz = -(ud * 0.5) + (iz as f64 + off) * az;
        let tx = cx + (rand_f64(&mut rng) * 2.0 - 1.0) * jitter;
        let ty = cy + (rand_f64(&mut rng) * 2.0 - 1.0) * jitter;
        let tz = cz + (rand_f64(&mut rng) * 2.0 - 1.0) * jitter;
        let rot = rand_rotation(&mut rng);
        let si = assignment[m];
        let sp = &species[si];
        place_molecule(&templates[si], sp.charges, sp.bond_de, tx, ty, tz, &rot,
                       &mut scene.atoms, &mut scene.bonds, &mut scene.angles, &mut scene.labels);
        m += 1;
    }}}}
    scene
}

// ── slab_fill — rock-salt ion sheet plus solvent packed around it ────────────
//
// Sheet: `nx`×`ny` single-atom ions on a square grid of nearest-neighbour
// spacing `spacing_pm` in the plane z = 0, centred in x and y, ions
// alternating `ions[(ix + iy) % 2]` (the rock-salt (100) plane). The sheet
// does not depend on the seed.
//
// Solvent: `n_solvent` molecules drawn from `solvent` by ratio
// (`ratio_assignment`), each placed by random sequential addition: up to
// `SLAB_TRIES` candidate centres in the usable box with a random rotation; a
// candidate is accepted when every one of its atoms is at least
// `ion_sep_pm` (minimum image) from every sheet ion and at least
// `min_sep_pm` from every solvent atom placed before it. If no candidate
// passes, the candidate with the largest worst-case margin is used. Runs at
// scene load only.

const SLAB_TRIES: usize = 4000;

/// Positions of template `t` centred at (tx, ty, tz) after `rot`, into `out`.
fn mol_positions(t: &MolTemplate, tx: f64, ty: f64, tz: f64, rot: &[f64;9], out: &mut Vec<[f64;3]>) {
    out.clear();
    for p in &t.local_pos {
        let rp = rotate([p[0]-t.cx, p[1]-t.cy, p[2]-t.cz], rot);
        out.push([tx+rp[0], ty+rp[1], tz+rp[2]]);
    }
}

pub fn slab_fill(
    ions: &[Species],
    nx: usize, ny: usize, spacing_pm: f64,
    solvent: &[Species], n_solvent: usize,
    min_sep_pm: f64, ion_sep_pm: f64,
    width: f64, height: f64, depth: f64,
    pad: f64,
    seed: u64,
) -> PackedScene {
    let mut rng = seed;
    let mut scene = PackedScene::empty();
    const IDENTITY: [f64;9] = [1.0,0.0,0.0, 0.0,1.0,0.0, 0.0,0.0,1.0];

    if !ions.is_empty() {
        let ion_t: Vec<MolTemplate> = ions.iter().map(|s| MolTemplate::new(s.smiles)).collect();
        let x0 = width  * 0.5 - (nx.saturating_sub(1)) as f64 * spacing_pm * 0.5;
        let y0 = height * 0.5 - (ny.saturating_sub(1)) as f64 * spacing_pm * 0.5;
        for iy in 0..ny { for ix in 0..nx {
            let si = (ix + iy) % ions.len().min(2);
            place_molecule(&ion_t[si], ions[si].charges, ions[si].bond_de,
                           x0 + ix as f64 * spacing_pm, y0 + iy as f64 * spacing_pm, 0.0, &IDENTITY,
                           &mut scene.atoms, &mut scene.bonds, &mut scene.angles, &mut scene.labels);
        }}
    }
    let n_ions = scene.atoms.len();
    if solvent.is_empty() || n_solvent == 0 { return scene; }

    let templates: Vec<MolTemplate> = solvent.iter().map(|s| MolTemplate::new(s.smiles)).collect();
    let assignment = ratio_assignment(solvent, n_solvent, &mut rng);
    let (xlo, xhi) = (pad, width - pad);
    let (ylo, yhi) = (pad, height - pad);
    let (zlo, zhi) = (-(depth * 0.5 - pad), depth * 0.5 - pad);
    let mut cand: Vec<[f64;3]> = Vec::new();

    for &si in &assignment {
        let t = &templates[si];
        let mut best: Option<(f64, f64, f64, f64, [f64;9])> = None;
        for _ in 0..SLAB_TRIES {
            let tx = xlo + rand_f64(&mut rng) * (xhi - xlo);
            let ty = ylo + rand_f64(&mut rng) * (yhi - ylo);
            let tz = zlo + rand_f64(&mut rng) * (zhi - zlo);
            let rot = rand_rotation(&mut rng);
            mol_positions(t, tx, ty, tz, &rot, &mut cand);
            // Worst margin: min over atom pairs of distance − required separation.
            let mut margin = f64::INFINITY;
            for (k, a) in scene.atoms.iter().enumerate() {
                let need = if k < n_ions { ion_sep_pm } else { min_sep_pm };
                for p in &cand {
                    let m = mic_dist(p[0], p[1], p[2], a.x, a.y, a.z, width, height, depth) - need;
                    if m < margin { margin = m; }
                }
            }
            if best.map_or(true, |b| margin > b.3) { best = Some((tx, ty, tz, margin, rot)); }
            if margin >= 0.0 { break; }
        }
        let (tx, ty, tz, _, rot) = best.expect("SLAB_TRIES > 0");
        let sp = &solvent[si];
        place_molecule(t, sp.charges, sp.bond_de, tx, ty, tz, &rot,
                       &mut scene.atoms, &mut scene.bonds, &mut scene.angles, &mut scene.labels);
    }
    scene
}

// ── rock_salt_fill — perfect rock-salt crystal filling the box ───────────────
//
// `cells`³ conventional cubic cells (8 ions each) of single-atom `ions`
// filling the box exactly, so the lattice constant per axis is the box edge
// over `cells` and the crystal is periodic across the box faces. Ion sites
// are (i + ½)·a/2 on each axis (i = 0..2·cells; z measured from −depth/2,
// as `bcc_fill`), species `ions[(ix + iy + iz) % 2]`, slot order z, y, x
// (x fastest). No seed, no jitter, no bonds.
pub fn rock_salt_fill(
    ions: &[Species],
    cells: usize,
    width: f64, height: f64, depth: f64,
) -> PackedScene {
    let mut scene = PackedScene::empty();
    if ions.is_empty() || cells == 0 { return scene; }
    const IDENTITY: [f64;9] = [1.0,0.0,0.0, 0.0,1.0,0.0, 0.0,0.0,1.0];
    let ion_t: Vec<MolTemplate> = ions.iter().map(|s| MolTemplate::new(s.smiles)).collect();
    let n = 2 * cells;
    let (hx, hy, hz) = (width / n as f64, height / n as f64, depth / n as f64);
    for iz in 0..n { for iy in 0..n { for ix in 0..n {
        let si = (ix + iy + iz) % ions.len().min(2);
        place_molecule(&ion_t[si], ions[si].charges, ions[si].bond_de,
                       (ix as f64 + 0.5) * hx, (iy as f64 + 0.5) * hy, -(depth * 0.5) + (iz as f64 + 0.5) * hz,
                       &IDENTITY, &mut scene.atoms, &mut scene.bonds, &mut scene.angles, &mut scene.labels);
    }}}
    scene
}

#[cfg(test)]
mod rock_salt_tests {
    use super::*;
    static IONS: &[Species] = &[
        Species{smiles:"[Na]",ratio:1,charges:&[1.0],bond_de:&[]},
        Species{smiles:"[Cl]",ratio:1,charges:&[-1.0],bond_de:&[]},
    ];

    #[test]
    fn four_cells_give_512_alternating_ions_at_half_the_lattice_constant() {
        let l = 4.0 * 564.02;
        let s = rock_salt_fill(IONS, 4, l, l, l);
        assert_eq!(s.atoms.len(), 512);
        assert!(s.bonds.is_empty() && s.angles.is_empty());
        assert_eq!(s.atoms.iter().filter(|a| a.el == 5 && a.charge == 1.0).count(), 256);
        assert_eq!(s.atoms.iter().filter(|a| a.el == 9 && a.charge == -1.0).count(), 256);
        // Every ion has 6 counter-ion neighbours at a/2 and 12 like ions at a/√2 (minimum image).
        for a in &s.atoms {
            let d: Vec<(f64, bool)> = s.atoms.iter().filter(|b| !std::ptr::eq(*b, a))
                .map(|b| (mic_dist(a.x, a.y, a.z, b.x, b.y, b.z, l, l, l), b.el == a.el)).collect();
            let near = d.iter().filter(|x| (x.0 - 282.01).abs() < 1e-6).collect::<Vec<_>>();
            assert_eq!(near.len(), 6);
            assert!(near.iter().all(|x| !x.1));
            assert_eq!(d.iter().filter(|x| (x.0 - 282.01 * 2f64.sqrt()).abs() < 1e-6 && x.1).count(), 12);
            assert!(d.iter().all(|x| x.0 > 282.0));
        }
    }
}

#[cfg(test)]
mod slab_tests {
    use super::*;
    static IONS: &[Species] = &[
        Species{smiles:"[Na]",ratio:1,charges:&[1.0],bond_de:&[]},
        Species{smiles:"[Cl]",ratio:1,charges:&[-1.0],bond_de:&[]},
    ];
    static WATER: &[Species] = &[
        Species{smiles:"[H]O[H]",ratio:1,charges:&[0.33,-0.66,0.33],bond_de:&[459.0,459.0]},
    ];

    #[test]
    fn sheet_is_rock_salt_and_water_has_no_overlaps() {
        let (l, sep, isep) = (1600.0, 190.0, 240.0);
        let s = slab_fill(IONS, 4, 4, 282.0, WATER, 120, sep, isep, l, l, l, 0.0, 31);
        assert_eq!(s.atoms.len(), 16 + 360);
        assert_eq!(s.bonds.len(), 240);
        assert_eq!(s.angles.len(), 120);
        // Checkerboard: 8 Na (+1) and 8 Cl (−1) in z = 0; every in-sheet nearest neighbour is the other ion at 282 pm.
        let ions = &s.atoms[..16];
        assert_eq!(ions.iter().filter(|a| a.el == 5 && a.charge == 1.0).count(), 8);
        assert_eq!(ions.iter().filter(|a| a.el == 9 && a.charge == -1.0).count(), 8);
        for a in ions {
            assert_eq!(a.z, 0.0);
            let nn = ions.iter().filter(|b| {
                let d = sqrt((a.x-b.x).powi(2) + (a.y-b.y).powi(2));
                (d - 282.0).abs() < 1e-9
            });
            assert!(nn.clone().count() >= 2);
            assert!(nn.into_iter().all(|b| b.el != a.el));
        }
        // No solvent atom closer than the separations (all accepted, no fallback).
        for (k, a) in s.atoms.iter().enumerate().skip(16) {
            let mol = (k - 16) / 3;
            for (j, b) in s.atoms.iter().enumerate() {
                if j == k || (j >= 16 && (j - 16) / 3 == mol) { continue; }
                let need = if j < 16 { isep } else if j < k { sep } else { continue };
                let d = mic_dist(a.x, a.y, a.z, b.x, b.y, b.z, l, l, l);
                assert!(d >= need - 1e-9, "atom {k} vs {j}: {d} < {need}");
            }
        }
        // Same seed, same layout; another seed moves the water but not the sheet.
        let s2 = slab_fill(IONS, 4, 4, 282.0, WATER, 120, sep, isep, l, l, l, 0.0, 31);
        assert!(s.atoms.iter().zip(&s2.atoms).all(|(a, b)| a.x == b.x && a.y == b.y && a.z == b.z));
        let s3 = slab_fill(IONS, 4, 4, 282.0, WATER, 120, sep, isep, l, l, l, 0.0, 32);
        assert!(s.atoms[..16].iter().zip(&s3.atoms[..16]).all(|(a, b)| a.x == b.x && a.y == b.y));
        assert!(s.atoms[16..].iter().zip(&s3.atoms[16..]).any(|(a, b)| a.x != b.x));
    }
    #[test]
    fn empty_sheet_disperses_ions_without_overlaps() {
        // The caf2_precipitate layout: no sheet, 120 H₂O + 8 Ca²⁺ + 16 F⁻ by ratio 15:1:2.
        static MIX: &[Species] = &[
            Species{smiles:"[H]O[H]",ratio:15,charges:&[0.33,-0.66,0.33],bond_de:&[459.0,459.0]},
            Species{smiles:"[Ca]",ratio:1,charges:&[2.0],bond_de:&[]},
            Species{smiles:"[F]",ratio:2,charges:&[-1.0],bond_de:&[]},
        ];
        let (l, sep) = (1564.0, 190.0);
        let s = slab_fill(&[], 0, 0, 0.0, MIX, 144, sep, sep, l, l, l, 0.0, 32);
        assert_eq!(s.atoms.len(), 384);
        assert_eq!(s.atoms.iter().filter(|a| a.el == 12 && a.charge == 2.0).count(), 8);
        assert_eq!(s.atoms.iter().filter(|a| a.el == 4 && a.charge == -1.0).count(), 16);
        assert_eq!(s.bonds.len(), 240);
        let q: f64 = s.atoms.iter().map(|a| a.charge).sum();
        assert!(q.abs() < 1e-9, "net charge {q}");
        // Molecule of each atom: bonded atoms share one; every other pair is ≥ sep apart.
        let mut mol: Vec<usize> = (0..s.atoms.len()).collect();
        for b in &s.bonds { let m = mol[b.i].min(mol[b.j]); mol[b.i] = m; mol[b.j] = m; }
        for b in &s.bonds { let m = mol[b.i].min(mol[b.j]); mol[b.i] = m; mol[b.j] = m; }
        for (k, a) in s.atoms.iter().enumerate() {
            for (j, b) in s.atoms.iter().enumerate().skip(k + 1) {
                if mol[k] == mol[j] { continue; }
                let d = mic_dist(a.x, a.y, a.z, b.x, b.y, b.z, l, l, l);
                assert!(d >= sep - 1e-9, "atom {k} vs {j}: {d} < {sep}");
            }
        }
    }
}

#[cfg(test)]
mod triple_bond_tests {
    use super::*;
    const IDENTITY: [f64; 9] = [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0];
    #[test]
    fn hash_is_a_triple_bond_and_seeds_the_nn_triple_row() {
        let m = parse_smiles("N#N");
        assert_eq!(m.atoms, [2, 2]);
        assert_eq!(m.bonds, [(0, 1, 3)]);
        // Order resets after the bonded atom; `=` and single bonds are unchanged.
        assert_eq!(parse_smiles("C#CC").bonds, [(0, 1, 3), (1, 2, 1)]);
        assert_eq!(parse_smiles("O=O").bonds, [(0, 1, 2)]);
        assert_eq!(parse_smiles("NN").bonds, [(0, 1, 1)]);
        let t = crate::physics::config::NN_TRIPLE;
        let tmpl = MolTemplate::new("N#N");
        let d = &tmpl.local_pos;
        let r = sqrt((d[1][0]-d[0][0]).powi(2) + (d[1][1]-d[0][1]).powi(2) + (d[1][2]-d[0][2]).powi(2));
        assert!((r - t.1).abs() < 1e-9, "N≡N laid out at {r}");
        let (mut atoms, mut bonds, mut angles) = (Vec::new(), Vec::new(), Vec::new());
        place_molecule(&tmpl, &[], &[], 0.0, 0.0, 0.0, &IDENTITY, &mut atoms, &mut bonds, &mut angles, &mut Vec::new());
        assert_eq!((bonds[0].de, bonds[0].r0, bonds[0].alpha), (t.0, t.1, t.2));
        // A `bond_de` entry still replaces De only; no row (C#C) keeps the table row.
        let (mut a2, mut b2, mut g2) = (Vec::new(), Vec::new(), Vec::new());
        place_molecule(&tmpl, &[], &[941.2], 0.0, 0.0, 0.0, &IDENTITY, &mut a2, &mut b2, &mut g2, &mut Vec::new());
        assert_eq!((b2[0].de, b2[0].r0), (941.2, t.1));
        let cc = MolTemplate::new("C#C");
        let (mut a3, mut b3, mut g3) = (Vec::new(), Vec::new(), Vec::new());
        place_molecule(&cc, &[], &[], 0.0, 0.0, 0.0, &IDENTITY, &mut a3, &mut b3, &mut g3, &mut Vec::new());
        let base = (crate::physics::N_ELEMENTS + 1) * 7;
        assert_eq!((b3[0].de, b3[0].r0, b3[0].alpha), (PAIR_TABLE[base], PAIR_TABLE[base + 1], PAIR_TABLE[base + 2]));
    }
}

#[cfg(test)]
mod bracket_tests {
    use super::*;
    use crate::physics::composition::UNSUPPORTED_EL;
    const IDENTITY: [f64; 9] = [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0];
    fn one(s: &str) -> (usize, Label) {
        let m = parse_smiles(s);
        assert_eq!((m.atoms.len(), m.labels.len()), (1, 1), "{s}");
        (m.atoms[0], m.labels[0])
    }
    fn label(z: u8, a: u16, charge: Option<i8>) -> Label { Label { z, a, charge } }

    /// Subatomic task 1.6: isotope digits, charges and any element symbol.
    #[test]
    fn isotope_charge_and_symbol_brackets_parse() {
        assert_eq!(one("[13C]"), (1, label(6, 13, None)));
        assert_eq!(one("[2H]"), (0, label(1, 2, None)));
        assert_eq!(one("[Na+]"), (5, label(11, 0, Some(1))));
        assert_eq!(one("[24Na+]"), (5, label(11, 24, Some(1))));
        assert_eq!(one("[Cl-]"), (9, label(17, 0, Some(-1))));
        assert_eq!(one("[O-2]"), (3, label(8, 0, Some(-2))));
        assert_eq!(one("[O--]"), (3, label(8, 0, Some(-2))));
        assert_eq!(one("[Ca++]"), (12, label(20, 0, Some(2))));
        assert_eq!(one("[Fe+3]"), (13, label(26, 0, Some(3))));
        assert_eq!(one("[NH4+]"), (2, label(7, 0, Some(1))), "hydrogen count ignored");
        assert_eq!(one("[Pb]"), (UNSUPPORTED_EL, label(82, 0, None)));
        assert_eq!(one("[210Po]"), (UNSUPPORTED_EL, label(84, 210, None)));
        for s in ["[13C]", "[2H]", "[Na+]", "[O-2]", "[Pb]", "[210Po]"] { assert!(one(s).1.applies(), "{s}"); }
        // A plain bracket keeps its element and defines no composition.
        for (s, el) in [("[H]", 0), ("[Na]", 5), ("[Cl]", 9), ("[Ar]", 10), ("[Ca]", 12), ("[F]", 4), ("[He]", 16), ("[Ne]", 20)] {
            let (e, l) = one(s);
            assert_eq!(e, el, "{s}");
            assert!(!l.applies(), "{s}");
        }
        // No element symbol: the old reading (element 0, no label).
        assert_eq!(one("[Xx]"), (0, Label::default()));
        assert_eq!(one("[c]"), (0, Label::default()));
        // Bonds and organic-subset atoms are unchanged by labels.
        let m = parse_smiles("[2H]O[2H]");
        assert_eq!((m.atoms, m.bonds), (vec![0, 3, 0], vec![(0, 1, 1), (1, 2, 1)]));
        assert_eq!(m.labels[1], Label::default());
        assert!(parse_smiles("[H]O[H]").labels.iter().all(|l| !l.applies()));
        assert_eq!(parse_smiles("[Na+].[Cl-]").atoms, [5, 9]);
    }

    #[test]
    fn bracket_charge_is_the_partial_charge_without_a_charges_entry() {
        let place = |s: &str, charges: &[f64]| {
            let (mut a, mut b, mut g, mut l) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
            place_molecule(&MolTemplate::new(s), charges, &[], 0.0, 0.0, 0.0, &IDENTITY, &mut a, &mut b, &mut g, &mut l);
            assert_eq!(l.len(), a.len());
            a.iter().map(|x| x.charge).collect::<Vec<_>>()
        };
        assert_eq!(place("[Na+]", &[]), [1.0]);
        assert_eq!(place("[Na+]", &[0.5]), [0.5]);
        assert_eq!(place("[O-2]", &[]), [-2.0]);
        assert_eq!(place("[H]O[H]", &[]), [0.0, 0.0, 0.0]);
    }
}
