import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { abrirAlmacen } from '../src/nucleo/almacen.js';
import { crearAtribucion } from '../src/nucleo/proyectos.js';
import { crearConsultas, GENERAL } from '../src/nucleo/consultas.js';
import { leerClaude, tipoClaude } from '../src/nucleo/fuentes/claude.js';
import { leerCodex } from '../src/nucleo/fuentes/codex.js';
import { archivosAntigravity, campos, leerAntigravity } from '../src/nucleo/fuentes/antigravity.js';
import { archivosCaseflow, caseflowActivos, leerCaseflow, sesionHelium } from '../src/nucleo/fuentes/caseflow.js';
import { fechaClaude, interpretarAgy, interpretarClaude, interpretarCodex, ritmo, sesionCerrada } from '../src/nucleo/limites.js';
import { IAS, preparar, skillsDe } from '../src/nucleo/taller.js';
import { antigravityActiva, crearNucleo } from '../src/nucleo/nucleo.js';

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
  assert.deepEqual(['{"loggedIn": false}', '{"loggedIn": true}', ''].map(sesionCerrada), [true, false, false]);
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

await prueba('Antigravity: leer una conversación antigua no la hace parecer activa', () => {
  const dir = path.join(tmp, 'gem', 'antigravity', 'conversations'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'a.db'), 'x'); fs.utimesSync(path.join(dir, 'a.db'), 1000, 1000); fs.writeFileSync(path.join(dir, 'a.db-wal'), '');
  assert.equal(archivosAntigravity(path.join(tmp, 'gem'))[0].mtime, 1e6);
  const t = 1e12; const min = 60e3;
  assert.equal(antigravityActiva({ ultimo: t - 600 * min }, t - 1000, t), false);
  assert.equal(antigravityActiva({ ultimo: t - 20e3 }, t - 1000, t), true);
  assert.equal(antigravityActiva({ ultimo: t - 8 * min, marcha: true }, t - 8 * min, t), true);
});

await prueba('CaseFlow: cuenta a Sol y a Sonnet, no repite a Helium y reparte un caso que cambia de manos', async () => {
  const c = nuevo();
  const dir = path.join(tmp, 'caseflow'); fs.mkdirSync(dir);
  assert.deepEqual(archivosCaseflow(dir), []);
  const db = new DatabaseSync(path.join(dir, 'caseflow.db'));
  db.exec(`CREATE TABLE jornadas (id INTEGER PRIMARY KEY, inicio TEXT, estado TEXT);
    CREATE TABLE agentes (id TEXT, modelo TEXT);
    CREATE TABLE eventos (id INTEGER PRIMARY KEY, jornada INTEGER, agente TEXT, tipo TEXT, momento TEXT, datos TEXT);
    CREATE TABLE casos (id INTEGER PRIMARY KEY, jornada INTEGER, agente TEXT, tokens INTEGER, entrado TEXT, empezado TEXT, terminado TEXT, estado TEXT, asunto TEXT DEFAULT 'Sin novedades');
    INSERT INTO jornadas VALUES (1, '2026-12-03T10:00:00.000Z', 'terminada');
    INSERT INTO casos (id, jornada, agente, tokens, entrado, empezado, terminado) VALUES (1, 1, 'chatgpt', 100, '2026-12-03T10:00:00.000Z', NULL, '2026-12-03T10:00:10.000Z'),
      (2, 1, 'claude', 200, '2026-12-03T10:00:00.000Z', NULL, '2026-12-03T10:00:11.000Z'),
      (3, 1, 'google', 1000, '2026-12-03T10:00:00.000Z', NULL, NULL), (4, 1, NULL, 0, '2026-12-03T10:00:00.000Z', NULL, NULL)`);
  const leer = async () => { const [a] = archivosCaseflow(dir); await leerCaseflow(a, c.almacen.archivo(a.ruta), c); };
  const cuenta = () => Object.fromEntries(c.consultas.sesiones({ proyecto: 'CaseFlow' }).map((s) => [s.servicio, s.tokens[0]]));
  await leer(); await leer();
  assert.deepEqual(cuenta(), { codex: 100, claude: 200 });
  db.exec("UPDATE casos SET agente = 'claude' WHERE id = 3"); // Helium lo suelta y lo coge Sonnet
  await leer();
  assert.deepEqual(cuenta(), { codex: 100, claude: 200 });
  db.exec('UPDATE casos SET tokens = 1030 WHERE id = 3');
  await leer();
  assert.deepEqual(cuenta(), { codex: 100, claude: 230 });
  db.exec('DELETE FROM casos'); db.close(); // «Reiniciar» en CaseFlow no borra lo ya contado
  await leer();
  assert.deepEqual(cuenta(), { codex: 100, claude: 230 });
});

