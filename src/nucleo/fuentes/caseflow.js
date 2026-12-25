// CaseFlow: Sol (ChatGPT) y Sonnet (Claude) no dejan registro en Codex ni en Claude Code, así que se leen de su base.
// Helium trabaja con Antigravity, que ya guarda los tokens de cada conversación: de aquí sólo sale lo que está haciendo.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CASA = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData/Local'), 'dev.pedrogomez.caseflow');
// El modelo es el que usa CaseFlow cuando la persona no ha elegido otro.
const AGENTES = {
  chatgpt: { servicio: 'codex', nombre: 'Sol', modelo: 'gpt-6.2-sol' },
  claude: { servicio: 'claude', nombre: 'Sonnet', modelo: 'sonnet' },
  google: { servicio: 'antigravity', nombre: 'Helium', modelo: 'gemini-helium', aparte: true },
};
const TIPOS = { consultar_pedido: 'lee', consultar_politica: 'lee', consultar_stock: 'lee', responder_cliente: 'escribe', escalar_a_persona: 'delega' };
const RECIENTE = 2 * 60e3;

export function archivosCaseflow(casa = CASA) {
  const ruta = path.join(casa, 'caseflow.db');
  try {
    let { size: tamano, mtimeMs: mtime } = fs.statSync(ruta);
    try { const w = fs.statSync(`${ruta}-wal`); if (w.size) { tamano += w.size; mtime = Math.max(mtime, w.mtimeMs); } } catch { /* sin WAL */ }
    return [{ ruta, tamano, mtime: Math.round(mtime) }];
  } catch { return []; /* no está instalado */ }
}

const sesionDe = (agente, inicio) => `${AGENTES[agente].servicio}:caseflow-${inicio}`;

// Antigravity abre una conversación por caso. Todas las de una jornada son la misma sesión de Helium.
export const CARPETA_HELIUM = /[\\/]caseflow-google[\\/]?$/i;
export function sesionHelium(ts, casa = CASA) {
  let inicio = 'anteriores';
  try {
    const db = new DatabaseSync(path.join(casa, 'caseflow.db'), { readOnly: true });
    // Antigravity apunta la hora en segundos enteros: el primer paso puede quedar justo antes del inicio.
    try { inicio = db.prepare('SELECT inicio FROM jornadas WHERE inicio <= ? ORDER BY id DESC LIMIT 1').get(new Date(ts + 1000).toISOString())?.inicio ?? inicio; } finally { db.close(); }
  } catch { /* CaseFlow ya no está */ }
  return sesionDe('google', inicio);
}

// Entre un caso y el siguiente se le sigue dando por ocupado unos segundos. Con un caso entre manos, mientras dé señales.
export const caseflowActivos = (e, ahora) => (e?.vivos ?? []).filter((v) => ahora - v.ultimo < (v.ocupado ? 3 * 60e3 : 6e3))
  .map((v) => ({ sesion: v.sesion, titulo: v.titulo, desde: v.desde, estado: 'trabaja', tipo: v.tipo }));

