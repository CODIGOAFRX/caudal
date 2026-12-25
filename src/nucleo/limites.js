// Lo que queda de cada suscripción, preguntado al cliente oficial de cada una.
// Caudal no lee ni guarda claves: cada programa usa su propia sesión. Ninguna consulta gasta tokens.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const LOCAL = process.env.LOCALAPPDATA ?? '';
const enPath = (n) => (process.env.PATH ?? '').split(path.delimiter).map((d) => path.join(d, n)).find((r) => fs.existsSync(r)) ?? null;
const primero = (...r) => r.find((x) => x && fs.existsSync(x)) ?? null;
const exe = (n) => (process.platform === 'win32' ? `${n}.exe` : n);

export const buscarClaude = () => primero(path.join(os.homedir(), '.local/bin', exe('claude')), enPath(exe('claude')));
export const buscarAgy = () => primero(path.join(LOCAL, 'agy/bin/agy.exe'), enPath(exe('agy')));
// La aplicación de Codex trae dentro el programa de consola. Su carpeta cambia con cada actualización.
let codexApp;
export async function buscarCodexApp() {
  if (process.platform !== 'win32') return null;
  if (codexApp && fs.existsSync(await codexApp.catch(() => '') ?? '')) return codexApp;
  codexApp = ejecutar('powershell.exe', ['-NoProfile', '-Command', '(Get-AppxPackage OpenAI.Codex).InstallLocation'], 15000)
    .then((t) => { const dir = t.trim().split(/\r?\n/).at(-1); return dir ? primero(path.join(dir, 'app/resources/codex.exe')) : null; });
  return codexApp;
}
export const buscarCodex = async () => enPath(exe('codex')) ?? buscarCodexApp();

export function ejecutar(programa, args, plazo = 30000, opciones = {}) {
  return new Promise((ok, mal) => {
    const p = spawn(programa, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], ...opciones });
    let sal = ''; let err = '';
    const reloj = setTimeout(() => { p.kill(); mal(new Error('No ha respondido a tiempo')); }, plazo);
    p.stdout.on('data', (d) => { sal += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { clearTimeout(reloj); mal(e); });
    p.on('close', (c) => { clearTimeout(reloj); if (c) mal(Object.assign(new Error(err.trim().split('\n')[0] || `Ha terminado con el código ${c}`), { salida: sal })); else ok(sal); });
  });
}

const H = 3600e3;
const VENTANA = { cinco: 5 * H, semana: 168 * H };
const falta = (n) => Object.assign(new Error(`${n} no está instalado en este equipo`), { ausente: true });

// «Dec 22, 3:50am (Europe/Madrid)» → milisegundos. El año no viene, así que se toma el más cercano.
export function fechaClaude(texto, ahora = Date.now()) {
  const m = /([A-Z][a-z]{2}) (\d+)(?:, | at )(\d+)(?::(\d+))?\s*(am|pm)(?: \(([^)]+)\))?/.exec(texto)
    ?? /()()(\d+)(?::(\d+))?\s*(am|pm)(?: \(([^)]+)\))?/.exec(texto);
  if (!m) return null;
  const zona = m[6] || undefined;
  const hora = (Number(m[3]) % 12) + (m[5] === 'pm' ? 12 : 0);
  const base = new Date(ahora);
  const mes = m[1] ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(m[1]) : base.getMonth();
  const dia = m[2] ? Number(m[2]) : base.getDate();
  const enZona = (anio) => {
    const utc = Date.UTC(anio, mes, dia, hora, Number(m[4] ?? 0));
    let desfase = 0;
    try {
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
        .formatToParts(utc).map((x) => [x.type, Number(x.value)]));
      desfase = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - utc;
    } catch { /* zona desconocida */ }
    return utc - desfase;
  };
  const a = base.getFullYear();
  let t = [a - 1, a, a + 1].map(enZona).sort((x, y) => Math.abs(x - ahora) - Math.abs(y - ahora))[0];
  if (!m[1] && t < ahora) t += 24 * H;
  return t;
}

export function interpretarClaude(texto, ahora) {
  const ventanas = [];
  for (const l of texto.split('\n')) {
    const m = /^Current (session|week)(?: \(([^)]+)\))?: ([\d.]+)% used(.*)$/.exec(l.trim());
    if (!m) continue;
    const cinco = m[1] === 'session';
    const general = !m[2] || m[2] === 'all models';
    ventanas.push({
      id: cinco ? 'cinco' : general ? 'semana' : `semana-${m[2]}`,
      nombre: cinco ? '5 horas' : general ? 'Semana' : `Semana, ${m[2].replace(/ only$/, '')}`,
      restante: Math.max(0, 1 - Number(m[3]) / 100),
      reinicio: fechaClaude(/resets (.*)$/.exec(m[4])?.[1] ?? '', ahora),
      duracion: cinco ? VENTANA.cinco : VENTANA.semana,
    });
  }
  return ventanas;
}

// La consola de Claude tiene su propia sesión, aparte de la de la aplicación, y caduca a plazo fijo aunque se use.
// Con la sesión cerrada, «auth status» lo cuenta en su JSON y termina con código 1.
export const sesionCerrada = (texto) => { try { return JSON.parse(texto).loggedIn === false; } catch { return false; } };

