// Dibuja el icono: las tres corrientes que se juntan, en una rejilla de 16×16.
import fs from 'node:fs';
import zlib from 'node:zlib';

const N = 16; const LADO = 512; const E = LADO / N;
const FONDO = [14, 15, 18]; const COLORES = [[217, 119, 87], [53, 164, 124], [66, 133, 244]];
const celda = Array.from({ length: N }, () => Array(N).fill(FONDO));
for (let x = 1; x < 15; x++) {
  const j = Math.min(1, (x - 1) / 8);
  for (let k = 0; k < 3; k++) { const y = Math.round((2 + k * 5) * (1 - j) + (5 + k * 2) * j); celda[y][x] = COLORES[k]; celda[y + 1][x] = COLORES[k]; }
}
const crudo = Buffer.alloc(LADO * (LADO * 3 + 1));
for (let y = 0; y < LADO; y++) for (let x = 0; x < LADO; x++) crudo.set(celda[Math.floor(y / E)][Math.floor(x / E)], y * (LADO * 3 + 1) + 1 + x * 3);
const trozo = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const s = Buffer.alloc(4); s.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([s, b, c]); };
const cab = Buffer.alloc(13); cab.writeUInt32BE(LADO, 0); cab.writeUInt32BE(LADO, 4); cab[8] = 8; cab[9] = 2;
fs.mkdirSync('recursos', { recursive: true });
fs.writeFileSync('recursos/icono.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', cab), trozo('IDAT', zlib.deflateSync(crudo)), trozo('IEND', Buffer.alloc(0))]));
const rects = celda.flatMap((f, y) => f.map((c, x) => (c === FONDO ? '' : `<path fill="rgb(${c})" d="M${x} ${y}h1v1h-1z"/>`))).join('');
fs.writeFileSync('ui/icono.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges"><path fill="rgb(${FONDO})" d="M0 0h16v16H0z"/>${rects}</svg>`);
