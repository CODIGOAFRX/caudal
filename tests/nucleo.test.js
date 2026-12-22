import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { abrirAlmacen } from '../src/nucleo/almacen.js';
import { crearAtribucion } from '../src/nucleo/proyectos.js';
import { crearConsultas, GENERAL } from '../src/nucleo/consultas.js';
import { leerClaude, tipoClaude } from '../src/nucleo/fuentes/claude.js';
import { leerCodex } from '../src/nucleo/fuentes/codex.js';
import { campos } from '../src/nucleo/fuentes/antigravity.js';
import { fechaClaude, interpretarAgy, interpretarClaude, interpretarCodex, ritmo } from '../src/nucleo/limites.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'caudal-'));
const raiz = path.join(tmp, 'Mis cosas', 'code');
for (const p of ['tienda', 'reservas', 'mapa', 'blog', '.claude']) fs.mkdirSync(path.join(raiz, p), { recursive: true });
let n = 0;
const prueba = async (nombre, fn) => { await fn(); n += 1; console.log(`  bien  ${nombre}`); };
const nuevo = () => { const almacen = abrirAlmacen(':memory:'); const atribucion = crearAtribucion([raiz]); return { almacen, atribucion, consultas: crearConsultas(almacen, atribucion) }; };
const archivo = (ruta) => { const s = fs.statSync(ruta); return { ruta, tamano: s.size, mtime: Math.round(s.mtimeMs) }; };
const claude = (id, o = {}) => JSON.stringify({ type: 'assistant', sessionId: 's1', cwd: raiz, timestamp: o.ts ?? '2026-12-01T10:00:00Z',
  message: { id, model: 'claude-opus-5-5', content: o.content ?? [], usage: { input_tokens: 1, cache_read_input_tokens: 100, cache_creation_input_tokens: 10, output_tokens: o.salida ?? 5 } } });
const usa = (id, name, input) => ({ type: 'tool_use', id, name, input });

await prueba('la atribución entiende las distintas formas de escribir una ruta', () => {
  const a = crearAtribucion([raiz]);
  assert.equal(a.deTexto(JSON.stringify({ c: path.join(raiz, 'tienda', 'a.js') })), 'tienda');
  assert.equal(a.deTexto(`file:///${raiz.replace(/\\/g, '/').replace(/ /g, '%20')}/reservas/x`), 'reservas');
  assert.equal(a.deTexto(`cd "${raiz.replace(/\\/g, '/')}/mapa" && ls`), 'mapa');
  assert.equal(a.deTexto(`${raiz}\\inventado\\x`), null);
  assert.equal(a.deTexto(['tienda', 'reservas', 'mapa', 'blog'].map((p) => path.join(raiz, p, 'x')).join(' ')), null, 'un listado no cuenta');
  assert.equal(a.deCarpeta(raiz), '');
  assert.equal(a.deCarpeta(path.join(raiz, '.claude')), '');
  assert.equal(a.deCarpeta(path.join(raiz, 'tienda', 'src')), 'tienda');
  assert.equal(a.deCarpeta(tmp), null);
  assert.equal(a.deEscritura(path.join(raiz, 'borrado', 'x.js')), 'borrado');
  assert.equal(a.deEscritura(path.join(raiz, 'suelto.html')), null);
});

await prueba('Claude: no cuenta dos veces, lee sólo lo nuevo y reparte lo anterior al primer archivo', async () => {
  const c = nuevo();
  const r = path.join(tmp, 's1.jsonl');
  fs.writeFileSync(r, `${claude('m1')}\n${claude('m1', { salida: 9 })}\n`);
  await leerClaude(archivo(r), null, c);
  assert.deepEqual({ ...c.consultas.proyecto(GENERAL).reparto }, { entrada: 1, cacheLeida: 100, cacheEscrita: 10, salida: 9 });
  const media = claude('m2', { content: [usa('t1', 'Edit', { file_path: path.join(raiz, 'tienda', 'a.js') })] });
  fs.appendFileSync(r, media.slice(0, 50)); // línea a medio escribir
  await leerClaude(archivo(r), c.almacen.archivo(r), c);
  fs.appendFileSync(r, `${media.slice(50)}\n`);
  await leerClaude(archivo(r), c.almacen.archivo(r), c);
  const p = c.consultas.proyecto('tienda');
  assert.equal(p.reparto.salida, 14);
  assert.equal(p.acciones.escribe, 1);
  assert.equal(c.consultas.proyecto(GENERAL).reparto.salida, null);
  // La misma historia copiada en otra sesión reanudada no suma.
  const r2 = path.join(tmp, 's2.jsonl');
  fs.writeFileSync(r2, `${claude('m1', { salida: 9 }).replace('"s1"', '"s2"')}\n`);
  await leerClaude(archivo(r2), null, c);
  assert.equal(c.consultas.proyecto('tienda').reparto.salida, 14);
});

