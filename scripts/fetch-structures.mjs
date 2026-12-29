// Downloads each structure listed in src/data/structures.json from RCSB PDB and
// writes public/data/<id>.json for the viewer.
//   npm run structures             every structure
//   npm run structures -- 8WLX     only the ones named
// Set CIF_DIR to read <ID>.cif files from a folder instead of the network.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseCif, compact } from './lib/structure.mjs';

const run = promisify(execFile);
const root = new URL('..', import.meta.url);
const list = JSON.parse(await readFile(new URL('src/data/structures.json', root)));
const only = process.argv.slice(2).map((s) => s.toUpperCase());
await mkdir(new URL('public/data/', root), { recursive: true });

for (const s of list) {
  if (only.length && !only.includes(s.id)) continue;
  let text;
  if (process.env.CIF_DIR) text = await readFile(`${process.env.CIF_DIR}/${s.id}.cif`, 'utf8');
  else ({ stdout: text } = await run('curl', ['-fsSL', `https://files.rcsb.org/download/${s.id}.cif`], { maxBuffer: 1 << 29 }));
  const data = compact(s.id, parseCif(text), { coarse: s.coarse });
  const file = new URL(`public/data/${s.id.toLowerCase()}.json`, root);
  const json = JSON.stringify(data);
  await writeFile(file, json);
  console.log(`${s.id}: ${data.count} spheres, chains ${data.chains.join(',')}, ${(json.length / 1024).toFixed(0)} KB`);
}