await prueba('CaseFlow: los tres salen trabajando en directo, con su modelo, y dejan de salir al acabar', async () => {
  const c = nuevo();
  const dir = path.join(tmp, 'caseflow-vivo'); fs.mkdirSync(dir);
  const db = new DatabaseSync(path.join(dir, 'caseflow.db'));
  const t = Date.parse('2026-12-03T10:00:05.000Z');
  db.exec(`CREATE TABLE jornadas (id INTEGER PRIMARY KEY, inicio TEXT, estado TEXT);
    CREATE TABLE agentes (id TEXT, modelo TEXT);
    CREATE TABLE eventos (id INTEGER PRIMARY KEY, jornada INTEGER, agente TEXT, tipo TEXT, momento TEXT, datos TEXT);
    CREATE TABLE casos (id INTEGER PRIMARY KEY, jornada INTEGER, agente TEXT, tokens INTEGER, entrado TEXT, empezado TEXT, terminado TEXT, estado TEXT, asunto TEXT);
    INSERT INTO jornadas VALUES (1, '2026-12-03T10:00:00.000Z', 'en_marcha');
    INSERT INTO agentes VALUES ('chatgpt', NULL), ('claude', 'sonnet'), ('google', NULL);
    INSERT INTO casos VALUES (1, 1, 'chatgpt', 0, '2026-12-03T10:00:00.000Z', '2026-12-03T10:00:00.010Z', NULL, 'en_curso', 'Me cobraron dos veces'),
      (2, 1, 'claude', 300, '2026-12-03T10:00:00.000Z', '2026-12-03T10:00:00.010Z', NULL, 'en_curso', 'Otra talla'),
      (3, 1, 'google', 0, '2026-12-03T10:00:00.000Z', '2026-12-03T10:00:00.010Z', NULL, 'en_curso', 'Lo de Helium');
    INSERT INTO eventos VALUES (1, 1, 'chatgpt', 'agente.pensando', '2026-12-03T10:00:01.000Z', '{}'),
      (2, 1, 'chatgpt', 'herramienta.llamada', '2026-12-03T10:00:04.000Z', '{"herramienta":"consultar_pedido"}'),
      (3, 1, 'claude', 'agente.pensando', '2026-12-03T10:00:03.000Z', '{}'), (4, 1, 'google', 'agente.pensando', '2026-12-03T10:00:03.000Z', '{}')`);
  const leer = async (ahora) => { const [a] = archivosCaseflow(dir); return leerCaseflow(a, c.almacen.archivo(a.ruta), c, ahora); };
  let e = await leer(t);
  const enPantalla = (ahora) => c.consultas.estado(caseflowActivos(e, ahora)).agentes.map((a) => [a.servicio, a.titulo, a.tipo, a.modelo, a.tokens[0], a.proyecto]);
  assert.deepEqual(enPantalla(t), [['codex', 'Sol en CaseFlow: Me cobraron dos veces', 'lee', 'GPT-6.2 Sol', 0, 'CaseFlow'], ['claude', 'Sonnet en CaseFlow: Otra talla', 'piensa', 'Claude Sonnet', 300, 'CaseFlow'],
    ['antigravity', 'Helium en CaseFlow: Lo de Helium', 'piensa', 'Gemini Helium', 0, 'CaseFlow']]);
  db.exec('UPDATE casos SET tokens = 90 WHERE id = 1');
  e = await leer(t + 1000);
  assert.equal(enPantalla(t)[0][4], 90);
  assert.equal(caseflowActivos(e, t + 5 * 60e3).length, 0, 'si CaseFlow se cierra a medias no se quedan trabajando');
  db.exec("UPDATE jornadas SET estado = 'terminada'; UPDATE casos SET estado = 'resuelto'"); db.close();
  e = await leer(t + 2000);
  assert.deepEqual(enPantalla(t), []);
  assert.equal(crearAtribucion([raiz]).deCarpeta('C:\\Users\\X\\AppData\\Local\\Temp\\caseflow-google'), 'CaseFlow');
});

