// Serves the built site the way GitHub Pages does, optionally below a folder:
//   node scripts/serve.mjs dist 4321 /repository/
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
const [dir = 'dist', port = '4321', base = '/'] = process.argv.slice(2);
const types = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', woff2: 'font/woff2', txt: 'text/plain', xml: 'application/xml' };
const root = path.resolve(dir);
http.createServer(async (req, res) => {
  const send = async (code, file) => { res.writeHead(code, { 'content-type': types[file.split('.').pop()] ?? 'application/octet-stream' }); res.end(await readFile(file)); };
  try {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (!url.startsWith(base)) throw 0;
    let file = path.join(root, url.slice(base.length));
    if (file !== root && !file.startsWith(root + path.sep)) throw 0;
    if ((await stat(file)).isDirectory()) {
      if (!url.endsWith('/')) { res.writeHead(301, { location: url + '/' }); return res.end(); }
      file = path.join(file, 'index.html');
    }
    await send(200, file);
  } catch { await send(404, path.join(root, '404.html')).catch(() => res.end()); }
}).listen(+port, '127.0.0.1', () => console.log(`http://localhost:${port}${base}`));
