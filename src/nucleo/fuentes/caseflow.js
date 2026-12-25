// CaseFlow: Mateo (ChatGPT) y Vera (Claude) no dejan registro en Codex ni en Claude Code, así que se leen de su base.
// Nico trabaja con Antigravity, que ya guarda sus conversaciones: aquí se salta para no contarlo dos veces.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CASA = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData/Local'), 'dev.pedrogomez.caseflow');
const AGENTES = { chatgpt: { servicio: 'codex', nombre: 'Mateo' }, claude: { servicio: 'claude', nombre: 'Vera' } };

export function archivosCaseflow(casa = CASA) {
  const ruta = path.join(casa, 'caseflow.db');
  try {
    let { size: tamano, mtimeMs: mtime } = fs.statSync(ruta);
    try { const w = fs.statSync(`${ruta}-wal`); if (w.size) { tamano += w.size; mtime = Math.max(mtime, w.mtimeMs); } } catch { /* sin WAL */ }
    return [{ ruta, tamano, mtime: Math.round(mtime) }];
  } catch { return []; /* no está instalado */ }
}

export async function leerCaseflow(archivo, previo, { almacen, atribucion }) {
  const db = new DatabaseSync(archivo.ruta, { readOnly: true });
  let filas;
  try {
    filas = db.prepare(`SELECT c.id, c.agente, c.tokens, c.entrado, coalesce(c.terminado, c.empezado, c.entrado) momento, j.inicio
      FROM casos c JOIN jornadas j ON j.id = c.jornada WHERE c.tokens > 0 AND c.agente IS NOT NULL`).all();
  } finally { db.close(); }

  const proyecto = atribucion.carpetas().get('caseflow')?.nombre ?? 'CaseFlow';
  const antes = previo?.estado?.casos ?? {};
  const casos = {};
  almacen.transaccion(() => {
    almacen.modelo('caseflow', 'CaseFlow (modelo sin indicar)');
    for (const f of filas) {
      // El total es del caso, no del agente. Si otro lo retoma, sólo es suyo lo que crece desde entonces.
      const clave = `${f.entrado}:${f.id}`;
      const partes = { ...antes[clave] };
      const nuevos = f.tokens - Object.values(partes).reduce((a, b) => a + b, 0);
      if (nuevos > 0) partes[f.agente] = (partes[f.agente] ?? 0) + nuevos;
      casos[clave] = partes;
      const a = AGENTES[f.agente];
      if (!a || nuevos <= 0) continue;
      const sesion = `${a.servicio}:caseflow-${f.inicio}`;
      almacen.titulo(sesion, a.servicio, `CaseFlow, casos de ${a.nombre}`);
      // Sólo hay un total por caso, sin separar la caché ni la salida: va entero como entrada.
      almacen.uso({ id: `caseflow:${clave}:${f.agente}`, servicio: a.servicio, ts: Date.parse(f.momento), sesion, proyecto, modelo: 'caseflow', entrada: partes[f.agente] });
    }
  });
  const e = { casos };
  almacen.guardarArchivo(archivo.ruta, archivo.tamano, archivo.mtime, 0, e);
  return e;
}
