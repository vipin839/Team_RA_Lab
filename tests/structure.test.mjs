import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCif, compact, splitRow } from '../scripts/lib/structure.mjs';

const cif = `data_TEST
loop_
_atom_site.group_PDB
_atom_site.id
_atom_site.type_symbol
_atom_site.label_atom_id
_atom_site.label_alt_id
_atom_site.label_comp_id
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.auth_seq_id
_atom_site.auth_asym_id
_atom_site.pdbx_PDB_ins_code
_atom_site.pdbx_PDB_model_num
ATOM 1 N N . ALA 0 0 0 1 A ? 1
ATOM 2 C CA . ALA 1.5 0 0 1 A ? 1
ATOM 3 C CA A SER 5.3 0 0 2 A ? 1
ATOM 4 C CA B SER 5.4 1 0 2 A ? 1
ATOM 5 H H . SER 5 0 1 2 A ? 1
ATOM 6 O "O5'" . SER 5 2 1 2 A ? 1
HETATM 7 ZN ZN . ZN 3 3 0 90 A ? 1
HETATM 8 O O . HOH 9 9 9 91 A ? 1
ATOM 9 C CA . GLY 20 0 0 9 A ? 1
ATOM 10 C CA . GLY 20 5 0 1 B ? 1
ATOM 11 C CA . GLY 99 5 0 1 B ? 2
#
`;

test('rows with quoted atom names are split correctly', () => {
  assert.deepEqual(splitRow(`ATOM 6 "O5'" 'a b' x`), ['ATOM', '6', "O5'", 'a b', 'x']);
});
test('water, hydrogen, other models and second alternates are dropped', () => {
  const a = parseCif(cif);
  assert.equal(a.length, 7);
  assert.ok(!a.some((q) => q.comp === 'HOH' || q.el === 'H'));
  assert.equal(a.filter((q) => q.name === 'CA' && q.seq.startsWith('2')).length, 1);
});
test('compact output keeps distances and marks chain breaks', () => {
  const d = compact('TEST', parseCif(cif));
  assert.deepEqual(d.chains, ['A', 'B']);
  assert.equal(d.count, 7);
  const p = new Int16Array(Uint8Array.from(Buffer.from(d.pos, 'base64')).buffer);
  const dist = Math.hypot(p[0] - p[3], p[1] - p[4], p[2] - p[5]) / d.scale;
  assert.ok(Math.abs(dist - 1.5) < 0.05, `distance was ${dist}`);
  assert.deepEqual([...Buffer.from(d.trace.breaks, 'base64')], [1, 0, 1, 1]);
});
