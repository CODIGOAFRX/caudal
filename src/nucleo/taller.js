// Preparar un proyecto y abrir en él la IA elegida, en su aplicación o en la consola.
// Claude busca las skills en .claude/skills; Codex y Antigravity, en .agents/skills. Ninguna mira más arriba
// si el proyecto tiene su propio Git, así que las de la carpeta común se copian dentro de cada proyecto nuevo.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { buscarAgy, buscarClaude, buscarCodex, buscarCodexApp } from './limites.js';

export const IAS = {
  claude: { nombre: 'Claude', skills: '.claude/skills', enlace: (r) => `claude://code/new?folder=${encodeURIComponent(r)}`, programa: buscarClaude },
  codex: { nombre: 'Codex', skills: '.agents/skills', enlace: (r) => `codex://new?path=${encodeURIComponent(r)}`, programa: buscarCodex },
  antigravity: { nombre: 'Antigravity', skills: '.agents/skills', programa: buscarAgy },
};
const ORIGENES = ['.claude/skills', '.agents/skills'];
const SOBRA = new Set(['node_modules', '.git']);

const hayProtocolo = (p) => new Promise((ok) => {
  if (process.platform !== 'win32') { ok(false); return; }
  execFile('reg.exe', ['query', `HKCR\\${p}`, '/ve'], { windowsHide: true, timeout: 8000 }, (e) => ok(!e));
});

// Dónde se puede abrir cada una en este equipo: { claude: ['app', 'consola'], … }
export async function detectar() {
  const [claudeApp, codexApp, codex] = await Promise.all([hayProtocolo('claude'), buscarCodexApp().catch(() => null), buscarCodex().catch(() => null)]);
  const l = (app, consola) => [app && 'app', consola && 'consola'].filter(Boolean);
  return { claude: l(claudeApp, buscarClaude()), codex: l(codexApp, codex), antigravity: l(false, buscarAgy()) };
}

function descripcion(archivo) {
  const cab = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(archivo, 'utf8'))?.[1] ?? '';
  const m = /^description:[ \t]*(?:[>|][+-]?[ \t]*\r?\n[ \t]+)?["']?(.+?)["']?[ \t]*$/m.exec(cab);
  return (m?.[1] ?? '').slice(0, 220);
}

// Skills de la carpeta donde viven los proyectos. Si una está en las dos carpetas, cuenta una vez.
export function skillsDe(raiz) {
  const mapa = new Map();
  for (const o of ORIGENES) {
    let hijos = [];
    try { hijos = fs.readdirSync(path.join(raiz, o)); } catch { continue; }
    for (const h of hijos) {
      const ruta = path.join(raiz, o, h);
      if (mapa.has(h)) continue;
      try { mapa.set(h, { nombre: h, ruta, descripcion: descripcion(path.join(ruta, 'SKILL.md')) }); } catch { /* sin SKILL.md no es una skill */ }
    }
  }
  return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

// Copia al proyecto lo que esa IA necesita. Devuelve cuántas skills ha puesto. Nunca pisa lo que ya haya.
export async function preparar(raiz, destino, ia, elegidas) {
  const copiar = (de, a) => fs.promises.cp(de, a, { recursive: true, dereference: true, force: false, filter: (f) => !SOBRA.has(path.basename(f)) });
  const quiere = new Set(elegidas);
  const lista = skillsDe(raiz).filter((s) => quiere.has(s.nombre));
  await Promise.all(lista.map((s) => copiar(s.ruta, path.join(destino, IAS[ia].skills, s.nombre))));
  // Los subagentes y los plugins activados sólo los entiende Claude. Los permisos (settings.local.json) no se heredan.
  if (ia === 'claude' && lista.length) {
    for (const x of ['agents', 'settings.json']) {
      const de = path.join(raiz, '.claude', x);
      if (fs.existsSync(de)) await copiar(de, path.join(destino, '.claude', x));
    }
  }
  return lista.length;
}

const soltar = (programa, args, opciones = {}) => new Promise((ok, mal) => {
  const p = spawn(programa, args, { detached: true, stdio: 'ignore', ...opciones });
  p.once('error', mal);
  p.once('spawn', () => { p.unref(); ok(true); });
});

// Abre en una consola el inicio de sesión del propio Claude, que sigue en el navegador. Caudal no ve ninguna clave.
export async function abrirSesionClaude() {
  const programa = buscarClaude();
  if (!programa) throw new Error('Claude Code no está instalado en este equipo');
  const orden = ['auth', 'login'];
  return soltar('wt.exe', [programa, ...orden]).catch(() => soltar(programa, orden));
}

export const abrirCarpeta = (ruta) => soltar('explorer.exe', [ruta]);

// Sin Electron (vista de desarrollo). explorer.exe no vale: según el equipo, ignora el enlace y abre Documentos.
export const enlazar = (url) => soltar('rundll32.exe', ['url.dll,FileProtocolHandler', url]);

export async function abrirIA(ruta, ia, donde, abrirEnlace = enlazar) {
  if (donde === 'app' && IAS[ia].enlace) return abrirEnlace(IAS[ia].enlace(ruta));
  const programa = await IAS[ia].programa();
  if (!programa) throw new Error(`${IAS[ia].nombre} no está instalado en este equipo`);
  if (/[;"]/.test(ruta)) throw new Error('El nombre de la carpeta tiene caracteres que la consola no admite');
  return soltar('wt.exe', ['-d', ruta, programa]).catch(() => soltar(programa, [], { cwd: ruta }));
}
