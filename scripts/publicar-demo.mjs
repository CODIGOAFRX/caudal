// Copia la interfaz y la demo inventada al portfolio. Nunca copia datos de este equipo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ui = fileURLToPath(new URL('../ui/', import.meta.url));
const destino = fileURLToPath(new URL('../../portfolio/proyecto/caudal/demo/', import.meta.url));
const V = new Date().toISOString().replace(/\D/g, '').slice(0, 12);
fs.mkdirSync(path.join(destino, 'fuentes'), { recursive: true });
for (const f of ['app.js', 'dibujo.js', 'fuente.js', 'demo.js', 'transiciones.js', 'estilo.css', 'transiciones.css', 'icono.svg']) {
  let t = fs.readFileSync(path.join(ui, f), 'utf8');
  t = t.replace(/from '\.\/(\w+)\.js'/g, `from './$1.js?v=${V}'`).replaceAll('url("fuentes/', 'url("/proyecto/caudal/fuentes/');
  fs.writeFileSync(path.join(destino, f), t);
}
fs.rmSync(path.join(destino, 'fuentes'), { recursive: true });
let h = fs.readFileSync(path.join(ui, 'index.html'), 'utf8');
h = h.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]+>/, '\n<meta name="robots" content="noindex">')
  .replace('<title>Caudal</title>', '<title>Caudal, demo</title>')
  .replace('href="fuentes/', 'href="/proyecto/caudal/fuentes/')
  .replace(/(href|src)="(icono\.svg|estilo\.css|transiciones\.css|app\.js)"/g, `$1="/proyecto/caudal/demo/$2?v=${V}"`)
  .replace('<script type="module"', `<script src="/proyecto/caudal/demo/demo.js?v=${V}"></script>\n<script type="module"`);
fs.writeFileSync(path.join(destino, 'index.html'), h);
console.log('Demo copiada', V);
