// Combines the built pages into one document (preview/index.html) that switches
// pages with #links, for hosts that show a single page. Not used on GitHub Pages.
import { readFile, writeFile, readdir, cp, rm } from 'node:fs/promises';
import path from 'node:path';
const dist = path.resolve('dist'), out = path.resolve('preview');
await rm(out, { recursive: true, force: true });
await cp(dist, out, { recursive: true, filter: (f) => !/\.(html|txt|xml)$|\.nojekyll$|og\.png$/.test(f) });
const files = (await readdir(dist, { recursive: true })).filter((f) => f.endsWith('index.html'));
const slug = (route) => route.replace(/\/$/, '').replace(/\//g, '-') || 'home';
const parts = {};
let shell = '';
for (const f of files) {
  const route = f.replace(/index\.html$/, '');
  let html = await readFile(path.join(dist, f), 'utf8');
  html = html.replace(/\s(href|src|data-src)="((?!https?:|mailto:|tel:|data:|#)[^"]*)"/g, (_, a, url) => {
    const [q, hash] = url.split('#');
    const p = q.split('?')[0];
    const abs = path.posix.normalize(path.posix.join('/', route, p)).slice(1);
    return a === 'href' && (abs === '' || abs.endsWith('/')) ? ` href="#${hash && abs !== 'structures/' ? hash : slug(abs)}"` : ` ${a}="./${abs}"`;
  });
  if (!route) shell = html;
  const [, attrs, body] = html.match(/<main id="main"([^>]*)>([\s\S]*?)<\/main>/);
  parts[slug(route)] = `<div data-route="${slug(route)}"${attrs.replace('data-page', 'data-name')} hidden>${body}</div>`;
}
const router = `<script>{
const show=()=>{const h=location.hash.slice(1);const pages=[...document.querySelectorAll('[data-route]')];
if(h==='main')return;const spot=h&&document.getElementById(h),inner=spot&&spot.closest('[data-route]');const on=pages.find(p=>p.dataset.route===h)||inner||pages.find(p=>p.dataset.route==='home');
pages.forEach(p=>p.hidden=p!==on);document.title=on.dataset.title;
document.querySelectorAll('#site-nav a').forEach(a=>{const s=a.hash.slice(1);s===on.dataset.route||on.dataset.route.startsWith(s+'-')?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')});
on===inner?spot.scrollIntoView():scrollTo(0,0)};addEventListener('hashchange',show);show()}</script>`;
const order = ['home', ...Object.keys(parts).filter((k) => k !== 'home').sort()];
shell = shell.replace(/<main id="main"[\s\S]*<\/main>/, () => `<main id="main">${order.map((k) => parts[k]).join('\n')}</main>`)
  .replace('<html lang="en">', '<html lang="en" data-preview="1">')
  .replace(/(<\/title>)/, '$1<meta name="claude:search" content="Website for a structural biochemistry research lab, with a rotating 3D protein on the home page. Pages cover research topics, searchable publications, an interactive molecular structure viewer, team and contact details. Ice-blue pages with deep navy panels.">')
  .replace('</body>', () => `${router}</body>`);

// Fold styles, script, fonts, photos and figures into the page. Molecule data and
// stills stay beside it because the viewer loads them on demand.
const types = { woff2: 'font/woff2', webp: 'image/webp', svg: 'image/svg+xml' };
const uri = async (p) => `data:${types[p.split('.').pop()]};base64,${await readFile(path.join(dist, p), 'base64')}`;
const swap = async (text, re, fn) => {
  const found = await Promise.all([...text.matchAll(re)].map(fn));
  let i = 0;
  return text.replace(re, () => found[i++]);
};
shell = await swap(shell, /<link rel="stylesheet" href="\.\/([^"]+)">/g, async ([, p]) => {
  const css = await readFile(path.join(dist, p), 'utf8');
  return `<style>${await swap(css, /url\(["']?(?:\.\.?\/)+([^)"']+)["']?\)/g, async ([, q]) => `url(${await uri(q)})`)}</style>`;
});
shell = await swap(shell, /<script type="module" src="\.\/([^"]+)"><\/script>/g, async ([, p]) => `<script type="module">${await readFile(path.join(dist, p), 'utf8')}</script>`);
shell = await swap(shell, /(src|href)="\.\/((?:photos|figures)\/[^"]+|favicon\.svg)"/g, async ([, a, p]) => `${a}="${await uri(p)}"`);
for (const d of ['assets', 'photos', 'figures', 'favicon.svg']) await rm(path.join(out, d), { recursive: true, force: true });
await writeFile(path.join(out, 'index.html'), shell);
console.log(`preview/index.html holds ${order.length} pages: ${order.join(', ')}`);
