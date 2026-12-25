// Histórico propio en SQLite. Los clientes borran o comprimen sus registros; aquí se quedan.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const ESQUEMA = `
PRAGMA busy_timeout = 8000;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
CREATE TABLE IF NOT EXISTS usos (
  id TEXT PRIMARY KEY, servicio TEXT NOT NULL, ts INTEGER NOT NULL, dia TEXT NOT NULL,
  sesion TEXT NOT NULL, proyecto TEXT, modelo TEXT,
  entrada INTEGER NOT NULL, cache_leida INTEGER NOT NULL, cache_escrita INTEGER NOT NULL, salida INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS usos_sesion ON usos (sesion);
CREATE INDEX IF NOT EXISTS usos_ts ON usos (ts);
CREATE INDEX IF NOT EXISTS usos_proyecto ON usos (proyecto, dia);
CREATE TABLE IF NOT EXISTS acciones (
  id TEXT PRIMARY KEY, servicio TEXT NOT NULL, ts INTEGER NOT NULL, sesion TEXT NOT NULL, proyecto TEXT, tipo TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS acciones_sesion ON acciones (sesion, ts);
CREATE INDEX IF NOT EXISTS acciones_proyecto ON acciones (proyecto);
CREATE TABLE IF NOT EXISTS sesiones (id TEXT PRIMARY KEY, servicio TEXT NOT NULL, titulo TEXT) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS archivos (ruta TEXT PRIMARY KEY, tamano INTEGER, mtime INTEGER, leido INTEGER, estado TEXT) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS modelos (id TEXT PRIMARY KEY, nombre TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS limites (servicio TEXT PRIMARY KEY, datos TEXT NOT NULL, leido INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS cuenta (servicio TEXT, dia TEXT, tokens INTEGER, PRIMARY KEY (servicio, dia)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS proyectos (id TEXT PRIMARY KEY, estado TEXT, fijado INTEGER NOT NULL DEFAULT 0, notas TEXT NOT NULL DEFAULT '') WITHOUT ROWID;
`;

export function diaLocal(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function abrirAlmacen(ruta) {
  if (ruta !== ':memory:') fs.mkdirSync(path.dirname(ruta), { recursive: true });
  const db = new DatabaseSync(ruta);
  db.exec(ESQUEMA);

  // Una misma respuesta puede aparecer varias veces (reanudar una sesión copia el historial, y Claude
  // escribe una línea por bloque). La clave es el id de la respuesta y gana la cifra más alta.
  const uso = db.prepare(`INSERT INTO usos VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET salida = max(salida, excluded.salida), entrada = max(entrada, excluded.entrada),
      cache_leida = max(cache_leida, excluded.cache_leida), cache_escrita = max(cache_escrita, excluded.cache_escrita),
      proyecto = CASE WHEN sesion = excluded.sesion THEN coalesce(excluded.proyecto, proyecto) ELSE proyecto END`);
  const accion = db.prepare('INSERT OR IGNORE INTO acciones VALUES (?,?,?,?,?,?)');
  const titulo = db.prepare(`INSERT INTO sesiones VALUES (?,?,?)
    ON CONFLICT(id) DO UPDATE SET titulo = excluded.titulo WHERE excluded.titulo IS NOT NULL`);
  const tituloSiFalta = db.prepare('INSERT OR IGNORE INTO sesiones VALUES (?,?,?)');
  const rellenaUsos = db.prepare('UPDATE usos SET proyecto = ? WHERE sesion = ? AND proyecto IS NULL');
  const rellenaAcciones = db.prepare('UPDATE acciones SET proyecto = ? WHERE sesion = ? AND proyecto IS NULL');
  const mueveUsos = db.prepare('UPDATE usos SET sesion = ?, proyecto = ? WHERE sesion = ?');
  const mueveAcciones = db.prepare('UPDATE acciones SET sesion = ?, proyecto = ? WHERE sesion = ?');
  const leeArchivo = db.prepare('SELECT * FROM archivos WHERE ruta = ?');
  const guardaArchivo = db.prepare('INSERT OR REPLACE INTO archivos VALUES (?,?,?,?,?)');
  const modelo = db.prepare('INSERT OR REPLACE INTO modelos VALUES (?,?)');

  return {
    db,
    uso(u) {
      uso.run(u.id, u.servicio, u.ts, diaLocal(u.ts), u.sesion, u.proyecto ?? null, u.modelo ?? null,
        u.entrada | 0, u.cacheLeida | 0, u.cacheEscrita | 0, u.salida | 0);
    },
    accion(a) { accion.run(a.id, a.servicio, a.ts, a.sesion, a.proyecto ?? null, a.tipo); },
    titulo(id, servicio, texto, forzar = true) { (forzar ? titulo : tituloSiFalta).run(id, servicio, texto); },
    rellenar(sesion, proyecto) { rellenaUsos.run(proyecto, sesion); rellenaAcciones.run(proyecto, sesion); },
    // Una sesión pasa a formar parte de otra.
    mover(de, a, proyecto) { mueveUsos.run(a, proyecto, de); mueveAcciones.run(a, proyecto, de); },
    archivo(ruta) {
      const f = leeArchivo.get(ruta);
      return f ? { ...f, estado: JSON.parse(f.estado) } : null;
    },
    guardarArchivo(ruta, tamano, mtime, leido, estado) {
      guardaArchivo.run(ruta, tamano, mtime, leido, JSON.stringify(estado));
    },
    modelo(id, nombre) { modelo.run(String(id), nombre); },
    transaccion(fn) {
      db.exec('BEGIN');
      try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    cerrar() { db.close(); },
  };
}
