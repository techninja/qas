/**
 * The Orbital_Gallery's `index.html` (`orbitalGallery.js`, canvas-first-ui
 * tasks 21.6 and 23.6), pure: the run settings and the size-comparison row,
 * each sheet linked to its full-size PNG, the subjects with their source and
 * tilt, and any problems.
 * @module scripts/diag/orbitalGalleryIndex
 */

/**
 * @typedef {object} GalleryRun
 * @property {string} at  ISO time
 * @property {string} url
 * @property {number} seed
 * @property {readonly number[]} box
 * @property {{ key: string, ppm: number, pageZoom: number }[]} zooms
 * @property {{ file: string, title: string }[]} sheets
 * @property {{ key: string, label: string, source: string, atoms: number, a: number, b: number, score: number | null }[]} subjects
 * @property {{ ppm: number, reach: number, gap: number, pageZoom: number | null, atoms: { sym: string, r: number, x: number }[] }} [sizeRow]
 *   the size-comparison row: zoom, slot (reach × ⟨r⟩ + gap pm), and per atom its ⟨r⟩ and x from the row centre, pm
 * @property {Record<string, string>} browsers  renderer key → what drew it
 * @property {string[]} problems
 */

/** HTML-escape text. @param {unknown} s */
export const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

const STYLE = `body{background:#050811;color:#cbd5e1;font:14px/1.45 system-ui,sans-serif;margin:24px}
a{color:#7dd3fc}img{max-width:100%;border:1px solid #1e293b;margin:6px 0 18px}
table{border-collapse:collapse;margin:8px 0 24px}td,th{border:1px solid #1e293b;padding:3px 8px;text-align:left}
.bad{color:#fca5a5}`;

/** @param {GalleryRun} run */
function settings(run) {
  const zooms = run.zooms
    .map((z) => `${esc(z.key)} ${z.ppm} px/pm (page zoom ${z.pageZoom.toFixed(3)})`)
    .join(', ');
  const drew = Object.entries(run.browsers)
    .map(([k, v]) => `<li>${esc(k)}: ${esc(v)}</li>`)
    .join('');
  return `<p>${esc(run.at)} · ${esc(run.url)} · seed ${run.seed} · box ${run.box.join(' × ')} pm
 · ortho view, sim paused, HUD, labels and the Canvas_Renderer layer hidden · zooms: ${zooms}</p>
${sizeRow(run)}<ul>${drew}</ul>`;
}

/** @param {GalleryRun} run */
function sizeRow(run) {
  const s = run.sizeRow;
  if (!s) return '';
  const radii = s.atoms.map((a) => `${esc(a.sym)} ${a.r}`).join(', ');
  const zoom = s.pageZoom === null ? '' : ` (page zoom ${s.pageZoom.toFixed(3)})`;
  return `<p>Size comparison row: the single atoms side by side at ${s.ppm} px/pm${zoom}, each in a slot
 ${s.reach} ⟨r⟩ either side, ${s.gap} pm apart; left only the clouds, right with the Size_Reference
 rings and #simCanvas (grid, Nucleus_Markers, element labels). ⟨r⟩ (pm): ${radii}.</p>
`;
}

/** @param {GalleryRun} run */
function subjects(run) {
  const rows = run.subjects
    .map((s) => {
      const score = s.score === null ? '—' : `${s.score.toFixed(1)}°`;
      return `<tr><td>${esc(s.label)}</td><td>${s.atoms}</td><td>${esc(s.source)}</td><td>a ${s.a}°, b ${s.b}°</td><td>${score}</td></tr>`;
    })
    .join('\n');
  return `<table><tr><th>Subject</th><th>Atoms</th><th>Geometry</th><th>Tilt Ry(b)·Rx(a)</th><th>Smallest lobe angle</th></tr>
${rows}</table>`;
}

/** The whole page. @param {GalleryRun} run */
export function indexHtml(run) {
  const problems = run.problems.length
    ? `<h2 class="bad">Problems</h2><ul class="bad">${run.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`
    : '';
  const sheets = run.sheets
    .map(
      (s) =>
        `<h2>${esc(s.title)}</h2><a href="${esc(s.file)}"><img src="${esc(s.file)}" alt="${esc(s.title)}"></a>`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Orbital_Gallery</title><style>${STYLE}</style></head>
<body><h1>Orbital_Gallery</h1>
${settings(run)}
${problems}
${sheets}
<h2>Subjects</h2>
${subjects(run)}
<p>Written by scripts/diag/orbitalGallery.js (canvas-first-ui tasks 21.6 and 23.6, Req 30.27, 31.27, 31.28).</p>
</body></html>
`;
}