await prueba('Codex: lee zstd, separa la caché y suma las revisiones a su sesión', async () => {
  const c = nuevo();
  const l = (type, payload) => JSON.stringify({ timestamp: '2026-12-02T10:00:00Z', type, payload });
  const uso = (id) => l('token_usage_record', { response_id: id, model: 'gpt-6', usage: { input_tokens: 1000, cached_input_tokens: 800, output_tokens: 50 } });
  const r = path.join(tmp, 'rollout-a.jsonl.zst');
  fs.writeFileSync(r, zlib.zstdCompressSync(`${[l('session_meta', { id: 'a', cwd: `\\\\?\\${raiz}` }), uso('r1'),
    l('event_msg', { type: 'item_completed', item: { type: 'FileChange', id: 'f1', changes: { [path.join(raiz, 'reservas', 'b.js')]: {} } } })].join('\n')}\n`));
  await leerCodex(archivo(r), null, c);
  const g = path.join(tmp, 'rollout-g.jsonl');
  fs.writeFileSync(g, `${[l('session_meta', { id: 'g', cwd: raiz, thread_source: 'guardian_review', parent_thread_id: 'a' }), uso('r2')].join('\n')}\n`);
  await leerCodex(archivo(g), null, c);
  const s = c.consultas.sesiones({});
  assert.equal(s.length, 1);
  assert.deepEqual(s[0].tokens, [2100, 500]);
  assert.equal(c.consultas.proyecto('reservas').reparto.cacheLeida, 800);
});

await prueba('límites: interpreta los tres formatos', () => {
  const ahora = Date.parse('2026-12-22T00:00:00Z');
  const v = interpretarClaude('Current session: 49% used · 2h 7m of 5h · resets Dec 22, 3:50am (Europe/Madrid)\nCurrent week (all models): 7% used · resets Dec 22, 7pm (Europe/Madrid)\nCurrent week (Opus only): 12% used', ahora);
  assert.equal(v[0].reinicio, Date.parse('2026-12-22T02:50:00Z'));
  assert.equal(v[1].reinicio, Date.parse('2026-12-22T18:00:00Z'));
  assert.equal(v[2].nombre, 'Semana, Opus');
  assert.equal(fechaClaude('Jan 2, 1am (Europe/Madrid)', Date.parse('2026-12-31T12:00:00Z')), Date.parse('2027-01-02T00:00:00Z'));
  assert.equal(interpretarCodex({ rateLimits: { planType: 'plus', limitId: 'codex', primary: { usedPercent: 25, windowDurationMins: 300, resetsAt: 1 } } }).ventanas[0].restante, 0.75);
  assert.equal(interpretarAgy({ command: { data: { groups: [{ name: 'Gemini Models', buckets: [{ id: 'x', window: '5h', remaining_fraction: 0.5 }] }] } } })[0].grupo, 'Gemini');
  assert.deepEqual(interpretarClaude('otra cosa'), []);
});

await prueba('ritmo: distingue si la cuota llega al reinicio', () => {
  const base = { duracion: 100, reinicio: 50 };
  assert.equal(ritmo({ ...base, restante: 0.9 }, 0).llega, true);
  assert.deepEqual(ritmo({ ...base, restante: 0.2 }, 0), { llega: false, agota: 13 });
  assert.equal(ritmo({ ...base, restante: 1 }, 0), null);
});

await prueba('protobuf y tipos de acción', () => {
  assert.deepEqual(campos(Uint8Array.from([0x08, 0x96, 0x01]))[1], [150]);
  assert.throws(() => campos(Uint8Array.from([0x12, 0x09, 0x01])));
  assert.deepEqual(['Read', 'Edit', 'Bash', 'Agent', 'mcp__Claude_Browser__computer', 'TodoWrite'].map(tipoClaude), ['lee', 'escribe', 'ejecuta', 'delega', 'navega', 'piensa']);
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${n} pruebas correctas`);
