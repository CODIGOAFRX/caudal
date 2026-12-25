// Decide a qué proyecto pertenece cada respuesta.
// Muchas sesiones se abren en la carpeta que contiene todos los proyectos, así que la carpeta de trabajo
// no basta: se mira qué archivos toca el agente. Es una deducción y la interfaz lo dice.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CARPETA_HELIUM } from './fuentes/caseflow.js';

const CANDIDATAS = ['Documents/code', 'code', 'dev', 'Projects', 'projects', 'repos', 'source/repos', 'Developer'];
const IGNORADAS = new Set(['node_modules', 'dist', 'target']);

export function raicesPorDefecto(casa = os.homedir()) {
  const vistas = new Set();
  return CANDIDATAS.map((c) => path.join(casa, c)).filter((r) => {
    const clave = r.toLowerCase();
    if (vistas.has(clave) || !fs.existsSync(r)) return false;
    vistas.add(clave);
    return true;
  });
}

export function normalizar(ruta) {
  let r = String(ruta);
  if (r.startsWith('file:')) { r = r.replace(/^file:\/+/, ''); try { r = decodeURIComponent(r); } catch { /* se deja tal cual */ } }
  return r.replace(/^\\\\\?\\/, '').replace(/[\\/]+/g, '/').replace(/^\/([a-z])\//i, '$1:/').replace(/\/$/, '');
}

const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function crearAtribucion(raices) {
  const lista = raices.map(normalizar);
  let carpetas = new Map(); // minúsculas → nombre real
  const refrescar = () => {
    carpetas = new Map();
    for (const raiz of raices) {
      let hijos = [];
      try { hijos = fs.readdirSync(raiz, { withFileTypes: true }); } catch { continue; }
      for (const h of hijos) {
        if (h.isDirectory() && !h.name.startsWith('.') && !IGNORADAS.has(h.name)) {
          carpetas.set(h.name.toLowerCase(), { nombre: h.name, ruta: path.join(raiz, h.name) });
        }
      }
    }
    return carpetas;
  };
  refrescar();

  // En los registros las rutas aparecen con \, \\, / o %20 según quién las escriba.
  const patron = lista.length
    ? new RegExp(`(?:${lista.map((r) => r.replace(/^[a-z]:/i, '').split('/').filter(Boolean)
      .map((p) => escapar(p).replace(/ /g, '(?: |%20|\\\\ )')).join('[\\\\/]+')).join('|')})[\\\\/]+([^\\\\/"'\`\\s:*?<>|,;)]+)([\\\\/])?`, 'gi')
    : null;

  const conocido = (nombre) => carpetas.get(nombre.toLowerCase())?.nombre ?? null;

  return {
    refrescar,
    carpetas: () => carpetas,
    // Carpeta de trabajo: nombre del proyecto, '' si es la raíz común, null si está fuera.
    deCarpeta(cwd) {
      if (!cwd) return null;
      const c = normalizar(cwd);
      if (CARPETA_HELIUM.test(c)) return conocido('caseflow') ?? 'CaseFlow'; // Helium trabaja en una carpeta temporal vacía
      for (const r of lista) {
        if (c.toLowerCase() === r.toLowerCase()) return '';
        if (c.toLowerCase().startsWith(`${r.toLowerCase()}/`)) {
          const n = c.slice(r.length + 1).split('/')[0];
          return n.startsWith('.') ? '' : conocido(n) ?? n;
        }
      }
      return null;
    },
    // Proyecto más nombrado en un texto. Si salen muchos es un listado y no dice nada.
    deTexto(texto) {
      if (!patron || !texto) return null;
      const cuenta = new Map();
      for (const m of texto.matchAll(patron)) {
        const n = conocido(m[1]);
        if (n) cuenta.set(n, (cuenta.get(n) ?? 0) + 1);
      }
      if (!cuenta.size || cuenta.size > 3) return null;
      return [...cuenta].sort((a, b) => b[1] - a[1])[0][0];
    },
    // Archivo escrito: vale aunque la carpeta ya no exista.
    deEscritura(ruta) {
      const c = normalizar(ruta);
      for (const r of lista) {
        if (c.toLowerCase().startsWith(`${r.toLowerCase()}/`)) {
          const partes = c.slice(r.length + 1).split('/');
          if (partes.length > 1 && !partes[0].startsWith('.')) return conocido(partes[0]) ?? partes[0];
        }
      }
      return null;
    },
  };
}