export async function leerCaseflow(archivo, previo, { almacen, atribucion }, ahora = Date.now()) {
  const antes = previo?.estado ?? {};
  const db = new DatabaseSync(archivo.ruta, { readOnly: true });
  let filas; let pasos; let elegidos; let jornada;
  try {
    filas = db.prepare(`SELECT c.id, c.jornada, c.agente, c.estado, c.asunto, c.tokens, c.entrado, coalesce(c.terminado, c.empezado, c.entrado) momento, j.inicio
      FROM casos c JOIN jornadas j ON j.id = c.jornada WHERE c.agente IS NOT NULL ORDER BY c.id`).all();
    const ultimo = db.prepare('SELECT max(id) id FROM eventos').get().id ?? 0;
    pasos = db.prepare(`SELECT e.id, e.agente, e.tipo, e.momento, json_extract(e.datos, '$.herramienta') herramienta, j.inicio
      FROM eventos e JOIN jornadas j ON j.id = e.jornada
      WHERE e.id > ? AND e.agente IS NOT NULL AND e.tipo IN ('agente.pensando', 'herramienta.llamada') ORDER BY e.id`).all(ultimo < (antes.evento ?? 0) ? 0 : antes.evento ?? 0);
    elegidos = Object.fromEntries(db.prepare('SELECT id, modelo FROM agentes').all().map((a) => [a.id, a.modelo]));
    jornada = db.prepare("SELECT id, inicio FROM jornadas WHERE estado = 'en_marcha' ORDER BY id DESC LIMIT 1").get();
    antes.evento = ultimo;
  } finally { db.close(); }

  const proyecto = atribucion.carpetas().get('caseflow')?.nombre ?? 'CaseFlow';
  // CaseFlow no apunta el modelo de cada caso: sólo se sabe el de los que se ven en marcha.
  const modeloDe = (agente, momento) => {
    if (ahora - momento > RECIENTE) return 'caseflow';
    const m = elegidos[agente] ?? AGENTES[agente].modelo;
    return agente === 'claude' ? `claude-${m}` : m;
  };
  const conUso = almacen.db.prepare('SELECT 1 FROM usos WHERE sesion = ? LIMIT 1');
  const casos = {};
  const pasosDe = { ...antes.pasos };
  almacen.transaccion(() => {
    almacen.modelo('caseflow', 'CaseFlow (modelo sin indicar)');
    for (const p of pasos) {
      const a = AGENTES[p.agente];
      if (!a) continue;
      const tipo = p.tipo === 'agente.pensando' ? 'piensa' : TIPOS[p.herramienta] ?? 'ejecuta';
      const ts = Date.parse(p.momento);
      almacen.accion({ id: `caseflow:${p.momento}:${p.id}`, servicio: a.servicio, ts, sesion: sesionDe(p.agente, p.inicio), proyecto, tipo });
      pasosDe[p.agente] = { tipo, ts };
    }
    for (const f of filas) {
      const a = AGENTES[f.agente];
      // El total es del caso, no del agente. Si otro lo retoma, sólo es suyo lo que crece desde entonces.
      const clave = `${f.entrado}:${f.id}`;
      const partes = { ...antes.casos?.[clave] };
      const nuevos = f.tokens - Object.values(partes).reduce((x, y) => x + y, 0);
      if (nuevos > 0) partes[f.agente] = (partes[f.agente] ?? 0) + nuevos;
      casos[clave] = partes;
      if (!a) continue;
      const sesion = sesionDe(f.agente, f.inicio);
      almacen.titulo(sesion, a.servicio, `CaseFlow, casos de ${a.nombre}`);
      const ts = Date.parse(f.momento);
      if (a.aparte) {
        // Hasta que Antigravity apunta su primera respuesta, para que ya se sepa de qué proyecto es.
        if (f.estado === 'en_curso' && !conUso.get(sesion)) almacen.uso({ id: `caseflow:${clave}:${f.agente}`, servicio: a.servicio, ts, sesion, proyecto, modelo: modeloDe(f.agente, ts) });
        continue;
      }
      // Se apunta desde que empieza, aunque aún no haya gasto, para que se sepa de qué proyecto y modelo es.
      // Sólo hay un total por caso, sin separar la caché ni la salida: va entero como entrada.
      if (nuevos > 0 || (f.estado === 'en_curso' && !partes[f.agente])) {
        almacen.uso({ id: `caseflow:${clave}:${f.agente}`, servicio: a.servicio, ts, sesion, proyecto, modelo: modeloDe(f.agente, ts), entrada: partes[f.agente] });
      }
    }
  });

  const vivos = !jornada ? [] : Object.entries(AGENTES).flatMap(([id, a]) => {
    const suyos = filas.filter((f) => f.jornada === jornada.id && f.agente === id);
    if (!suyos.length) return [];
    const caso = suyos.find((f) => f.estado === 'en_curso');
    const paso = pasosDe[id];
    return [{ sesion: sesionDe(id, jornada.inicio), titulo: `${a.nombre} en CaseFlow${caso ? `: ${caso.asunto}` : ''}`, desde: Date.parse(jornada.inicio) - 1,
      ocupado: !!caso, tipo: paso?.tipo ?? 'piensa', ultimo: Math.max(paso?.ts ?? 0, ...suyos.map((f) => Date.parse(f.momento))) }];
  });
  const e = { casos, pasos: pasosDe, evento: antes.evento, vivos };
  almacen.guardarArchivo(archivo.ruta, archivo.tamano, archivo.mtime, 0, e);
  return e;
}