await prueba('CaseFlow: las conversaciones de Helium son una sola sesión por jornada, también las ya leídas', async () => {
  const c = nuevo();
  const num = (n) => { const b = []; do { b.push((n % 128) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return Buffer.from(b); };
  const dato = (f, v) => (typeof v === 'number' ? Buffer.concat([num(f * 8), num(v)]) : Buffer.concat([num(f * 8 + 2), num(Buffer.byteLength(v)), Buffer.from(v)]));
  const conversacion = (nombre, segundo, cwd) => {
    const ruta = path.join(tmp, `${nombre}.db`); const db = new DatabaseSync(ruta);
    db.exec('CREATE TABLE trajectory_metadata_blob (data BLOB); CREATE TABLE gen_metadata (idx INTEGER, data BLOB); CREATE TABLE steps (idx INTEGER, step_type INTEGER, status INTEGER, metadata BLOB, step_payload BLOB)');
    db.prepare('INSERT INTO trajectory_metadata_blob VALUES (?)').run(dato(1, dato(1, cwd)));
    db.prepare('INSERT INTO steps VALUES (0, 15, 3, ?, NULL)').run(Buffer.concat([dato(1, dato(1, segundo)), dato(9, Buffer.concat([dato(1, 7), dato(2, 100), dato(3, 10)]))])); db.close();
    return archivo(ruta);
  };
  const t = Date.parse('2026-12-03T10:00:20.000Z') / 1000; const temporal = 'C:/Users/X/AppData/Local/Temp/caseflow-google';
  const casa = path.join(tmp, 'caseflow-vivo');
  assert.equal(sesionHelium(t * 1000, casa), 'antigravity:caseflow-2026-12-03T10:00:00.000Z');
  assert.equal(sesionHelium(t * 1000 - 864e5, casa), 'antigravity:caseflow-anteriores');
  // Una de ellas ya estaba apuntada por separado, como hacían las versiones anteriores.
  c.almacen.uso({ id: 'antigravity:n1:0', servicio: 'antigravity', ts: t * 1000, sesion: 'antigravity:n1', entrada: 100, salida: 10 });
  const helium = [conversacion('n1', t, temporal), conversacion('n2', t + 9, temporal)]; const mia = conversacion('m1', t, path.join(raiz, 'tienda'));
  for (const a of [...helium, mia, helium[0]]) await leerAntigravity(a, c.almacen.archivo(a.ruta), c);
  const s = c.consultas.sesiones({ servicio: 'antigravity' }).map((x) => [x.titulo, x.proyectos[0], x.tokens[0]]).sort((a, b) => b[2] - a[2]);
  assert.deepEqual(s, [['CaseFlow, casos de Helium', 'CaseFlow', 220], ['Sesión sin título', 'tienda', 110]]);
});

await prueba('proyecto nuevo: crea la carpeta y pone las skills donde las busca cada IA', async () => {
  const pon = (r, t) => { fs.mkdirSync(path.dirname(path.join(raiz, r)), { recursive: true }); fs.writeFileSync(path.join(raiz, r), t); };
  pon('.claude/skills/pulir/SKILL.md', '---\nname: pulir\ndescription: "Deja la interfaz fina"\n---\nhola');
  pon('.claude/skills/pulir/node_modules/x.js', '1');
  pon('.claude/skills/suelta/leeme.md', 'sin SKILL.md no es una skill');
  pon('.agents/skills/datos/SKILL.md', '---\nname: datos\ndescription: >-\n  Gráficas legibles\n---\n');
  pon('.claude/settings.json', '{"enabledPlugins":{}}'); pon('.claude/settings.local.json', '{}'); pon('.claude/agents/revisor.md', 'x');
  assert.deepEqual(skillsDe(raiz).map((s) => [s.nombre, s.descripcion]), [['datos', 'Gráficas legibles'], ['pulir', 'Deja la interfaz fina']]);
  fs.mkdirSync(path.join(tmp, 'cfg')); fs.writeFileSync(path.join(tmp, 'cfg', 'config.json'), JSON.stringify({ raices: [raiz] }));
  const nuc = crearNucleo({ carpeta: path.join(tmp, 'cfg') }); const hay = (r) => fs.existsSync(path.join(raiz, r));
  assert.deepEqual(await nuc.crearProyecto('uno', { ia: 'claude', skills: ['pulir', '../../fuera'] }), { id: 'uno', skills: 1, fallo: null });
  assert.ok(hay('uno/.claude/skills/pulir/SKILL.md') && hay('uno/.claude/settings.json') && hay('uno/.claude/agents/revisor.md'));
  assert.ok(!hay('uno/.claude/skills/datos') && !hay('uno/.claude/skills/pulir/node_modules') && !hay('uno/.claude/settings.local.json'));
  await nuc.crearProyecto('dos', { ia: 'codex', skills: ['pulir', 'datos'] });
  assert.ok(hay('dos/.agents/skills/pulir/SKILL.md') && hay('dos/.agents/skills/datos/SKILL.md') && !hay('dos/.claude'));
  assert.deepEqual(await nuc.crearProyecto('tres'), { id: 'tres', skills: 0, fallo: null });
  assert.equal(fs.readdirSync(path.join(raiz, 'tres')).length, 0);
  for (const [n2, o] of [['uno', {}], ['../fuera', {}], ['con', {}], ['cuatro', { ia: '__proto__' }]]) await assert.rejects(nuc.crearProyecto(n2, o));
  assert.ok(!hay('cuatro'));
  // Lo que ya hay en el proyecto no se pisa.
  fs.writeFileSync(path.join(raiz, 'uno/.claude/skills/pulir/SKILL.md'), 'mía');
  await preparar(raiz, path.join(raiz, 'uno'), 'claude', ['pulir']);
  assert.equal(fs.readFileSync(path.join(raiz, 'uno/.claude/skills/pulir/SKILL.md'), 'utf8'), 'mía');
  assert.equal(IAS.claude.enlace('C:\\Mis cosas\\a&b, c'), 'claude://code/new?folder=C%3A%5CMis%20cosas%5Ca%26b%2C%20c');
  await assert.rejects(nuc.abrir('uno', 'otra'), /No conozco/);
  await nuc.parar();
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${n} pruebas correctas`);
