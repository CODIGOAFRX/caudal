// Demostración: la misma interfaz con un equipo inventado. No lee nada de quien la abre.
// Con ?peor usa datos difíciles; con ?vacio, un equipo recién instalado.
(() => {
  const modo = new URLSearchParams(location.search);
  const H = 3600e3; const D = 24 * H;
  let semilla = 7;
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };
  const entre = (a, b) => a + azar() * (b - a);
  const dia = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const S = ['claude', 'codex', 'antigravity'];
  const MODELOS = { claude: ['Claude Opus 5.5', 'Claude Sonnet 5.6'], codex: ['GPT-6.3 Astra'], antigravity: ['Gemini 4 Neon high', 'Gemini Helium high'] };
  const inicio = Date.now();

  // nombre, peso por servicio, días desde el último uso, estado, fijado
  const BASE = modo.has('vacio') ? [] : [
    ['tienda-vinilos', [9, 3, 1], 0, 'activo', true], ['api-facturas', [1, 8, 0], 0, 'activo'], ['mapa-bus', [2, 0, 7], 0, 'activo'],
    ['reservas-padel', [6, 2, 2], 1, 'activo'], ['panel-energia', [3, 5, 1], 2, 'activo'], ['recetario', [2, 0, 3], 3, 'pausado'],
    ['juego-naves', [4, 1, 0], 5, 'activo'], ['bot-soporte', [1, 3, 2], 8, 'pausado'], ['landing-cafe', [1, 0, 2], 12, 'terminado'],
    ['escaner-tickets', [2, 2, 0], 16, 'terminado'], ['web-coral', [1, 0, 1], 21, 'terminado'],
    ...(modo.has('peor') ? [['un-proyecto-con-un-nombre-larguisimo-que-nadie-ha-querido-acortar-nunca-v2-final', [90000, 1, 0.0001], 0, 'pausado', true], ['a', [0.00001, 0, 0], 0, 'activo'], ['日本語プロジェクト 🎧', [1, 1, 1], 0, 'activo'], ['<b>no</b>', [0, 0, 1], 0, 'activo']] : []),
  ];
  const TITULOS = ['Arreglar el carrito al cambiar de talla', 'Paginación en el listado', 'Pasar los precios a céntimos', 'Tests de la pasarela de pago', 'Rehacer la portada en móvil', 'Importar el CSV de proveedores', 'Quitar el parpadeo al cargar', 'Migrar la base de datos', 'Accesibilidad del formulario', 'Caché de imágenes', 'Avisos por correo', 'Revisar el rendimiento'];

  const usos = []; // { p, s, dia, ts, par, sesion }
  const sesiones = [];
  for (const [p, pesos, hace] of BASE) {
    S.forEach((s, k) => {
      if (!pesos[k]) return;
      const n = Math.min(12, Math.ceil(pesos[k]));
      for (let i = 0; i < n; i++) {
        const ts = inicio - hace * D - (i === 0 ? entre(0.2, 3) * H : entre(0, 26 - hace) * D) - (i ? H : 0);
        const t = Math.round((pesos[k] / n) * entre(2.5e6, 9e6)); const nuevo = Math.round(t * entre(0.03, 0.08));
        const x = { id: `${s}:${sesiones.length}`, servicio: s, titulo: TITULOS[Math.floor(azar() * TITULOS.length)], inicio: ts - H, fin: ts, tokens: [t, nuevo], proyectos: [p], respuestas: Math.min(4000, Math.round(t / 62000) + 1), modelo: MODELOS[s][Math.floor(azar() * MODELOS[s].length)] };
        sesiones.push(x); usos.push({ p, s, ts, dia: dia(ts), par: x.tokens });
      }
    });
  }
  sesiones.sort((a, b) => b.fin - a.fin);
  const fichas = new Map(BASE.map(([p, , , estado, fijado]) => [p, { estado, fijado: !!fijado, notas: p === 'tienda-vinilos' ? 'Falta decidir si el envío se calcula por peso o por tramo.' : '' }]));

  // Agentes: cada uno repite el ciclo de trabajo normal, con sus pausas.
  const SIGUE = { piensa: ['lee', 'lee', 'ejecuta', 'escribe', 'navega'], lee: ['lee', 'lee', 'piensa', 'escribe'], escribe: ['escribe', 'ejecuta', 'ejecuta', 'piensa'], ejecuta: ['piensa', 'lee', 'escribe', 'ejecuta'], navega: ['navega', 'piensa', 'lee'], delega: ['piensa', 'lee'] };
  const agente = (servicio, proyecto, titulo, modelo, min, ritmo) => {
    const a = { id: `${servicio}:vivo`, servicio, proyecto, titulo, modelo, estado: 'trabaja', tipo: 'piensa', desde: inicio - min * 60e3, tokens: [0, 0], salida: 0, acciones: [], ritmo };
    for (let t = a.desde; t < inicio; t += entre(0.4, 1.8) * ritmo) paso(a, t);
    a.toca = inicio + entre(500, 2500);
    return a;
  };
  function paso(a, t) {
    const o = SIGUE[a.tipo]; a.tipo = azar() < 0.03 ? 'delega' : o[Math.floor(azar() * o.length)];
    a.acciones.push([t, a.tipo]); if (a.acciones.length > 400) a.acciones.shift();
    const n = Math.round(entre(1500, 6000)); const c = Math.round(entre(30000, 90000));
    a.tokens = [a.tokens[0] + n + c, a.tokens[1] + n];
    return [n + c, n];
  }
  const vivos = modo.has('vacio') ? [] : [
    agente('claude', 'tienda-vinilos', 'Arreglar el carrito al cambiar de talla', 'Claude Opus 5.5', 23, 9000),
    agente('codex', 'api-facturas', 'Pasar los precios a céntimos', 'GPT-6.3 Astra', 14, 14000),
    agente('antigravity', 'mapa-bus', modo.has('peor') ? 'Un título larguísimo que describe con todo detalle lo que se quería hacer y que no cabe de ninguna manera en una sola línea de la ventana' : 'Tiempos de llegada en directo', 'Gemini 4 Neon high', 6, 7000),
  ];

  const ventana = (id, nombre, restante, faltan, dur, grupo) => {
    const reinicio = restante < 1 ? inicio + faltan : null; const pasado = dur - faltan;
    const agota = inicio + (restante * pasado) / (1 - restante);
    return { id, nombre, grupo, restante, reinicio, duracion: dur, ritmo: reinicio ? { llega: agota >= reinicio, agota } : null };
  };
  const servicios = [
    { id: 'claude', nombre: 'Claude', plan: 'Pro', leido: inicio, error: modo.has('peor') ? 'Ha caducado la sesión de la consola de Claude, que es distinta de la de la aplicación' : null, sesion: modo.has('peor'), ausente: false, ventanas: [ventana('5h', '5 horas', modo.has('peor') ? 0.02 : 0.38, 2.2 * H, 5 * H), ventana('sem', 'Semana', 0.71, 3.4 * D, 7 * D)] },
    { id: 'codex', nombre: 'Codex', plan: 'Plus', leido: inicio, error: modo.has('peor') ? 'Codex no ha respondido a tiempo' : null, ausente: false, ventanas: [ventana('5h', '5 horas', 0.64, 1.6 * H, 5 * H), ventana('sem', 'Semana', 0.52, 2.1 * D, 7 * D)] },
    modo.has('peor') || modo.has('vacio') ? { id: 'antigravity', nombre: 'Antigravity', plan: null, leido: null, error: 'Antigravity CLI no está instalado en este equipo', ausente: true, ventanas: [] }
      : { id: 'antigravity', nombre: 'Antigravity', plan: null, leido: inicio, error: null, ausente: false, ventanas: [ventana('g5', '5 horas', 0.83, 3.1 * H, 5 * H, 'Gemini'), ventana('gs', 'Semana', 0.9, 4.2 * D, 7 * D, 'Gemini'), ventana('t5', '5 horas', 1, 0, 5 * H, 'Claude y GPT'), ventana('ts', 'Semana', 1, 0, 7 * D, 'Claude y GPT')] },
  ];

  const mas = (a, b) => { a[0] += b[0]; a[1] += b[1]; return a; };
  const enDias = (lista) => { const m = new Map(); for (const u of lista) { if (!m.has(u.dia)) m.set(u.dia, { dia: u.dia }); const d = m.get(u.dia); d[u.s] = mas(d[u.s] ?? [0, 0], u.par); } return [...m.values()].sort((a, b) => a.dia.localeCompare(b.dia)); };
  function proyectos() {
    const hoy = dia(Date.now()); const lunes = dia(Date.now() - 6 * D);
    return [...fichas].map(([id, f]) => {
      const p = { id, nombre: id, existe: true, ...f, servicios: {}, semanaServicios: {}, total: [0, 0], hoy: [0, 0], semana: [0, 0], ultimo: 0, sesiones: sesiones.filter((s) => s.proyectos[0] === id).length };
      for (const u of usos) if (u.p === id) {
        p.servicios[u.s] = mas(p.servicios[u.s] ?? [0, 0], u.par); mas(p.total, u.par); p.ultimo = Math.max(p.ultimo, u.ts);
        if (u.dia === hoy) mas(p.hoy, u.par);
        if (u.dia >= lunes) { mas(p.semana, u.par); p.semanaServicios[u.s] = mas(p.semanaServicios[u.s] ?? [0, 0], u.par); }
      }
      return p;
    });
  }
  let avisar = () => {};
  setInterval(() => {
    if (document.hidden) return;
    let cambio = false; const t = Date.now();
    for (const a of vivos) {
      if (a.vuelve && t > a.vuelve) { a.vuelve = null; a.estado = 'trabaja'; a.desde = t; a.tokens = [0, 0]; a.toca = t; cambio = true; }
      if (a.estado !== 'trabaja' || t < a.toca) continue;
      const g = paso(a, t); a.toca = t + entre(0.15, 0.7) * a.ritmo; cambio = true;
      const u = usos.find((x) => x.p === a.proyecto && x.s === a.servicio && x.vivo); if (u) { mas(u.par, g); u.ts = t; } else usos.push({ p: a.proyecto, s: a.servicio, ts: t, dia: dia(t), par: [...g], vivo: true });
      if (a.servicio === 'antigravity' && azar() < 0.04) { a.estado = 'espera'; a.vuelve = t + 14000; }
      const w = servicios.find((s) => s.id === a.servicio).ventanas[0]; if (w && w.restante > 0.05) w.restante -= g[1] / 9e7;
    }
    if (cambio) avisar();
  }, 400);

  const copia = (x) => JSON.parse(JSON.stringify(x));
  const REPARTO = (l) => { const t = l.reduce((a, u) => mas(a, u.par), [0, 0]); return { cacheLeida: t[0] - t[1], cacheEscrita: Math.round(t[1] * 0.62), entrada: Math.round(t[1] * 0.14), salida: Math.round(t[1] * 0.24) }; };
  window.caudalDemo = {
    alCambiar(fn) { avisar = fn; },
    async estado() {
      return copia({ ahora: Date.now(), version: '1.2.1', raices: ['~/proyectos'], progreso: null, lanzables: { claude: ['app', 'consola'], codex: ['app', 'consola'], antigravity: modo.has('vacio') || modo.has('peor') ? [] : ['consola'] }, servicios, agentes: vivos, anterior: null, proyectos: proyectos(), dias: enDias(usos), cuenta: {} });
    },
    async proyecto(id) {
      const l = usos.filter((u) => u.p === id); const ss = sesiones.filter((s) => s.proyectos[0] === id); const m = new Map();
      for (const s of ss) { const k = s.modelo; if (!m.has(k)) m.set(k, { servicio: s.servicio, nombre: k, tokens: [0, 0] }); mas(m.get(k).tokens, s.tokens); }
      const r = ss.reduce((a, s) => a + s.respuestas, 0);
      return copia({ id, dias: enDias(l), modelos: [...m.values()].sort((a, b) => b.tokens[0] - a.tokens[0]), reparto: REPARTO(l), acciones: r ? { piensa: Math.round(r * 0.8), lee: Math.round(r * 0.6), escribe: Math.round(r * 0.35), ejecuta: Math.round(r * 0.5), navega: Math.round(r * 0.1), delega: Math.round(r * 0.02) } : {}, sesiones: ss });
    },
    async sesiones({ servicio, desde } = {}) { return copia(sesiones.filter((s) => (!servicio || s.servicio === servicio) && (!desde || dia(s.fin) >= desde)).slice(0, 100)); },
    async csv() { return `\ufeffdia;servicio;proyecto;total;sin_cache\n${usos.map((u) => [u.dia, u.s, u.p, ...u.par].join(';')).join('\n')}\n`; },
    async refrescar() { await new Promise((r) => setTimeout(r, 700)); return true; },
    async guardarProyecto(id, d) { Object.assign(fichas.get(id), d); avisar(); return true; },
    async skills() {
      if (modo.has('vacio')) return [];
      return [['accesibilidad', 'Revisa contraste, teclado y lectores de pantalla'], ['base-de-datos', 'Diseña tablas y migraciones'], ['despliegue', 'Publica con los pasos de siempre'], ['diseno-web', 'Pantallas con criterio propio'], ['pruebas', 'Escribe las pruebas que hacen falta'], ['rendimiento', 'Mide antes de tocar'], ['revision', 'Repasa los cambios antes de entregarlos'], ['textos', 'Redacta en español de España'],
        ...(modo.has('peor') ? Array.from({ length: 60 }, (_, i) => [`una-skill-con-un-nombre-larguisimo-que-no-cabe-${i}`, '']) : [])].map(([nombre, descripcion]) => ({ nombre, descripcion }));
    },
    async crearProyecto(n, { skills = [] } = {}) { if (fichas.has(n)) throw new Error(`Ya existe un proyecto llamado ${n}`); fichas.set(n, { estado: 'activo', fijado: false, notas: '' }); return { id: n, skills: skills.length, fallo: null }; },
    async entrar() { throw new Error('En la aplicación se abriría el inicio de sesión. Esto es sólo la demo'); },
    async abrir(id, con) { throw new Error(con === 'carpeta' ? 'En la aplicación se abre la carpeta. Aquí no hay ninguna' : `En la aplicación se abriría ${{ claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' }[con]} en esa carpeta. Esto es sólo la demo`); },
  };
})();
