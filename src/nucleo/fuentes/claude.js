// Claude Code: ~/.claude/projects/**/*.jsonl (también los subagentes) y ~/.claude/sessions/*.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lineas, listar, recortar } from './lineas.js';

const CASA = path.join(os.homedir(), '.claude');

export function tipoClaude(n) {
  if (/^(Read|Grep|Glob|LS|NotebookRead|ToolSearch|Skill)$/.test(n)) return 'lee';
  if (/^(Write|Edit|MultiEdit|NotebookEdit)$/.test(n)) return 'escribe';
  if (/^(Bash|PowerShell|BashOutput|Monitor)$/.test(n) || /terminal/i.test(n)) return 'ejecuta';
  if (/^(Agent|Task|SendMessage|SubagentHandback)$/.test(n) || /start_session/.test(n)) return 'delega';
  if (/^Web/.test(n) || /browser|chrome|computer|playwright/i.test(n)) return 'navega';
  if (/update_plan|wrap_up|Todo|mark_chapter|AskUser|PlanMode/i.test(n)) return 'piensa';
  return /^mcp__/.test(n) ? 'navega' : 'piensa';
}

export const archivosClaude = (casa = CASA) => listar(path.join(casa, 'projects'), (f) => f.endsWith('.jsonl'));

export async function leerClaude(archivo, previo, { almacen, atribucion }) {
  const e = previo?.estado ?? { proyecto: null };
  const desde = previo && previo.leido <= archivo.tamano ? previo.leido : 0;
  let hasta = desde;
  const lote = [];
  for await (const l of lineas(archivo.ruta, desde)) { hasta = l.hasta; if (interesa(l.linea)) lote.push(l.linea); if (lote.length >= 400) volcar(); }
  volcar();
  almacen.guardarArchivo(archivo.ruta, archivo.tamano, archivo.mtime, hasta, e);
  return e;

  function interesa(b) {
    return b.includes('"type":"assistant"') || b.includes('"type":"user"') || b.includes('-title"');
  }
  function volcar() { if (lote.length) almacen.transaccion(() => { for (const b of lote) linea(b); }); lote.length = 0; }

  function linea(b) {
    if (!b.includes('"type":"assistant"') && b.includes('"tool_result"')) { e.ahora = 'piensa'; return; }
    let d;
    try { d = JSON.parse(b.toString('utf8')); } catch { return; }
    const sesion = d.sessionId && `claude:${d.sessionId}`;
    if (!sesion) return;
    e.sesion = sesion;
    if (d.type === 'custom-title' || d.type === 'ai-title') {
      const t = d.customTitle ?? d.aiTitle;
      if (t && !(e.tituloPropio && d.type === 'ai-title')) { almacen.titulo(sesion, 'claude', recortar(t)); e.tituloPropio = d.type === 'custom-title'; }
      return;
    }
    if (d.type === 'user') {
      e.ahora = 'piensa';
      const c = d.message?.content;
      const texto = typeof c === 'string' ? c : c?.find?.((x) => x.type === 'text')?.text;
      if (texto && !d.isMeta && !d.isSidechain && !e.titulado) { almacen.titulo(sesion, 'claude', recortar(texto), false); e.titulado = true; }
      return;
    }
    if (d.type !== 'assistant' || !d.message) return;
    const m = d.message;
    const ts = Date.parse(d.timestamp);
    if (!ts || m.model === '<synthetic>') return;

    const base = atribucion.deCarpeta(d.cwd);
    let nuevo = null;
    if (base && base !== e.base) nuevo = base;
    e.base = base;
    const bloques = Array.isArray(m.content) ? m.content : [];
    for (const x of bloques) {
      if (x.type !== 'tool_use') continue;
      const tipo = tipoClaude(x.name);
      const escrito = tipo === 'escribe' && atribucion.deEscritura(x.input?.file_path ?? x.input?.notebook_path ?? '');
      if (escrito) nuevo = escrito;
      else if (!base) nuevo = atribucion.deTexto(JSON.stringify(x.input ?? {})) ?? nuevo;
      e.ahora = tipo;
      e.accion = { id: x.id, tipo };
    }
    if (nuevo) fijar(sesion, nuevo);
    const pensado = bloques.some((x) => x.type === 'thinking');
    if (pensado) almacen.accion({ id: `${m.id}:t`, servicio: 'claude', ts, sesion, proyecto: e.proyecto, tipo: 'piensa' });
    for (const x of bloques) if (x.type === 'tool_use') almacen.accion({ id: x.id, servicio: 'claude', ts, sesion, proyecto: e.proyecto, tipo: tipoClaude(x.name) });
    if (m.usage && m.id) {
      const u = m.usage;
      almacen.uso({ id: m.id, servicio: 'claude', ts, sesion, proyecto: e.proyecto, modelo: m.model,
        entrada: u.input_tokens, cacheLeida: u.cache_read_input_tokens, cacheEscrita: u.cache_creation_input_tokens, salida: u.output_tokens });
    }
  }
  function fijar(sesion, p) { if (!e.proyecto) almacen.rellenar(sesion, p); e.proyecto = p; }
}

function vivo(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

// Sesiones abiertas ahora mismo, con el estado que publica el propio Claude Code.
export function abiertasClaude(casa = CASA) {
  const dir = path.join(casa, 'sessions');
  let n = [];
  try { n = fs.readdirSync(dir).filter((f) => f.endsWith('.json')); } catch { return []; }
  const salida = [];
  for (const f of n) {
    try {
      const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (d.sessionId && vivo(d.pid)) salida.push({ sesion: `claude:${d.sessionId}`, estado: d.status, titulo: d.name, cwd: d.cwd, desde: d.promptedAt ?? d.statusUpdatedAt ?? d.updatedAt, cambio: d.updatedAt });
    } catch { /* a medio escribir */ }
  }
  return salida;
}
