import { diaLocal } from './almacen.js';
import { ritmo } from './limites.js';

export const SERVICIOS = [
  { id: 'claude', nombre: 'Claude' },
  { id: 'codex', nombre: 'Codex' },
  { id: 'antigravity', nombre: 'Antigravity' },
];
const DIA = 86400e3;
// Cada cifra viaja como [total, sin contar la caché leída].
const SUMA = 'sum(entrada + cache_leida + cache_escrita + salida) t, sum(entrada + cache_escrita + salida) n';
const par = (r) => [r?.t ?? 0, r?.n ?? 0];
const mas = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const GENERAL = '·';

export function crearConsultas(almacen, atribucion) {
  const { db } = almacen;
  const q = (s) => db.prepare(s);
  const porProyecto = q(`SELECT coalesce(proyecto,'${GENERAL}') p, servicio s, ${SUMA}, max(ts) u, count(DISTINCT sesion) k FROM usos GROUP BY 1, 2`);
  const porProyectoDesde = q(`SELECT coalesce(proyecto,'${GENERAL}') p, servicio s, ${SUMA} FROM usos WHERE dia >= ? GROUP BY 1, 2`);
  const porDia = q(`SELECT dia d, servicio s, ${SUMA} FROM usos GROUP BY 1, 2 ORDER BY 1`);
  const ficha = q('SELECT * FROM proyectos');
  const lim = q('SELECT * FROM limites');
  const cuenta = q('SELECT servicio s, sum(tokens) t, min(dia) d FROM cuenta GROUP BY 1');
  const accionesDe = q('SELECT ts, tipo FROM acciones WHERE sesion = ? AND ts > ? ORDER BY ts');
  const gasto = q(`SELECT ${SUMA}, sum(salida) o FROM usos WHERE sesion = ? AND ts > ?`);
  const infoSesion = q(`SELECT titulo, (SELECT proyecto FROM usos WHERE sesion = s.id ORDER BY ts DESC LIMIT 1) proyecto,
    (SELECT modelo FROM usos WHERE sesion = s.id ORDER BY ts DESC LIMIT 1) modelo FROM sesiones s WHERE id = ?`);
  const ultima = q('SELECT sesion, servicio, max(ts) ts FROM acciones');
  const nombres = q('SELECT * FROM modelos');

  const modelo = (id) => {
    if (!id) return 'Sin modelo';
    const n = nombres.all().find((m) => m.id === id)?.nombre ?? id;
    if (n.startsWith('agy:')) return `Modelo ${n.slice(4)}`;
    return n.replace(/^claude-/, 'Claude ').replace(/^gemini-/, 'Gemini ').replace(/^gpt-/, 'GPT-').replace(/-(\d+)-(\d+)(?=$|-)/, ' $1.$2').replace(/(?<!GPT)-/g, ' ')
      .replace(/\b(opus|sonnet|haiku|fable|neon|hydrogen|helium|carbon|sol|astra)\b/g, (x) => x[0].toUpperCase() + x.slice(1));
  };

  function limites(ahora) {
    const filas = Object.fromEntries(lim.all().map((l) => [l.servicio, l]));
    return SERVICIOS.map((s) => {
      const f = filas[s.id];
      const d = f ? JSON.parse(f.datos) : {};
      // Una ventana ya reiniciada no puede seguir enseñando el dato viejo.
      const ventanas = (d.ventanas ?? []).map((v) => (v.reinicio && v.reinicio <= ahora
        ? { ...v, restante: 1, reinicio: null, supuesto: true } : { ...v, ritmo: ritmo(v, ahora) }));
      return { ...s, plan: d.plan ?? null, ventanas, error: d.error ?? null, ausente: !!d.ausente, sesion: !!d.sesion, leido: f?.leido ?? null };
    });
  }

  function proyectos(ahora) {
    const hoy = diaLocal(ahora);
    const mapa = new Map();
    const nuevo = (id) => ({ id, nombre: id === GENERAL ? 'Sin proyecto' : id, existe: false, estado: 'activo', fijado: false, notas: '',
      servicios: {}, semanaServicios: {}, total: [0, 0], hoy: [0, 0], semana: [0, 0], ultimo: 0, sesiones: 0 });
    for (const { nombre } of atribucion.carpetas().values()) mapa.set(nombre, { ...nuevo(nombre), existe: true });
    const coger = (id) => { if (!mapa.has(id)) mapa.set(id, nuevo(id)); return mapa.get(id); };
    for (const r of porProyecto.all()) {
      const p = coger(r.p);
      p.servicios[r.s] = par(r); p.total = mas(p.total, par(r)); p.ultimo = Math.max(p.ultimo, r.u); p.sesiones += r.k;
    }
    for (const r of porProyectoDesde.all(hoy)) coger(r.p).hoy = mas(coger(r.p).hoy, par(r));
    for (const r of porProyectoDesde.all(diaLocal(ahora - 6 * DIA))) { const p = coger(r.p); p.semana = mas(p.semana, par(r)); p.semanaServicios[r.s] = par(r); }
    for (const f of ficha.all()) { const p = mapa.get(f.id); if (p) Object.assign(p, { estado: f.estado ?? 'activo', fijado: !!f.fijado, notas: f.notas }); }
    return [...mapa.values()].sort((a, b) => b.fijado - a.fijado || b.ultimo - a.ultimo || a.nombre.localeCompare(b.nombre, 'es'));
  }

  function dias() {
    const m = new Map();
    for (const r of porDia.all()) { if (!m.has(r.d)) m.set(r.d, { dia: r.d }); m.get(r.d)[r.s] = par(r); }
    return [...m.values()];
  }

  function agente(a, ahora) {
    const i = infoSesion.get(a.sesion) ?? {};
    const g = gasto.get(a.sesion, a.desde ?? ahora - 3600e3);
    return {
      id: a.sesion, servicio: a.sesion.split(':')[0], titulo: a.titulo || i.titulo || 'Sesión sin título', proyecto: i.proyecto ?? null,
      modelo: modelo(i.modelo), estado: a.estado, tipo: a.tipo ?? 'piensa', desde: a.desde ?? null, tokens: par(g), salida: g?.o ?? 0,
      acciones: accionesDe.all(a.sesion, ahora - 20 * 60e3).map((x) => [x.ts, x.tipo]),
    };
  }

  return {
    modelo, limites,
    estado(vivos, extra = {}) {
      const ahora = Date.now();
      const agentes = vivos.map((a) => agente(a, ahora));
      let anterior = null;
      if (!agentes.length) {
        const u = ultima.get();
        if (u?.sesion) {
          const i = infoSesion.get(u.sesion) ?? {};
          anterior = { id: u.sesion, servicio: u.servicio, ts: u.ts, titulo: i.titulo ?? 'Sesión sin título', proyecto: i.proyecto ?? null, acciones: accionesDe.all(u.sesion, u.ts - 20 * 60e3).map((x) => [x.ts, x.tipo]) };
        }
      }
      return { ahora, servicios: limites(ahora), agentes, anterior, proyectos: proyectos(ahora), dias: dias(),
        cuenta: Object.fromEntries(cuenta.all().map((c) => [c.s, { total: c.t, desde: c.d }])), ...extra };
    },
    proyecto(id) {
      const w = id === GENERAL ? 'proyecto IS NULL' : 'proyecto = ?';
      const a = id === GENERAL ? [] : [id];
      const m = new Map();
      for (const r of q(`SELECT dia d, servicio s, ${SUMA} FROM usos WHERE ${w} GROUP BY 1, 2 ORDER BY 1`).all(...a)) { if (!m.has(r.d)) m.set(r.d, { dia: r.d }); m.get(r.d)[r.s] = par(r); }
      return {
        id, dias: [...m.values()],
        modelos: q(`SELECT servicio s, modelo mo, ${SUMA} FROM usos WHERE ${w} GROUP BY 1, 2 ORDER BY t DESC`).all(...a).map((r) => ({ servicio: r.s, nombre: modelo(r.mo), tokens: par(r) })),
        reparto: q(`SELECT sum(entrada) entrada, sum(cache_leida) cacheLeida, sum(cache_escrita) cacheEscrita, sum(salida) salida FROM usos WHERE ${w}`).get(...a),
        acciones: Object.fromEntries(q(`SELECT tipo, count(*) c FROM acciones WHERE ${w} GROUP BY 1`).all(...a).map((r) => [r.tipo, r.c])),
        sesiones: this.sesiones({ proyecto: id }),
      };
    },
    sesiones({ proyecto, servicio, desde, limite = 200 } = {}) {
      const w = []; const a = [];
      if (proyecto === GENERAL) w.push('u.proyecto IS NULL'); else if (proyecto) { w.push('u.proyecto = ?'); a.push(proyecto); }
      if (servicio) { w.push('u.servicio = ?'); a.push(servicio); }
      if (desde) { w.push('u.dia >= ?'); a.push(desde); }
      return q(`SELECT u.sesion id, u.servicio, s.titulo, min(u.ts) inicio, max(u.ts) fin, ${SUMA}, group_concat(DISTINCT coalesce(u.proyecto,'${GENERAL}')) ps, count(*) respuestas
        FROM usos u LEFT JOIN sesiones s ON s.id = u.sesion ${w.length ? `WHERE ${w.join(' AND ')}` : ''} GROUP BY u.sesion ORDER BY fin DESC LIMIT ?`).all(...a, limite)
        .map((r) => ({ id: r.id, servicio: r.servicio, titulo: r.titulo ?? 'Sesión sin título', inicio: r.inicio, fin: r.fin, tokens: par(r), proyectos: r.ps.split(',').filter((p) => p !== GENERAL), respuestas: r.respuestas }));
    },
    csv() {
      const c = (v) => (/[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
      const f = q(`SELECT dia, servicio, coalesce(proyecto,'') proyecto, modelo, sum(entrada) entrada, sum(cache_leida) cl, sum(cache_escrita) ce, sum(salida) salida FROM usos GROUP BY 1,2,3,4 ORDER BY 1`).all();
      return `\ufeffdia;servicio;proyecto;modelo;entrada;cache_leida;cache_escrita;salida\n${f.map((r) => [r.dia, r.servicio, r.proyecto, modelo(r.modelo), r.entrada, r.cl, r.ce, r.salida].map(c).join(';')).join('\n')}\n`;
    },
  };
}
