// Packs dist/ into ra-lab-github-pages.zip, with index.html at the top level.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
const out = new URL('../ra-lab-github-pages.zip', import.meta.url).pathname;
rmSync(out, { force: true });
execFileSync('zip', ['-qr', '-X', out, '.'], { cwd: new URL('../dist', import.meta.url).pathname });
console.log(`Wrote ${out}`);
