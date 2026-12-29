// Checks the built site: every internal link, image and data file must exist,
// every page needs one h1, a title and a description, and ids must be unique.
import { readFile, readdir, access } from 'node:fs/promises';
import path from 'node:path';
const dist = path.resolve(process.argv[2] ?? 'dist');
const files = (await readdir(dist, { recursive: true })).filter((f) => f.endsWith('.html'));
const problems = [];
let links = 0;
for (const f of files) {
  const html = await readFile(path.join(dist, f), 'utf8');
  const say = (m) => problems.push(`${f}: ${m}`);
  if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) say('needs exactly one h1');
  if (!/<title>[^<]+<\/title>/.test(html)) say('has no title');
  if (!/<meta name="description" content="[^"]+"/.test(html)) say('has no description');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) say(`repeats id "${id}"`);
  if (/<img(?![^>]*\salt[\s=>/])/.test(html)) say('has an image without alt');
  if (/\b(undefined|NaN|\[object Object\])\b/.test(html.replace(/<script[\s\S]*?<\/script>/g, ''))) say('shows an empty value');
  for (const [, , url] of html.matchAll(/\s(href|src|data-src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|tel:|data:|#)/.test(url)) continue;
    links++;
    if (url.startsWith('/') && f !== '404.html') { say(`absolute link ${url}`); continue; }
    let target = path.join(url.startsWith('/') ? dist : path.dirname(path.join(dist, f)), url.split(/[?#]/)[0]);
    if (url.split(/[?#]/)[0].endsWith('/')) target = path.join(target, 'index.html');
    await access(target).catch(() => say(`broken link ${url}`));
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`${files.length} pages checked, ${links} internal links all resolve.`);
