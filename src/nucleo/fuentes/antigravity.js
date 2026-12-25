// Antigravity (aplicación y consola): una base SQLite por conversación en ~/.gemini/antigravity*/conversations.
// Los datos van en protobuf sin esquema público; sólo se leen los campos comprobados a mano.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CARPETA_HELIUM, sesionHelium } from './caseflow.js';
import { recortar } from './lineas.js';

const CASA = path.join(os.homedir(), '.gemini');
const HECHO = 3;
const TIPOS = {
  read_file: 'lee', list_dir: 'lee', grep_search: 'lee', find_file: 'lee', view_image: 'lee',
  run_command: 'ejecuta', manage_task: 'ejecuta', schedule: 'ejecuta', edit_file: 'escribe', write_file: 'escribe',
  webview_browser: 'navega', search_web: 'navega', read_url: 'navega', search_marketplace: 'navega',
  invoke_subagent: 'delega', send_message: 'delega',
};

function varint(b, i) {
  let r = 0; let m = 1;
  for (;;) { const x = b[i++]; if (x === undefined) throw new Error('corto'); r += (x & 127) * m; m *= 128; if (x < 128) return [r, i]; }
}
export function campos(b) {
  const o = {};
  let i = 0;
  while (i < b.length) {
    let k; let v;
    [k, i] = varint(b, i);
    const f = Math.floor(k / 8);
    const w = k & 7;
    if (w === 0) [v, i] = varint(b, i);
    else if (w === 2) { let n; [n, i] = varint(b, i); if (i + n > b.length) throw new Error('corto'); v = b.subarray(i, i + n); i += n; }
    else if (w === 1) { v = b.subarray(i, i + 8); i += 8; } else if (w === 5) { v = b.subarray(i, i + 4); i += 4; } else throw new Error('tipo');
    (o[f] ??= []).push(v);
  }
  return o;
}
const hora = (metadata) => { try { return (sub(campos(metadata), 1)?.[1]?.[0] ?? 0) * 1000; } catch { return 0; } };
const sub = (o, f) => { try { return o?.[f] ? campos(o[f][0]) : null; } catch { return null; } };

export function archivosAntigravity(casa = CASA) {
  const salida = [];
  for (const app of ['antigravity', 'antigravity-cli']) {
    const dir = path.join(casa, app, 'conversations');
    let n = [];
    try { n = fs.readdirSync(dir).filter((f) => f.endsWith('.db')); } catch { continue; }
    for (const f of n) {
      const ruta = path.join(dir, f);
      try {
        const s = fs.statSync(ruta);
        let { size: tamano, mtimeMs: mtime } = s;
        try { const w = fs.statSync(`${ruta}-wal`); if (w.size) { tamano += w.size; mtime = Math.max(mtime, w.mtimeMs); } /* vacío: lo crea la propia lectura */ } catch { /* sin WAL */ }
        salida.push({ ruta, tamano, mtime: Math.round(mtime) });
      } catch { /* ha desaparecido */ }
    }
  }
  return salida;
}

export function titulosAntigravity(casa = CASA) {
  const t = new Map();
  for (const app of ['antigravity', 'antigravity-cli']) {
    const ruta = path.join(casa, app, 'conversation_summaries.db');
    if (!fs.existsSync(ruta)) continue;
    try {
      const db = new DatabaseSync(ruta, { readOnly: true });
      for (const r of db.prepare("SELECT conversation_id id, title, preview FROM conversation_summaries").all()) {
        if (r.title || r.preview) t.set(`antigravity:${r.id}`, recortar(r.title || r.preview));
      }
      db.close();
    } catch { /* ocupada: se reintenta en la siguiente pasada */ }
  }
  return t;
}

