// Proceso del núcleo: recibe órdenes de la ventana y avisa cuando cambia algo.
import { crearNucleo } from '../nucleo/nucleo.js';

const carpeta = process.argv[2];
const nucleo = crearNucleo(carpeta ? { carpeta } : {});
const POCO = 0.15;
nucleo.alCambiar(() => {
  const minimos = nucleo.limites().flatMap((s) => s.ventanas.filter((w) => w.restante < POCO && !w.supuesto)
    .map((w) => ({ servicio: s.id, nombre: s.nombre, id: w.id, restante: w.restante, reinicio: w.reinicio, ventana: [w.grupo, w.nombre].filter(Boolean).join(', ') })));
  process.parentPort.postMessage({ cambio: true, minimos });
});
process.parentPort.on('message', async ({ data: { id, metodo, args, parar } }) => {
  if (parar) { await nucleo.parar(); process.exit(0); }
  try { process.parentPort.postMessage({ id, valor: await nucleo[metodo](...args) }); } catch (e) { process.parentPort.postMessage({ id, error: e.message }); }
});
nucleo.arrancar();