async function leerClaude({ carpeta }) {
  const programa = buscarClaude();
  if (!programa) throw falta('Claude Code');
  const r = JSON.parse(await ejecutar(programa, ['-p', '/usage', '--output-format', 'json', '--no-session-persistence', '--strict-mcp-config'], 40000, { cwd: carpeta }));
  const ventanas = interpretarClaude(r.result ?? '');
  if (!ventanas.length) {
    const cerrada = sesionCerrada(await ejecutar(programa, ['auth', 'status'], 15000, { cwd: carpeta }).catch((e) => e.salida ?? ''));
    if (cerrada) throw Object.assign(new Error('Ha caducado la sesión de la consola de Claude, que es distinta de la de la aplicación'), { sesion: true });
    throw new Error('La consola de Claude ha respondido, pero sin los límites');
  }
  return { plan: planClaude(), ventanas };
}
// Sólo el nombre del plan; el resto del archivo ni se mira ni se guarda.
function planClaude() {
  try {
    const p = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude/.credentials.json'), 'utf8')).claudeAiOauth?.subscriptionType;
    return p ? p[0].toUpperCase() + p.slice(1) : null;
  } catch { return null; }
}

export function interpretarAgy(json) {
  const grupos = json.command?.data?.groups ?? [];
  return grupos.flatMap((g) => g.buckets.map((b) => {
    const cinco = b.window === '5h';
    const grupo = /^Gemini/.test(g.name) ? 'Gemini' : 'Claude y GPT';
    return {
      id: b.id, grupo, nombre: cinco ? '5 horas' : 'Semana', restante: b.remaining_fraction ?? 0,
      reinicio: b.reset_time ? Date.parse(b.reset_time) : null, duracion: cinco ? VENTANA.cinco : VENTANA.semana,
    };
  })).sort((a, b) => (a.grupo === b.grupo ? a.duracion - b.duracion : a.grupo === 'Gemini' ? -1 : 1));
}
async function leerAgy({ carpeta }) {
  const programa = buscarAgy();
  if (!programa) throw falta('Antigravity CLI');
  const ventanas = interpretarAgy(JSON.parse(await ejecutar(programa, ['usage', '--json'], 40000, { cwd: carpeta })));
  if (!ventanas.length) throw new Error('Antigravity no ha devuelto la cuota. Ejecuta agy login');
  return { plan: null, ventanas };
}

export function interpretarCodex(r) {
  const nombre = (min) => (min === 300 ? '5 horas' : min === 10080 ? 'Semana' : min % 1440 === 0 ? `${min / 1440} días` : `${Math.round(min / 60)} horas`);
  const porId = r.rateLimitsByLimitId ?? { codex: r.rateLimits };
  const ventanas = Object.values(porId).filter(Boolean).flatMap((l) => [l.primary, l.secondary].filter(Boolean).map((v) => ({
    id: `${l.limitId}-${v.windowDurationMins}`, grupo: l.limitName ?? undefined, nombre: nombre(v.windowDurationMins),
    restante: Math.max(0, 1 - v.usedPercent / 100), reinicio: v.resetsAt ? v.resetsAt * 1000 : null, duracion: v.windowDurationMins * 60e3,
  })));
  const p = r.rateLimits?.planType;
  return { plan: p ? p[0].toUpperCase() + p.slice(1) : null, ventanas };
}
async function leerCodex({ carpeta, version }) {
  const programa = await buscarCodex();
  if (!programa) throw falta('Codex');
  return new Promise((ok, mal) => {
    const p = spawn(programa, ['app-server'], { windowsHide: true, cwd: carpeta, stdio: ['pipe', 'pipe', 'ignore'] });
    const fin = (f, x) => { clearTimeout(reloj); p.kill(); f(x); };
    const reloj = setTimeout(() => fin(mal, new Error('Codex no ha respondido a tiempo')), 30000);
    const enviar = (o) => p.stdin.write(`${JSON.stringify(o)}\n`);
    p.on('error', (e) => fin(mal, e));
    p.stdin.on('error', () => { /* se ha cerrado antes */ });
    let resto = ''; let limites;
    p.stdout.on('data', (d) => {
      resto += d;
      const l = resto.split('\n');
      resto = l.pop();
      for (const x of l) {
        let m; try { m = JSON.parse(x); } catch { continue; }
        if (m.id === 1) { enviar({ method: 'initialized' }); enviar({ id: 2, method: 'account/rateLimits/read' }); }
        if (m.id === 2) {
          if (m.error) { fin(mal, new Error('Codex no ha devuelto los límites. Abre Codex e inicia sesión')); return; }
          limites = interpretarCodex(m.result);
          enviar({ id: 3, method: 'account/usage/read' });
        }
        if (m.id === 3) {
          const r = m.result;
          if (r?.dailyUsageBuckets) limites.cuenta = { total: r.summary?.lifetimeTokens ?? null, dias: r.dailyUsageBuckets.map((b) => [b.startDate, b.tokens]) };
          fin(ok, limites);
        }
      }
    });
    enviar({ id: 1, method: 'initialize', params: { clientInfo: { name: 'caudal', version } } });
  });
}

export const LECTORES = { claude: leerClaude, codex: leerCodex, antigravity: leerAgy };

// ¿Llega la cuota al reinicio si se sigue gastando igual?
export function ritmo(v, ahora = Date.now()) {
  if (!v.reinicio || v.restante >= 1) return null;
  const pasado = v.duracion - (v.reinicio - ahora);
  if (pasado < v.duracion * 0.08 || v.reinicio <= ahora) return null;
  const agota = ahora + (v.restante * pasado) / (1 - v.restante);
  return { llega: agota >= v.reinicio, agota: Math.round(agota) };
}
