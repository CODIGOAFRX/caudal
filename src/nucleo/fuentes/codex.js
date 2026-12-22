// Codex (ChatGPT): ~/.codex/sessions/**/rollout-*.jsonl, y .jsonl.zst cuando Codex comprime las antiguas.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lineas, listar, recortar } from './lineas.js';

const CASA = path.join(os.homedir(), '.codex');
const TIPOS = { CommandExecution: 'ejecuta', FileChange: 'escribe', Reasoning: 'piensa', ImageView: 'lee', McpToolCall: 'navega', Extension: 'navega', WebSearch: 'navega', CollabAgentToolCall: 'delega', ContextCompaction: 'piensa' };
const CLAVES = ['"token_usage_record"', '"item_completed"', '"task_started"', '"task_complete"', '"turn_aborted"', '"session_meta"', '"turn_context"', '"token_count"', '_call"'];
const LECTURA = /^\s*(get-content|get-childitem|select-string|cat|ls|dir|rg|grep|head|tail|type|sed -n|find)\b/i;

export function archivosCodex(casa = CASA) {
  const todos = [...listar(path.join(casa, 'sessions'), (f) => /\.jsonl(\.zst)?$/.test(f)), ...listar(path.join(casa, 'archived_sessions'), (f) => /\.jsonl(\.zst)?$/.test(f))];
  const planos = new Set(todos.filter((a) => a.ruta.endsWith('.jsonl')).map((a) => a.ruta));
  return todos.filter((a) => !(a.ruta.endsWith('.zst') && planos.has(a.ruta.slice(0, -4))));
}

export function titulosCodex(casa = CASA) {
  const t = new Map();
  try {
    for (const l of fs.readFileSync(path.join(casa, 'session_index.jsonl'), 'utf8').split('\n')) {
      if (l) { const d = JSON.parse(l); t.set(`codex:${d.id}`, d.thread_name); }
    }
  } catch { /* sin índice */ }
  return t;
}

export async function leerCodex(archivo, previo, { almacen, atribucion }) {
  const zst = archivo.ruta.endsWith('.zst');
  const sigue = !zst && previo && previo.leido <= archivo.tamano;
  const e = sigue ? previo.estado : { proyecto: null };
  let hasta = sigue ? previo.leido : 0;
  const lote = [];
  for await (const l of lineas(archivo.ruta, hasta)) {
    hasta = l.hasta;
    if (CLAVES.some((c) => l.linea.subarray(0, 400).includes(c))) lote.push({ b: l.linea, pos: l.hasta });
    if (lote.length >= 400) volcar();
  }
  volcar();
  almacen.guardarArchivo(archivo.ruta, archivo.tamano, archivo.mtime, zst ? archivo.tamano : hasta, e);
  return e;

  function volcar() { if (lote.length) almacen.transaccion(() => { for (const x of lote) linea(x.b, x.pos); }); lote.length = 0; }

  function linea(b, pos) {
    let d;
    try { d = JSON.parse(b.toString('utf8')); } catch { return; }
    const p = d.payload ?? {};
    const ts = Date.parse(d.timestamp);
    if (d.type === 'session_meta') {
      if (e.sesion) return; // las bifurcaciones repiten la cabecera del original
      e.revision = p.thread_source === 'guardian_review';
      // Las revisiones automáticas cuentan en la sesión que las pidió.
      e.sesion = `codex:${(e.revision && (p.parent_thread_id ?? p.session_id)) || p.id}`;
      carpeta(p.cwd);
      return;
    }
    if (!e.sesion) return;
    if (d.type === 'turn_context') { carpeta(p.cwd); if (p.model) e.modelo = p.model; return; }
    if (d.type === 'token_usage_record') { e.conRegistro = true; uso(p.response_id, p.model, p.usage, ts); return; }
    if (d.type === 'response_item') {
      if (/_call$/.test(p.type)) { e.ahora = /exec|shell/.test(p.name ?? '') ? 'ejecuta' : 'navega'; texto(p.input ?? p.arguments); }
      return;
    }
    switch (p.type) {
      case 'token_count': // versiones antiguas, sin registro por respuesta
        if (!e.conRegistro && p.info?.last_token_usage && !p.info.last_usage_includes_reasoning) uso(`${e.sesion}:${pos}`, e.modelo, p.info.last_token_usage, ts);
        break;
      case 'task_started': e.turno = ts; e.ahora = 'piensa'; break;
      case 'task_complete': case 'turn_aborted': e.turno = null; e.ahora = null; break;
      case 'item_completed': elemento(p.item ?? {}, p.completed_at_ms ?? ts); break;
    }
  }
  function carpeta(cwd) {
    const c = atribucion.deCarpeta(cwd);
    if (c && c !== e.base) fijar(c);
    e.base = c;
  }
  function texto(t) { if (!e.base && typeof t === 'string') { const n = atribucion.deTexto(t); if (n) fijar(n); } }
  function fijar(n) { if (!e.proyecto) almacen.rellenar(e.sesion, n); e.proyecto = n; }
  function uso(id, modelo, u, ts) {
    if (!id || !u) return;
    const cache = u.cached_input_tokens ?? 0;
    const escrita = u.cache_write_input_tokens ?? 0;
    almacen.uso({ id, servicio: 'codex', ts, sesion: e.sesion, proyecto: e.proyecto, modelo,
      entrada: Math.max(0, (u.input_tokens ?? 0) - cache - escrita), cacheLeida: cache, cacheEscrita: escrita, salida: u.output_tokens });
  }
  function elemento(x, ts) {
    if (x.type === 'UserMessage') {
      const t = x.content?.find?.((c) => c.text)?.text;
      if (t && !e.titulado && !e.revision) { almacen.titulo(e.sesion, 'codex', recortar(t), false); e.titulado = true; }
      e.ahora = 'piensa';
      return;
    }
    let tipo = TIPOS[x.type];
    if (!tipo) return;
    if (x.type === 'FileChange') for (const r of Object.keys(x.changes ?? {})) { const n = atribucion.deEscritura(r); if (n) fijar(n); }
    if (x.type === 'CommandExecution') {
      const orden = [].concat(x.command ?? []).at(-1) ?? '';
      if (LECTURA.test(orden)) tipo = 'lee';
      texto(orden);
    }
    e.ahora = 'piensa';
    if (e.revision || !x.id) return;
    almacen.accion({ id: x.id, servicio: 'codex', ts, sesion: e.sesion, proyecto: e.proyecto, tipo });
  }
}
