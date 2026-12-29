// Draws public/img/<id>.webp and a small copy for the picker for every structure, and the social sharing image,
// with the site's own renderer in headless Chromium. Needs Playwright:
//   npm i --no-save playwright && npx playwright install chromium
//   npm run stills             or   npm run stills -- 8WLX
import { readFile, mkdir } from 'node:fs/promises';
import { stripTypeScriptTypes, createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = new URL('..', import.meta.url);
const list = JSON.parse(await readFile(new URL('src/data/structures.json', root)));
const only = process.argv.slice(2).map((s) => s.toUpperCase());
const code = stripTypeScriptTypes(await readFile(new URL('src/scripts/molecule.ts', root), 'utf8'), { mode: 'transform' })
  .replace(/^export /gm, '');
await mkdir(new URL('public/img/small/', root), { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 1200 } });
await page.setContent('<canvas style="position:fixed;inset:0;width:1200px;height:1200px"></canvas>');
await page.addScriptTag({ content: `${code}\nwindow.Molecule = Molecule;` });
await page.evaluate(() => { window.mol = new window.Molecule(document.querySelector('canvas'), { spin: false, dpr: 1 }); });

for (const s of list) {
  if (only.length && !only.includes(s.id)) continue;
  const data = JSON.parse(await readFile(new URL(`public/data/${s.id.toLowerCase()}.json`, root)));
  const url = await page.evaluate(([d, c]) => { window.mol.load(d, c); window.mol.draw(); return document.querySelector('canvas').toDataURL('image/png'); }, [data, s.colors ?? {}]);
  const out = new URL(`public/img/${s.id.toLowerCase()}.webp`, root);
  const info = await sharp(Buffer.from(url.split(',')[1], 'base64')).webp({ quality: 82, alphaQuality: 90 }).toFile(fileURLToPath(out));
  await sharp(fileURLToPath(out)).resize(180).webp({ quality: 82 }).toFile(fileURLToPath(new URL(`public/img/small/${s.id.toLowerCase()}.webp`, root)));
  console.log(`${s.id}: ${(info.size / 1024).toFixed(0)} KB`);
}

const font = await readFile(new URL('node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2', root), 'base64');
const still = await readFile(new URL('public/img/8wlx.webp', root), 'base64');
const logo = (await readFile(new URL('public/favicon.svg', root), 'utf8')).replace('<svg ', '<svg width="72" height="72" ');
await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(`<style>@font-face{font-family:S;src:url(data:font/woff2;base64,${font});font-weight:400 900}
body{margin:0;width:1200px;height:630px;background:radial-gradient(50% 80% at 74% 50%,#1b4576,transparent),#051a33;color:#fff;font-family:S;position:relative;overflow:hidden}
div{position:absolute;left:72px;top:150px}h1{margin:28px 0 22px;font-size:84px;line-height:1;letter-spacing:-.04em;width:620px}p{margin:0;font-size:29px;color:#d5e3f7}img{position:absolute;right:20px;top:15px;width:600px}</style>
<img src="data:image/webp;base64,${still}"><div>${logo}<h1>Structural Biochemistry Lab</h1><p>Dr. Ruchi Anand, IIT Bombay</p></div>`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: fileURLToPath(new URL('public/og.png', root)) });
await browser.close();
