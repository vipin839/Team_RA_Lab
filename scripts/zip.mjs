// Packs dist/ into ra-lab-github-pages.zip, with index.html at the top level.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';
const root = fileURLToPath(new URL('..', import.meta.url));
const dist = path.join(root, 'dist'), out = path.join(root, 'ra-lab-github-pages.zip');
const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => path.join(f.parentPath, f.name));
writeFileSync(out, zipSync(Object.fromEntries(files.map((f) => [path.relative(dist, f).split(path.sep).join('/'), readFileSync(f)]))));
console.log(`Wrote ${out}`);
