// Lectura incremental de JSONL: sólo lo que ha crecido, sin pasar a texto las líneas que no interesan.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export async function* lineas(ruta, desde = 0) {
  let flujo = fs.createReadStream(ruta, { start: desde, highWaterMark: 1 << 20 });
  if (ruta.endsWith('.zst')) flujo = flujo.pipe(zlib.createZstdDecompress());
  let resto = [];
  let hasta = desde;
  for await (const trozo of flujo) {
    let i = 0;
    for (;;) {
      const j = trozo.indexOf(10, i);
      if (j < 0) break;
      const cola = trozo.subarray(i, j);
      const linea = resto.length ? Buffer.concat([...resto, cola]) : cola;
      resto = [];
      hasta += linea.length + 1;
      i = j + 1;
      yield { linea, hasta };
    }
    if (i < trozo.length) resto.push(Buffer.from(trozo.subarray(i)));
  }
}

export function listar(raiz, filtro) {
  let nombres;
  try { nombres = fs.readdirSync(raiz, { recursive: true }); } catch { return []; }
  const salida = [];
  for (const n of nombres) {
    if (!filtro(n)) continue;
    const ruta = path.join(raiz, n);
    try { const s = fs.statSync(ruta); salida.push({ ruta, tamano: s.size, mtime: Math.round(s.mtimeMs) }); } catch { /* ha desaparecido */ }
  }
  return salida;
}

export const recortar = (t, n = 90) => {
  const limpio = String(t).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return limpio.length > n ? `${limpio.slice(0, n - 1).trimEnd()}…` : limpio;
};
