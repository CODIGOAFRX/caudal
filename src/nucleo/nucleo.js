// Coordina: repasa los registros, pregunta los límites y avisa cuando algo cambia.
import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { abrirAlmacen } from './almacen.js';
import { crearAtribucion, raicesPorDefecto } from './proyectos.js';
import { crearConsultas, GENERAL } from './consultas.js';
import { LECTORES, buscarAgy, buscarClaude } from './limites.js';
import { archivosClaude, leerClaude, abiertasClaude } from './fuentes/claude.js';
import { archivosCodex, leerCodex, titulosCodex } from './fuentes/codex.js';
import { archivosAntigravity, leerAntigravity, titulosAntigravity } from './fuentes/antigravity.js';

export const VERSION = '1.0.0';
const FUENTES = [
  { id: 'claude', listar: archivosClaude, leer: leerClaude },
  { id: 'codex', listar: archivosCodex, leer: leerCodex },
  { id: 'antigravity', listar: archivosAntigravity, leer: leerAntigravity },
];
const CADA = { claude: 5 * 60e3, codex: 3 * 60e3, antigravity: 3 * 60e3 };
const ESTADOS = new Set(['activo', 'pausado', 'terminado']);
const NOMBRE = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,60}$/u;

export function crearNucleo({ carpeta = path.join(os.homedir(), '.caudal') } = {}) {
  fs.mkdirSync(carpeta, { recursive: true });
  const rutaConfig = path.join(carpeta, 'config.json');
  let config = {};
  try { config = JSON.parse(fs.readFileSync(rutaConfig, 'utf8')); } catch { /* primera vez */ }
  if (!config.raices?.length) config.raices = raicesPorDefecto();
  const almacen = abrirAlmacen(path.join(carpeta, 'caudal.db'));
  let atribucion = crearAtribucion(config.raices);
  let consultas = crearConsultas(almacen, atribucion);
  const avisos = new EventEmitter();
  const vistos = new Map(); // ruta → { mtime, tamano, estado, servicio }
  let progreso = null; let parado = false; let turno = null; let relojes = [];
  let vivos = [];

  async function repasar() {
    if (turno) return turno;
    turno = (async () => {
      const cambios = [];
      for (const f of FUENTES) {
        for (const a of f.listar()) {
          let v = vistos.get(a.ruta);
          if (!v) {
            const g = almacen.archivo(a.ruta);
            v = g ? { mtime: g.mtime, tamano: g.tamano, estado: g.estado } : { estado: {} };
            v.servicio = f.id;
            vistos.set(a.ruta, v);
          }
          if (v.mtime !== a.mtime || v.tamano !== a.tamano) cambios.push([f, a, v]);
        }
      }
      const grande = cambios.length > 6;
      cambios.sort((x, y) => y[1].mtime - x[1].mtime); // lo reciente primero
      for (let i = 0; i < cambios.length && !parado; i++) {
        const [f, a, v] = cambios[i];
        if (grande) { progreso = { hecho: i, total: cambios.length }; if (i % 8 === 0) { vivos = trabajando(); avisar(); } }
        try { v.estado = await f.leer(a, almacen.archivo(a.ruta), { almacen, atribucion }); v.fallo = null; } catch (e) { v.fallo = e.message; }
        v.mtime = a.mtime; v.tamano = a.tamano;
      }
      progreso = null;
      if (cambios.some(([f]) => f.id !== 'claude')) {
        almacen.transaccion(() => {
          for (const [id, t] of titulosCodex()) if (t && t !== 'Guardian review') almacen.titulo(id, 'codex', t);
          for (const [id, t] of titulosAntigravity()) almacen.titulo(id, 'antigravity', t);
        });
      }
      const antes = JSON.stringify(vivos);
      vivos = trabajando();
      if (cambios.length || antes !== JSON.stringify(vivos)) avisar();
    })().finally(() => { turno = null; });
    return turno;
  }

  // Quién está trabajando ahora: lo que declara cada cliente, contrastado con la última escritura en su registro.
  function trabajando() {
    const ahora = Date.now();
    const porSesion = new Map();
    for (const v of vistos.values()) {
      const s = v.estado?.sesion;
      if (!s) continue;
      const p = porSesion.get(s);
      if (!p || v.mtime > p.mtime) porSesion.set(s, v);
    }
    const lista = [];
    for (const a of abiertasClaude()) {
      const v = porSesion.get(a.sesion);
      const reciente = Math.max(v?.mtime ?? 0, a.cambio ?? 0);
      if (a.estado === 'waiting' && ahora - reciente < 12 * 3600e3) lista.push({ ...a, estado: 'espera', tipo: null, cambio: undefined });
      else if (a.estado === 'busy' && ahora - reciente < 20 * 60e3) lista.push({ sesion: a.sesion, titulo: a.titulo, desde: a.desde, estado: 'trabaja', tipo: v?.estado.ahora ?? 'piensa' });
    }
    for (const [s, v] of porSesion) {
      const e = v.estado;
      if (v.servicio === 'codex' && e.turno && ahora - v.mtime < 10 * 60e3) lista.push({ sesion: s, desde: e.turno, estado: 'trabaja', tipo: e.ahora });
      if (v.servicio === 'antigravity' && ahora - v.mtime < (e.marcha ? 10 * 60e3 : 45e3)) lista.push({ sesion: s, estado: 'trabaja', tipo: e.ahora });
    }
    return lista;
  }

  async function preguntar(id) {
    const guardar = almacen.db.prepare('INSERT OR REPLACE INTO limites VALUES (?,?,?)');
    try {
      const d = await LECTORES[id]({ carpeta, version: VERSION });
      if (d.cuenta) {
        const fila = almacen.db.prepare('INSERT OR REPLACE INTO cuenta VALUES (?,?,?)');
        almacen.transaccion(() => { for (const [dia, t] of d.cuenta.dias) fila.run(id, dia, t); });
        delete d.cuenta;
      }
      guardar.run(id, JSON.stringify(d), Date.now());
    } catch (e) {
      // Se conserva la última lectura buena y se cuenta qué ha pasado.
      const f = almacen.db.prepare('SELECT * FROM limites WHERE servicio = ?').get(id);
      guardar.run(id, JSON.stringify({ ...(f ? JSON.parse(f.datos) : {}), error: e.message, ausente: !!e.ausente }), f?.leido ?? 0);
    }
    if (!parado) avisar();
  }

  const estado = () => consultas.estado(vivos, { version: VERSION, raices: config.raices.map((r) => r.replace(os.homedir(), '~').replace(/\\/g, '/')), progreso,
    lanzables: { claude: !!buscarClaude(), agy: !!buscarAgy() } });
  function avisar() { avisos.emit('cambio'); }

  const carpetaDe = (id) => atribucion.carpetas().get(String(id).toLowerCase())?.ruta ?? null;

  const api = {
    estado,
    limites: () => consultas.limites(Date.now()),
    proyecto: (id) => consultas.proyecto(String(id)),
    sesiones: (f) => consultas.sesiones(f),
    csv: () => consultas.csv(),
    async refrescar() { atribucion.refrescar(); await Promise.all([repasar(), ...Object.keys(LECTORES).map(preguntar)]); return true; },
    guardarProyecto(id, { estado: e, fijado, notas } = {}) {
      if (id === GENERAL) return false;
      const a = almacen.db.prepare('SELECT * FROM proyectos WHERE id = ?').get(String(id)) ?? { estado: 'activo', fijado: 0, notas: '' };
      almacen.db.prepare('INSERT OR REPLACE INTO proyectos VALUES (?,?,?,?)').run(String(id), ESTADOS.has(e) ? e : a.estado, fijado === undefined ? a.fijado : Number(!!fijado), notas === undefined ? a.notas : String(notas).slice(0, 20000));
      avisar();
      return true;
    },
    crearProyecto(nombre) {
      const n = String(nombre).trim();
      if (!NOMBRE.test(n) || /[. ]$/.test(n) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) throw new Error('Usa letras, números, espacios, puntos o guiones');
      if (!config.raices.length) throw new Error('Antes elige la carpeta donde guardas los proyectos');
      if (carpetaDe(n)) throw new Error(`Ya existe un proyecto llamado ${n}`);
      fs.mkdirSync(path.join(config.raices[0], n));
      atribucion.refrescar(); avisar();
      return n;
    },
    abrir(id, con) {
      const ruta = carpetaDe(id);
      if (!ruta) throw new Error('La carpeta de este proyecto ya no existe');
      if (con === 'carpeta') { spawn('explorer.exe', [ruta], { detached: true, stdio: 'ignore' }).unref(); return true; }
      const programa = con === 'claude' ? buscarClaude() : con === 'agy' ? buscarAgy() : null;
      if (!programa) throw new Error('Ese agente no está instalado en este equipo');
      if (/[;"]/.test(ruta)) throw new Error('El nombre de la carpeta tiene caracteres que la consola no admite');
      const p = spawn('wt.exe', ['-d', ruta, programa], { detached: true, stdio: 'ignore' });
      p.on('error', () => { spawn(programa, [], { cwd: ruta, detached: true, stdio: 'ignore', shell: false }).on('error', () => {}).unref(); });
      p.unref();
      return true;
    },
    ponerRaices(raices) {
      config.raices = raices.filter((r) => fs.existsSync(r));
      fs.writeFileSync(rutaConfig, JSON.stringify(config, null, 2));
      // Cambia a qué proyecto pertenece cada sesión: hay que releer lo que siga en disco.
      almacen.db.exec('DELETE FROM archivos');
      vistos.clear();
      atribucion = crearAtribucion(config.raices);
      consultas = crearConsultas(almacen, atribucion);
      return repasar();
    },
    arrancar() {
      const vuelta = () => { if (!parado) repasar().catch(() => {}).finally(() => { if (!parado) relojes[0] = setTimeout(vuelta, 2000); }); };
      vuelta();
      for (const [id, ms] of Object.entries(CADA)) { preguntar(id); relojes.push(setInterval(() => preguntar(id), ms)); }
      relojes.push(setInterval(() => atribucion.refrescar(), 30e3));
    },
    repasar, preguntar,
    parar() { parado = true; relojes.forEach(clearTimeout); relojes = []; const c = () => { try { almacen.cerrar(); } catch { /* ya cerrada */ } }; return turno ? turno.then(c, c) : c(); },
    alCambiar(fn) { avisos.on('cambio', fn); return () => avisos.off('cambio', fn); },
    fallos: () => [...vistos].filter(([, v]) => v.fallo).map(([r, v]) => `${path.basename(r)}: ${v.fallo}`),
  };
  return api;
}
