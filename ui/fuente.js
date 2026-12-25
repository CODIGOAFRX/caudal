// De dónde salen los datos: la aplicación de escritorio, la demostración o el servidor de desarrollo.
async function pedir(m, ...a) {
  const r = await fetch(`/api/${m}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(a) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error);
  return d;
}
const remoto = {
  alCambiar(fn) { new EventSource('/api/cambios').onmessage = fn; },
  ...Object.fromEntries(['estado', 'proyecto', 'sesiones', 'csv', 'refrescar', 'guardarProyecto', 'skills', 'crearProyecto', 'abrir', 'entrar'].map((m) => [m, (...a) => pedir(m, ...a)])),
};
export const fuente = window.caudal ?? window.caudalDemo ?? remoto;
