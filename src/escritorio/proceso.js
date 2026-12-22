// Proceso del núcleo: recibe órdenes de la ventana y avisa cuando cambia algo.
import { crearNucleo } from '../nucleo/nucleo.js';

const carpeta = process.argv[2];
// Los enlaces a otras aplicaciones sólo los puede abrir la ventana; aquí se le piden y se espera la respuesta.
const enlaces = new Map(); let n = 0;
const abrirEnlace = (enlace) => new Promise((ok, mal) => { n += 1; enlaces.set(n, { ok, mal }); process.parentPort.postMessage({ enlace, vuelta: n }); });
const nucleo = crearNucleo({ ...(carpeta && { carpeta }), abrirEnlace });
const POCO = 0.15;
nucleo.alCambiar(() => {
  const minimos = nucleo.limites().flatMap((s) => s.ventanas.filter((w) => w.restante < POCO && !w.supuesto)
    .map((w) => ({ servicio: s.id, nombre: s.nombre, id: w.id, restante: w.restante, reinicio: w.reinicio, ventana: [w.grupo, w.nombre].filter(Boolean).join(', ') })));
  process.parentPort.postMessage({ cambio: true, minimos });
});
process.parentPort.on('message', async ({ data: { id, metodo, args, parar, vuelta, fallo } }) => {
  if (vuelta) { const e = enlaces.get(vuelta); enlaces.delete(vuelta); if (fallo) e?.mal(new Error(fallo)); else e?.ok(true); return; }
  if (parar) { await nucleo.parar(); process.exit(0); }
  try { process.parentPort.postMessage({ id, valor: await nucleo[metodo](...args) }); } catch (e) { process.parentPort.postMessage({ id, error: e.message }); }
});
nucleo.arrancar();
