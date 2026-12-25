// Vista en el navegador para desarrollar. La aplicación de escritorio no abre ningún puerto.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearNucleo } from './nucleo.js';

const PUERTO = Number(process.env.PORT ?? 4620);
const UI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../ui');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const METODOS = new Set(['estado', 'proyecto', 'sesiones', 'csv', 'refrescar', 'guardarProyecto', 'skills', 'crearProyecto', 'abrir', 'entrar']);
const nucleo = crearNucleo(process.env.CAUDAL_CARPETA ? { carpeta: process.env.CAUDAL_CARPETA } : {});
nucleo.arrancar();

const permitido = new Set([`127.0.0.1:${PUERTO}`, `localhost:${PUERTO}`]);
http.createServer(async (req, res) => {
  const origen = req.headers.origin;
  if (!permitido.has(req.headers.host) || (origen && !permitido.has(origen.replace(/^http:\/\//, '')))) { res.writeHead(403).end(); return; }
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/cambios') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    res.write('data: 1\n\n');
    const quitar = nucleo.alCambiar(() => res.write('data: 1\n\n'));
    req.on('close', quitar);
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    const m = url.pathname.slice(5);
    if (req.method !== 'POST' || !METODOS.has(m) || req.headers['content-type'] !== 'application/json') { res.writeHead(404).end(); return; }
    let c = '';
    for await (const x of req) { c += x; if (c.length > 1e5) { res.writeHead(413).end(); return; } }
    try { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(await nucleo[m](...JSON.parse(c || '[]')) ?? null)); }
    catch (e) { if (!res.headersSent) res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: e.message })); }
    return;
  }
  const f = path.join(UI, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
  if (!f.startsWith(UI + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TIPOS[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(PUERTO, '127.0.0.1', () => console.log(`Caudal en http://localhost:${PUERTO}`));