export async function leerAntigravity(archivo, previo, { almacen, atribucion }) {
  const e = previo?.estado ?? { proyecto: null, paso: -1 };
  const id = path.basename(archivo.ruta, '.db');
  const propia = `antigravity:${id}`;
  let sesion = e.helium ?? propia;
  const db = new DatabaseSync(archivo.ruta, { readOnly: true });
  try {
    const meta = db.prepare('SELECT data FROM trajectory_metadata_blob LIMIT 1').get();
    if (meta?.data) {
      let cwd = null;
      try { cwd = Buffer.from(campos(campos(meta.data)[1][0])[1][0]).toString('utf8'); } catch { /* sin carpeta */ }
      const base = atribucion.deCarpeta(cwd);
      e.carpeta = !!cwd;
      if (!e.helium && cwd && CARPETA_HELIUM.test(cwd)) {
        const primero = db.prepare('SELECT metadata FROM steps ORDER BY idx').all().map((f) => hora(f.metadata)).find(Boolean);
        if (primero) { e.helium = sesion = sesionHelium(primero); almacen.titulo(sesion, 'antigravity', 'CaseFlow, casos de Helium'); almacen.mover(propia, sesion, base); }
      }
      if (base && base !== e.base) fijar(base);
      e.base = base;
    }
    e.sesion = sesion;
    // Los últimos pasos se reescriben mientras están en marcha, así que se vuelven a leer.
    const desde = Math.max(-1, e.paso - 4);
    const filas = db.prepare('SELECT idx, step_type tipo, status estado, metadata, step_payload carga FROM steps WHERE idx > ? ORDER BY idx').all(desde);
    almacen.transaccion(() => { for (const f of filas) paso(f); });
    modelos();
  } finally { db.close(); }
  almacen.guardarArchivo(archivo.ruta, archivo.tamano, archivo.mtime, 0, e);
  return e;

  function fijar(n) { if (!e.proyecto) almacen.rellenar(sesion, n); e.proyecto = n; }

  function paso(f) {
    e.paso = Math.max(e.paso, f.idx);
    let m;
    try { m = campos(f.metadata ?? new Uint8Array()); } catch { return; }
    const ts = (sub(m, 1)?.[1]?.[0] ?? 0) * 1000;
    if (!ts) return;
    const carga = f.carga ? Buffer.from(f.carga).toString('latin1') : '';
    let tipo = f.tipo === 15 ? 'piensa' : null;
    if (f.tipo === 132) {
      const n = /([a-z][a-z_]{3,40})[^a-z]{0,6}\{"/.exec(carga)?.[1];
      tipo = TIPOS[n] ?? 'piensa';
      const args = carga.slice(0, 4000);
      const escrito = tipo === 'escribe' && /"[A-Za-z_]*[Pp]ath"\s*:\s*"([^"]+)"/.exec(args)?.[1];
      const p = (escrito && atribucion.deEscritura(escrito)) || (!e.base && atribucion.deTexto(args));
      if (p) fijar(p);
    }
    e.ahora = f.estado === HECHO ? 'piensa' : tipo ?? 'piensa';
    e.marcha = f.estado !== HECHO && f.estado !== 6 && f.estado !== 7;
    e.ultimo = ts;
    if (tipo && !e.helium) almacen.accion({ id: `${propia}:${f.idx}`, servicio: 'antigravity', ts, sesion, proyecto: e.proyecto, tipo });
    const u = sub(m, 9);
    if (u) {
      almacen.uso({ id: `${propia}:${f.idx}`, servicio: 'antigravity', ts, sesion, proyecto: e.proyecto, modelo: u[1] ? `agy:${u[1][0]}` : null,
        entrada: u[2]?.[0], cacheLeida: u[5]?.[0], cacheEscrita: u[4]?.[0], salida: u[3]?.[0] });
      if (u[1]) e.pendientes = [...new Set([...(e.pendientes ?? []), u[1][0]])];
    }
  }
  function modelos() {
    // El nombre legible sólo aparece en algunas generaciones; basta con encontrarlo una vez.
    if (!e.pendientes?.length || e.modelosLeidos === e.pendientes.length) return;
    for (const f of db.prepare('SELECT data FROM gen_metadata ORDER BY idx DESC LIMIT 200').iterate()) {
      const g = sub(campos(f.data), 3);
      if (g?.[1] && g[28]) almacen.modelo(`agy:${g[1][0]}`, Buffer.from(g[28][0]).toString('utf8'));
    }
    e.modelosLeidos = e.pendientes.length;
  }
}
