// Turns an mmCIF file from the Protein Data Bank into the compact JSON that the
// 3D viewer reads. No dependencies.

/** Split one mmCIF row, honouring quotes. */
export function splitRow(line) {
  const out = [];
  const re = /'((?:[^']|'(?=\S))*)'(?=\s|$)|"((?:[^"]|"(?=\S))*)"(?=\s|$)|(\S+)/g;
  let m;
  while ((m = re.exec(line))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

// Left over from crystallisation, not part of the biology.
const ADDITIVES = new Set(['GOL', 'EDO', 'ACT', 'SO4', 'PO4', 'CL', 'NA', 'PEG', 'DMS']);

/** Read the atoms of model 1: no water, additives or hydrogen, first alternate location only. */
export function parseCif(text) {
  const lines = text.split(/\r?\n/);
  const cols = {};
  let n = 0;
  let i = lines.findIndex((l) => l.startsWith('_atom_site.'));
  if (i < 0) throw new Error('No _atom_site records found');
  for (; lines[i].startsWith('_atom_site.'); i++) cols[lines[i].trim().slice(11)] = n++;
  const atoms = [];
  const seenAlt = new Map();
  let model = null;
  for (; i < lines.length && !lines[i].startsWith('#'); i++) {
    if (!/^(ATOM|HETATM)/.test(lines[i])) continue;
    const r = splitRow(lines[i]);
    const get = (k) => r[cols[k]];
    model ??= get('pdbx_PDB_model_num');
    if (get('pdbx_PDB_model_num') !== model) break;
    const comp = get('label_comp_id');
    const el = get('type_symbol').toUpperCase();
    if (comp === 'HOH' || comp === 'DOD' || ADDITIVES.has(comp) || el === 'H' || el === 'D') continue;
    const chain = get('auth_asym_id');
    const seq = get('auth_seq_id') + (get('pdbx_PDB_ins_code') ?? '');
    const alt = get('label_alt_id');
    if (alt !== '.' && alt !== '?') {
      const key = chain + '/' + seq;
      if (!seenAlt.has(key)) seenAlt.set(key, alt);
      if (seenAlt.get(key) !== alt) continue;
    }
    atoms.push({
      het: r[0] === 'HETATM', el, comp, chain, seq,
      name: get('label_atom_id'),
      x: +get('Cartn_x'), y: +get('Cartn_y'), z: +get('Cartn_z'),
    });
  }
  return atoms;
}

const AMINO_MODIFIED = new Set(['MSE', 'SEP', 'TPO', 'PTR', 'CSO', 'KCX', 'CME']);
export const isTrace = (a) =>
  (!a.het || AMINO_MODIFIED.has(a.comp)) && ((a.name === 'CA' && a.el === 'C') || a.name === 'P');

/** Principal axes by power iteration, so each molecule is posed on its widest face. */
function principalAxes(pts) {
  const c = [0, 0, 0, 0, 0, 0];
  for (const [x, y, z] of pts) {
    c[0] += x * x; c[1] += x * y; c[2] += x * z; c[3] += y * y; c[4] += y * z; c[5] += z * z;
  }
  const mul = (v) => [c[0] * v[0] + c[1] * v[1] + c[2] * v[2], c[1] * v[0] + c[3] * v[1] + c[4] * v[2], c[2] * v[0] + c[4] * v[1] + c[5] * v[2]];
  const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((q) => q / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let u = norm([1, 0.31, 0.17]);
  for (let k = 0; k < 200; k++) u = norm(mul(u));
  let v = norm(cross(u, Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  for (let k = 0; k < 200; k++) {
    const w = mul(v);
    const d = w[0] * u[0] + w[1] * u[1] + w[2] * u[2];
    v = norm([w[0] - d * u[0], w[1] - d * u[1], w[2] - d * u[2]]);
  }
  return [u, v, cross(u, v)]; // right-handed: chirality is preserved
}

/** 0 = fully buried, 255 = fully exposed. Gives the spheres their soft shading. */
function exposure(pts, radius) {
  const grid = new Map();
  const cell = (p) => p.map((q) => Math.floor(q / radius));
  pts.forEach((p, i) => { const k = cell(p).join(); (grid.get(k) ?? grid.set(k, []).get(k)).push(i); });
  const counts = pts.map((p) => {
    const [a, b, c] = cell(p);
    let s = 0;
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++)
      for (const j of grid.get([a + x, b + y, c + z].join()) ?? []) {
        const d = Math.hypot(p[0] - pts[j][0], p[1] - pts[j][1], p[2] - pts[j][2]);
        if (d < radius) s += 1 - d / radius;
      }
    return s;
  });
  const max = counts.reduce((m, q) => Math.max(m, q), 1);
  return Uint8Array.from(counts, (q) => Math.round(255 * (1 - q / max)));
}

const b64 = (t) => Buffer.from(t.buffer, t.byteOffset, t.byteLength).toString('base64');
export const ELEMENT = { C: 0, N: 1, O: 2, S: 3, P: 4 };
export const LIGAND = 5;

/**
 * @param atoms  output of parseCif
 * @param coarse one sphere per residue, for very large assemblies
 */
export function compact(id, atoms, { coarse = false } = {}) {
  const chains = [...new Set(atoms.filter(isTrace).map((a) => a.chain))];
  const body = atoms.filter((a) => chains.includes(a.chain));
  const shown = coarse ? body.filter(isTrace) : body;
  const mean = ['x', 'y', 'z'].map((k) => shown.reduce((s, a) => s + a[k], 0) / shown.length);
  const centred = (a) => [a.x - mean[0], a.y - mean[1], a.z - mean[2]];
  const axes = principalAxes(shown.map(centred));
  const place = (a) => { const p = centred(a); return axes.map((u) => u[0] * p[0] + u[1] * p[1] + u[2] * p[2]); };
  const SCALE = 50;
  const pack = (list) => b64(Int16Array.from(list.flatMap((p) => p.map((q) => Math.round(q * SCALE)))));
  const pts = shown.map(place);
  const trace = body.filter(isTrace);
  const tpts = trace.map(place);
  const breaks = trace.map((a, i) => {
    if (i === 0 || trace[i - 1].chain !== a.chain) return 1;
    const d = Math.hypot(...tpts[i].map((q, k) => q - tpts[i - 1][k]));
    return d > (a.name === 'P' ? 9 : 4.6) ? 1 : 0;
  });
  return {
    id, scale: SCALE, coarse, chains,
    count: pts.length,
    radius: +pts.reduce((m, p) => Math.max(m, Math.hypot(...p)), 0).toFixed(2),
    pos: pack(pts),
    kind: b64(Uint8Array.from(shown, (a) => (a.het && !AMINO_MODIFIED.has(a.comp) ? LIGAND : ELEMENT[a.el] ?? LIGAND))),
    chain: b64(Uint8Array.from(shown, (a) => chains.indexOf(a.chain))),
    exposure: b64(exposure(pts, coarse ? 24 : 10)),
    trace: {
      count: trace.length,
      pos: pack(tpts),
      chain: b64(Uint8Array.from(trace, (a) => chains.indexOf(a.chain))),
      breaks: b64(Uint8Array.from(breaks)),
    },
  };
}
