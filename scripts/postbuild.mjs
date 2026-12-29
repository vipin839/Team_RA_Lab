// Runs after "astro build". Makes every internal link relative, so the site works
// at any address, and adds what depends on the final address when SITE_URL is set.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const dist = path.resolve(process.argv[2] ?? 'dist');
const siteUrl = process.env.SITE_URL?.replace(/\/*$/, '/') ?? '';
const files = (await readdir(dist, { recursive: true })).map((f) => f.split(path.sep).join('/'));
const pages = [];

const prefix = (file) => '../'.repeat(file.split('/').length - 1) || './';

for (const f of files) {
  const abs = path.join(dist, f);
  if (f.endsWith('.css')) {
    const css = await readFile(abs, 'utf8');
    await writeFile(abs, css.replace(/url\((["']?)\/(?!\/)/g, (_, q) => `url(${q}${prefix(f)}`));
  }
  if (!f.endsWith('.html')) continue;
  let html = await readFile(abs, 'utf8');
  const is404 = f === '404.html';
  const route = f.replace(/index\.html$/, '');
  if (is404) {
    // GitHub Pages serves this file at any depth, so links are resolved in the browser.
    const css = (await Promise.all([...html.matchAll(/<link rel="stylesheet" href="\/([^"]+)">/g)].map((m) => readFile(path.join(dist, m[1]), 'utf8')))).join('\n')
      .replace(/@font-face\s*{[^}]*}/g, '');
    const latin = files.find((x) => /-latin-wght-normal\.[^/]*woff2$/.test(x));
    const data = async (file, type) => `data:${type};base64,${await readFile(path.join(dist, file), 'base64')}`;
    const font = `@font-face{font-family:'Schibsted Grotesk Variable';font-weight:400 900;font-display:swap;src:url(${await data(latin, 'font/woff2')}) format('woff2')}`;
    const icon = await data('favicon.svg', 'image/svg+xml');
    html = html.replace(/<link rel="stylesheet"[^>]*>/g, '').replace(/<script type="module"[^>]*>[\s\S]*?<\/script>/g, '')
      .replace('</head>', () => `<style>${font}${css}</style></head>`)
      .replace('href="/favicon.svg"', `href="${icon}"`)
      .replace('<html lang="en">', '<html lang="en" class="no-menu">')
      .replace("document.documentElement.classList.add('js')", '');
    const known = siteUrl ? JSON.stringify(new URL(siteUrl).pathname) : 'null';
    html = html.replace('</body>', `<script>(async()=>{let base=${known};if(!base){const s='/'+location.pathname.split('/')[1]+'/';base='/';try{if(s!=='//'&&(await fetch(s+'research/',{method:'HEAD'})).ok)base=s}catch{}}document.querySelectorAll('a[href^="/"]').forEach(a=>a.setAttribute('href',base+a.getAttribute('href').slice(1)))})()</script></body>`);
  } else {
    html = html.replace(/\b(href|src|data-src|component-url|renderer-url)="\/(?!\/)([^"]*)"/g, (_, a, p) => `${a}="${prefix(f)}${p}"`);
    pages.push(route);
    if (siteUrl) {
      html = html.replace('</head>', `<link rel="canonical" href="${siteUrl}${route}"><meta property="og:url" content="${siteUrl}${route}"><meta property="og:image" content="${siteUrl}og.png"></head>`);
    }
  }
  await writeFile(abs, html);
}

await writeFile(path.join(dist, '.nojekyll'), '');
await writeFile(path.join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n${siteUrl ? `Sitemap: ${siteUrl}sitemap.xml\n` : ''}`);
if (siteUrl) {
  await writeFile(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.sort().map((p) => `  <url><loc>${siteUrl}${p}</loc></url>`).join('\n')}\n</urlset>\n`);
}
console.log(`Prepared ${pages.length} pages${siteUrl ? ` for ${siteUrl}` : ' with relative links'}.`);
