import { fuente } from './fuente.js';
import { CARRILES, GIRO, logo, minutosVisibles, pausar, pianola, quieto } from './dibujo.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const NOMBRES = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' };
const VERBOS = { piensa: 'Pensando', lee: 'Leyendo', escribe: 'Escribiendo', ejecuta: 'Ejecutando', navega: 'Navegando', delega: 'Delegando' };
const HECHOS = { piensa: 'pasos pensando', lee: 'lecturas', escribe: 'escrituras', ejecuta: 'órdenes', navega: 'visitas y herramientas', delega: 'encargos a otros agentes' };
const ESTADOS = { activo: 'Activo', pausado: 'Pausado', terminado: 'Terminado' };
const GENERAL = '·';
const CHINCHETA = '<svg class="fijo" width="12" height="12" viewBox="0 0 12 12" fill="currentColor" role="img" aria-label="Fijado"><path d="M4 0h4v1L7.500 2v3L10 7v1H6.600v4H5.400V8H2V7l2.500-2V2L4 1z"/></svg>';

const S = { e: null, vista: 'ahora', ficha: null, detalle: null, filtro: '', estado: 'todos', orden: 'ultimo', dias: 30, servicio: '', sesiones: [], sel: -1,
  medida: Number(localStorage.getItem('medida') ?? 0), desfase: 0 };

// ---------- formato ----------
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const f1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const f0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });
const tok = (n) => (n >= 1e8 ? `${f0.format(n / 1e6)} M` : n >= 1e6 ? `${f1.format(n / 1e6)} M` : n >= 1e4 ? `${f0.format(n / 1e3)} k` : f0.format(n));
const v = (par) => par?.[S.medida] ?? 0;
const pct = (x) => `${Math.floor(x * 100 + 1e-6)} %`;
const plural = (n, uno, varios) => `${f0.format(n)} ${n === 1 ? uno : varios}`;
const ahora = () => Date.now() + S.desfase;
function hace(ts) {
  if (!ts) return 'nunca';
  const m = Math.max(0, (ahora() - ts) / 60e3);
  if (m < 1) return 'ahora mismo';
  if (m < 60) return `hace ${Math.floor(m)} min`;
  if (m < 60 * 24) return `hace ${Math.floor(m / 60)} h`;
  const d = Math.floor(m / 1440);
  return d < 31 ? `hace ${plural(d, 'día', 'días')}` : new Date(ts).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
}
const duracion = (ms) => { const m = Math.floor(ms / 60e3); return m < 1 ? `${Math.max(0, Math.floor(ms / 1e3))} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const hora = (ts) => new Date(ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
function cuando(ts) {
  const d = new Date(ts); const h = new Date(ahora());
  const dias = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(h).setHours(0, 0, 0, 0)) / 86400e3);
  if (dias === 0) return `a las ${hora(ts)}`;
  if (dias === 1) return `mañana a las ${hora(ts)}`;
  return `el ${d.toLocaleDateString('es-ES', { weekday: 'long' })} a las ${hora(ts)}`;
}
const fecha = (dia, o = { day: 'numeric', month: 'short' }) => new Date(`${dia}T12:00`).toLocaleDateString('es-ES', o);
const diaDe = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Sólo toca el DOM si algo ha cambiado, para no perder el foco ni la selección.
const pintado = new WeakMap();
function pintar(el, html) {
  if (pintado.get(el) === html) return false;
  const foco = el.contains(document.activeElement) ? document.activeElement.dataset.foco : null;
  el.innerHTML = html; pintado.set(el, html);
  if (foco) $(`[data-foco="${CSS.escape(foco)}"]`, el)?.focus();
  return true;
}
let relojAviso;
function avisar(t, mal = false) {
  const a = $('#aviso'); a.textContent = t; a.className = `aviso visible${mal ? ' mal' : ''}`;
  clearTimeout(relojAviso); relojAviso = setTimeout(() => a.classList.remove('visible'), 5000);
}
const intentar = async (fn, bien) => { try { const r = await fn(); if (bien) avisar(bien); return r; } catch (e) { avisar(String(e.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), true); return null; } };

// ---------- piezas ----------
const srv = (s) => `<span class="srv" data-s="${s}">${NOMBRES[s]}</span>`;
const leyenda = '<p class="leyenda">' + Object.keys(NOMBRES).map(srv).join('') + '</p>';
function reparto(servicios, max) {
  const t = Object.keys(NOMBRES).map((s) => [s, v(servicios[s])]).filter((x) => x[1] > 0);
  const txt = t.map(([s, n]) => `${NOMBRES[s]} ${tok(n)}`).join(', ');
  return `<div class="reparto" role="img" aria-label="${txt || 'Sin uso'}" data-globo="${txt}">${t.map(([s, n]) => `<i data-s="${s}" style="width:${((n / max) * 100).toFixed(2)}%"></i>`).join('')}</div>`;
}
const medida = () => `<div class="grupo-botones" role="group" aria-label="Qué se cuenta">
  <button type="button" data-foco="m0" data-medida="0" aria-pressed="${S.medida === 0}">Con caché</button><button type="button" data-foco="m1" data-medida="1" aria-pressed="${S.medida === 1}">Sin caché</button></div>`;
const NOTA_CACHE = '<p class="nota">La caché es el contexto que el agente vuelve a leer en cada paso. Infla mucho el total; sin ella ves lo que es nuevo de verdad.</p>';

function ventana(w, s) {
  const r = w.restante;
  let nota = '';
  if (w.supuesto) nota = 'Reiniciado; a la espera de la próxima lectura';
  else if (r >= 1) nota = 'Sin usar';
  else if (w.reinicio) {
    nota = `Se renueva ${cuando(w.reinicio)}`;
    if (w.ritmo && !w.ritmo.llega) nota = `<span class="corto">A este ritmo se acaba ${cuando(w.ritmo.agota)}</span><br>${nota}`;
  }
  return `<div class="ventana${r < 0.15 ? ' poco' : ''}"><span>${esc(w.nombre)}</span>
    <div class="bloques" data-s="${s}" role="meter" aria-label="${esc(`${NOMBRES[s]}, ${w.grupo ?? ''} ${w.nombre}: queda`)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(r * 100)}"><i style="--v:${r > 0 ? Math.max(1, Math.round(r * 20)) / 20 : 0}"></i></div>
    <b>${pct(r)}</b><small>${nota}</small></div>`;
}
function limites() {
  pintar($('#limites'), S.e.servicios.map((s) => {
    const grupos = [...new Set(s.ventanas.map((w) => w.grupo))];
    const de = (g) => s.ventanas.filter((w) => w.grupo === g).map((w) => ventana(w, s.id)).join('');
    const cuerpo = grupos.length < 2 ? de(grupos[0]) : `<div class="grupos">${grupos.map((g) => `<div><h4>${esc(g ?? 'General')}</h4>${de(g)}</div>`).join('')}</div>`;
    const estado = s.ausente ? `<p class="problema">${esc(s.error)}. Si lo instalas, aparecerá aquí.</p>`
      : s.error ? `<p class="problema fallo">${esc(s.error)}. ${s.leido ? `Lo de arriba es de ${hace(s.leido)}.` : ''}</p>`
        : !s.ventanas.length ? '<p class="problema">Preguntando…</p>' : '';
    return `<div class="limite"><h3>${srv(s.id)}${s.plan ? ` <em>${esc(s.plan)}</em>` : ''}</h3>${s.ausente ? '' : cuerpo}${estado}</div>`;
  }).join(''));
}

// ---------- agentes ----------
const figuras = new Map(); // id → { nodo, datos }
const carriles = (activo) => `<ul aria-hidden="true">${CARRILES.map((c) => `<li${c === activo ? ' class="suena"' : ''}>${c}</li>`).join('')}</ul>`;
function agentes() {
  const caja = $('#agentes'); const lista = S.e.agentes;
  const n = lista.filter((a) => a.estado === 'trabaja').length;
  pintar($('#titulo-agentes'), n ? `Trabajando <small>${plural(n, 'agente', 'agentes')}</small>` : lista.length ? 'Te esperan' : 'Nadie trabajando');
  const datos = lista.length ? lista : S.e.anterior ? [{ ...S.e.anterior, id: `z${S.e.anterior.id}`, estado: 'dormido' }] : [];
  for (const [id, f] of figuras) if (!datos.some((d) => d.id === id)) { f.nodo.remove(); figuras.delete(id); }
  if (!datos.length) { pintar(caja, `<p class="dormido">${S.e.progreso ? 'Buscando sesiones…' : 'Abre Claude, Codex o Antigravity en un proyecto y verás aquí cada paso que dé.'}</p>`); return; }
  if (!figuras.size) { caja.replaceChildren(); pintado.delete(caja); }
  for (const d of datos) {
    let f = figuras.get(d.id);
    if (!f) {
      const nodo = document.createElement('article');
      nodo.innerHTML = '<div class="agente-linea"></div><div class="pianola"><div class="nombres"></div><canvas role="img"></canvas><div class="eje"><span></span><span></span></div></div>';
      f = { nodo }; figuras.set(d.id, f);
    }
    caja.append(f.nodo); f.datos = d;
    f.nodo.className = d.estado === 'dormido' ? 'dormido' : d.estado === 'espera' ? 'espera' : '';
    const pro = d.proyecto ? `<button type="button" data-foco="a${esc(d.id)}" data-ir="${esc(d.proyecto)}">${esc(d.proyecto)}</button>` : '<span class="mudo">sin proyecto todavía</span>';
    pintar($('.agente-linea', f.nodo), d.estado === 'dormido'
      ? `<span>Lo último fue ${srv(d.servicio)}</span>${pro}<span class="titulo">${esc(d.titulo)}</span><span class="cifras">${hace(d.ts)}</span>`
      : `<span class="verbo"><span class="punto" aria-hidden="true"></span>${d.estado === 'espera' ? 'Te está esperando' : VERBOS[d.tipo] ?? VERBOS.piensa}</span>${srv(d.servicio)}${pro}
        <span class="titulo" title="${esc(d.titulo)}">${esc(d.titulo)}</span>
        <span class="cifras">${esc(d.modelo)}, <span class="lleva"></span>${tok(v(d.tokens))} tokens</span>`);
    pintar($('.nombres', f.nodo), carriles(d.estado === 'trabaja' ? d.tipo : null));
    const cu = CARRILES.map((c) => [c, d.acciones.filter((x) => x[1] === c).length]).filter((x) => x[1]);
    $('canvas', f.nodo).setAttribute('aria-label', `Actividad reciente: ${cu.map(([c, k]) => `${k} ${HECHOS[c]}`).join(', ') || 'ninguna'}`);
  }
}
let anterior = 0;
function animar(t) {
  requestAnimationFrame(animar);
  if (t - anterior < 66 || document.hidden || !S.e) return; // quince imágenes por segundo bastan
  anterior = t;
  const vivos = S.e.agentes.some((a) => a.estado === 'trabaja');
  logo($('#logo'), t, vivos);
  if (S.vista !== 'ahora') return;
  for (const { nodo, datos: d } of figuras.values()) {
    const l = $('canvas', nodo);
    const hasta = d.estado === 'dormido' ? d.ts : ahora();
    pianola(l, { acciones: d.acciones, servicio: d.servicio, tipo: d.tipo, hasta, vivo: d.estado === 'trabaja' }, t);
    const [a, b] = $$('.eje span', nodo);
    a.textContent = d.estado === 'dormido' ? '' : `hace ${minutosVisibles(l.clientWidth)} min`; b.textContent = d.estado === 'dormido' ? hora(d.ts) : 'ahora';
    const p = $('.punto', nodo); if (p) p.textContent = d.estado === 'trabaja' ? GIRO[quieto() ? 0 : Math.floor(t / 100) % 8] : '';
    const q = $('.lleva', nodo); if (q) q.textContent = d.desde ? `${duracion(ahora() - d.desde)}, ` : '';
  }
}

function semana() {
  const l = S.e.proyectos.filter((p) => v(p.semana) && p.id !== GENERAL).sort((a, b) => v(b.semana) - v(a.semana)).slice(0, 8);
  const max = v(l[0]?.semana) || 1;
  pintar($('#semana'), l.length ? l.map((p) => `<button type="button" class="fila" data-foco="s${esc(p.id)}" data-ir="${esc(p.id)}"><span>${esc(p.nombre)}</span>${reparto(p.semanaServicios, max)}<b>${tok(v(p.semana))}</b></button>`).join('') + leyenda
    : `<p class="dormido">${S.e.progreso ? 'Leyendo…' : 'Todavía no hay uso esta semana.'}</p>`);
}

// ---------- proyectos ----------
function visibles() {
  const t = S.filtro.toLocaleLowerCase('es');
  const l = S.e.proyectos.filter((p) => (S.estado === 'todos' || p.estado === S.estado) && (!t || p.nombre.toLocaleLowerCase('es').includes(t)));
  const por = { ultimo: (a, b) => b.ultimo - a.ultimo, total: (a, b) => v(b.total) - v(a.total), semana: (a, b) => v(b.semana) - v(a.semana), nombre: (a, b) => a.nombre.localeCompare(b.nombre, 'es') }[S.orden];
  return l.sort((a, b) => b.fijado - a.fijado || por(a, b));
}
function proyectos() {
  const l = visibles(); const max = Math.max(1, ...l.map((p) => v(p.total)));
  S.sel = Math.min(S.sel, l.length - 1);
  pintar($('#v-proyectos'), `<div class="controles">
    <div class="grupo-botones" role="group" aria-label="Estado">${['todos', ...Object.keys(ESTADOS)].map((k) => `<button type="button" data-foco="e${k}" data-estado="${k}" aria-pressed="${S.estado === k}">${k === 'todos' ? 'Todos' : `${ESTADOS[k]}s`}</button>`).join('')}</div>
    <label>Ordenar por <select data-foco="orden" id="orden-por">${[['ultimo', 'último uso'], ['total', 'total'], ['semana', '7 días'], ['nombre', 'nombre']].map(([k, n]) => `<option value="${k}"${S.orden === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
    ${medida()}<button type="button" class="boton" data-foco="nuevo" data-escribe="/nuevo ">Nuevo proyecto</button></div>
    ${l.length ? `<div class="tabla"><table><thead><tr><th scope="col">Proyecto</th><th scope="col" class="ancha prescindible">Reparto</th><th scope="col" class="num">Total</th><th scope="col" class="num prescindible">7 días</th><th scope="col" class="num prescindible">Hoy</th><th scope="col" class="num prescindible">Sesiones</th><th scope="col" class="num">Último uso</th></tr></thead><tbody>
    ${l.map((p, i) => `<tr data-abre="${esc(p.id)}"${i === S.sel ? ' class="sel"' : ''}><th scope="row"><button type="button" data-foco="p${esc(p.id)}" title="${esc(p.nombre)}">${esc(p.nombre)}${p.fijado ? CHINCHETA : ''}${p.estado !== 'activo' ? ` <span class="mudo">${ESTADOS[p.estado].toLowerCase()}</span>` : ''}</button></th>
      <td class="prescindible">${reparto(p.servicios, max)}</td>${celda(p.total)}${celda(p.semana, 1)}${celda(p.hoy, 1)}<td class="num prescindible${p.sesiones ? '' : ' mudo'}">${p.sesiones}</td><td class="num ${p.ultimo ? '' : 'mudo'}">${p.ultimo ? hace(p.ultimo) : 'sin uso'}</td></tr>`).join('')}</tbody></table></div>${leyenda}
    <p class="nota">El proyecto se deduce de los archivos que toca cada agente, así que funciona aunque abras todas las sesiones desde la misma carpeta. «Sin proyecto» reúne lo que no apunta a ninguno.</p>`
    : `<p class="dormido">${S.filtro ? `Ningún proyecto contiene «${esc(S.filtro)}».` : 'No hay proyectos en este estado.'}</p>`}`);
}
const celda = (p, pr) => `<td class="num${pr ? ' prescindible' : ''}${v(p) ? '' : ' mudo'}">${v(p) ? tok(v(p)) : '0'}</td>`;

// ---------- gráfica ----------
function rellenarDias(dias, n) {
  const m = new Map(dias.map((d) => [d.dia, d])); const salida = [];
  const fin = new Date(ahora()); fin.setHours(12, 0, 0, 0);
  let total = n;
  if (!n) { const p = dias[0]?.dia; total = p ? Math.round((fin - new Date(`${p}T12:00`)) / 86400e3) + 1 : 7; }
  for (let i = Math.max(7, total) - 1; i >= 0; i--) { const d = new Date(fin); d.setDate(d.getDate() - i); const k = diaDe(d); salida.push(m.get(k) ?? { dia: k }); }
  return salida;
}
function redondo(x) { const p = 10 ** Math.floor(Math.log10(x || 1)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= x); }
function grafica(dias, servicio, an) {
  const W = Math.max(300, an); const H = 210; const izq = 62; const pie = 24; const alto = H - pie - 10;
  const ss = Object.keys(NOMBRES).filter((s) => !servicio || s === servicio);
  const sumas = dias.map((d) => ss.reduce((a, s) => a + v(d[s]), 0));
  const paso = redondo(Math.max(...sumas, 1) / 3); const tope = paso * 3;
  const ancho = (W - izq) / dias.length; const b = Math.max(2, Math.min(24, ancho * 0.68));
  const salto = Math.max(1, Math.ceil(64 / ancho));
  let g = '';
  for (let i = 0; i <= 3; i++) { const y = 10 + alto - (alto * i) / 3; g += `<line class="regla" x1="${izq}" x2="${W}" y1="${y}" y2="${y}"/><text x="${izq - 10}" y="${y + 4}" text-anchor="end">${tok(paso * i)}</text>`; }
  dias.forEach((d, i) => {
    const x = izq + i * ancho; let y = 10 + alto; let barras = '';
    const con = ss.filter((s) => v(d[s]) > 0);
    con.forEach((s, k) => {
      const h = (v(d[s]) / tope) * alto; const hv = Math.max(1, h - (k < con.length - 1 ? 2 : 0)); const x0 = x + (ancho - b) / 2; y -= h;
      const r = k === con.length - 1 ? Math.min(4, b / 2, hv) : 0; const y0 = y + h - hv;
      barras += `<path data-s="${s}" fill="var(--c)" d="M${x0} ${y0 + hv}V${y0 + r}q0 ${-r} ${r} ${-r}H${x0 + b - r}q${r} 0 ${r} ${r}V${y0 + hv}z"/>`;
    });
    const txt = [fecha(d.dia, { weekday: 'long', day: 'numeric', month: 'long' }), ...ss.filter((s) => v(d[s])).map((s) => `${NOMBRES[s]}|${tok(v(d[s]))}`), ...(con.length > 1 ? [`Total|${tok(sumas[i])}`] : con.length ? [] : ['Sin uso'])].join('\n');
    g += `<g class="dia" data-globo="${esc(txt)}"><rect class="zona" x="${x}" y="10" width="${ancho}" height="${alto}"/>${barras}</g>`;
    if ((dias.length - 1 - i) % salto === 0) g += `<text x="${Math.min(x + ancho / 2, W - 22)}" y="${H - 5}" text-anchor="middle">${fecha(d.dia)}</text>`;
  });
  const tot = sumas.reduce((a, x) => a + x, 0);
  return `<div class="grafica"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tokens por día. Total: ${tok(tot)}">${g}</svg></div>`;
}
const tablaDias = (dias) => `<details><summary>Ver los días en una tabla</summary><div class="tabla"><table><thead><tr><th scope="col">Día</th>${Object.values(NOMBRES).map((n) => `<th scope="col" class="num">${n}</th>`).join('')}</tr></thead><tbody>${dias.filter((d) => Object.keys(NOMBRES).some((s) => v(d[s]))).reverse().map((d) => `<tr><th scope="row">${fecha(d.dia, { weekday: 'short', day: 'numeric', month: 'short' })}</th>${Object.keys(NOMBRES).map((s) => celda(d[s])).join('')}</tr>`).join('')}</tbody></table></div></details>`;
const tablaSesiones = (l, conProyecto) => (l.length ? `<div class="tabla"><table><thead><tr><th scope="col">Sesión</th><th scope="col">Servicio</th>${conProyecto ? '<th scope="col" class="prescindible">Proyectos</th>' : ''}<th scope="col" class="num prescindible">Respuestas</th><th scope="col" class="num">Tokens</th><th scope="col" class="num prescindible">Última actividad</th></tr></thead><tbody>
  ${l.map((s) => `<tr><td class="largo" title="${esc(s.titulo)}">${esc(s.titulo)}</td><td>${srv(s.servicio)}</td>${conProyecto ? `<td class="prescindible largo${s.proyectos.length ? '' : ' mudo'}" title="${esc(s.proyectos.join(', '))}">${esc(s.proyectos.slice(0, 2).join(', ') || 'ninguno')}${s.proyectos.length > 2 ? ` y ${s.proyectos.length - 2} más` : ''}</td>` : ''}<td class="num prescindible">${f0.format(s.respuestas)}</td>${celda(s.tokens)}<td class="num prescindible">${hace(s.fin)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="dormido">No hay sesiones en este periodo.</p>');
const anchoUtil = () => { const m = $('#contenido'); const c = getComputedStyle(m); return m.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); };

function registro() {
  const dias = rellenarDias(S.e.dias, S.dias);
  const tot = dias.reduce((a, d) => a + Object.keys(NOMBRES).reduce((x, s) => x + (!S.servicio || S.servicio === s ? v(d[s]) : 0), 0), 0);
  const c = S.e.cuenta.codex;
  const abierto = $('#v-registro details')?.open;
  const nuevo = pintar($('#v-registro'), `<div class="controles">
    <div class="grupo-botones" role="group" aria-label="Periodo">${[[7, '7 días'], [30, '30 días'], [90, '90 días'], [0, 'Todo']].map(([k, n]) => `<button type="button" data-foco="d${k}" data-dias="${k}" aria-pressed="${S.dias === k}">${n}</button>`).join('')}</div>
    <div class="grupo-botones" role="group" aria-label="Servicio">${[['', 'Todos'], ...Object.entries(NOMBRES)].map(([k, n]) => `<button type="button" data-foco="x${k}" data-servicio="${k}" aria-pressed="${S.servicio === k}">${n}</button>`).join('')}</div>
    ${medida()}<button type="button" class="boton" data-foco="csv" data-hacer="exportar">Exportar a CSV</button></div>
    <p><span class="cifra">${tok(tot)}</span> tokens ${S.dias ? `en ${S.dias} días` : 'en total'}</p>
    ${grafica(dias, S.servicio, anchoUtil())}${leyenda}${tablaDias(dias)}${NOTA_CACHE}
    ${c ? `<p class="nota">Según OpenAI, tu cuenta de Codex suma ${tok(c.total)} desde el ${fecha(c.desde, { day: 'numeric', month: 'long', year: 'numeric' })}, incluido lo que no pasó por este equipo. Aquí sólo se reparte por proyecto lo que hay en él.</p>` : ''}
    <h2>Sesiones</h2>${tablaSesiones(S.sesiones, true)}`);
  if (nuevo && abierto) $('#v-registro details').open = true;
}
async function cargarSesiones() {
  const desde = S.dias ? diaDe(ahora() - (S.dias - 1) * 86400e3) : undefined;
  S.sesiones = await fuente.sesiones({ servicio: S.servicio || undefined, desde, limite: 100 });
  if (S.vista === 'registro') registro();
}

// ---------- ficha ----------
function ficha() {
  const p = S.e.proyectos.find((x) => x.id === S.ficha); const d = S.detalle;
  if (!p) { ir('proyectos'); return; }
  const caja = $('#v-ficha'); const gen = p.id === GENERAL;
  if (caja.dataset.id !== p.id) {
    pintado.delete(caja); caja.dataset.id = p.id;
    caja.innerHTML = `<button type="button" class="volver" data-vista="proyectos">&lt; Proyectos</button><div class="ficha-cab"></div><div class="cuerpo"></div>
      ${gen ? '' : '<h2><label for="notas">Notas</label></h2><textarea id="notas" placeholder="Qué falta, qué has decidido, por dónde seguir. Se guarda solo."></textarea>'}`;
    if (!gen) $('#notas').value = p.notas;
  }
  const l = S.e.lanzables ?? {};
  pintar($('.ficha-cab', caja), `<h2>${esc(p.nombre)}</h2>${gen ? '' : `<label>Estado <select id="ficha-estado" data-foco="estado">${Object.entries(ESTADOS).map(([k, n]) => `<option value="${k}"${p.estado === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
    <button type="button" class="boton" data-foco="fijar" data-hacer="fijar" aria-pressed="${p.fijado}">${p.fijado ? 'Quitar de arriba' : 'Fijar arriba'}</button>
    <div class="ficha-acciones">${p.existe ? `${l.claude ? '<button type="button" class="boton principal" data-con="claude">Abrir Claude</button>' : ''}${l.agy ? '<button type="button" class="boton principal" data-con="agy">Abrir Antigravity</button>' : ''}<button type="button" class="boton" data-con="carpeta">Ver carpeta</button>` : '<span class="mudo">La carpeta ya no existe; se conserva su registro</span>'}</div>`}`);
  if (!d || d.id !== p.id) { pintar($('.cuerpo', caja), '<p class="dormido">Leyendo…</p>'); return; }
  const r = d.reparto; const max = Math.max(1, ...Object.values(p.servicios).map(v)); const ac = CARRILES.filter((c) => d.acciones[c]);
  pintar($('.cuerpo', caja), v(p.total) === 0 ? '<p class="dormido" style="margin-top:22px">Ningún agente ha trabajado aún en este proyecto.</p>' : `
    <div class="controles"><p><span class="cifra">${tok(v(p.total))}</span> tokens en ${plural(d.sesiones.length, 'sesión', 'sesiones')}</p>${medida()}</div>
    ${Object.keys(NOMBRES).filter((s) => v(p.servicios[s])).map((s) => `<div class="fila"><span>${srv(s)}</span>${reparto({ [s]: p.servicios[s] }, max)}<b>${tok(v(p.servicios[s]))}</b></div>`).join('')}
    <h2>Día a día</h2>${grafica(rellenarDias(d.dias, 30), '', anchoUtil())}
    <div class="dos"><div><h2>Modelos</h2>${d.modelos.slice(0, 8).map((m) => `<p class="dato"><span class="srv" data-s="${m.servicio}">${esc(m.nombre)}</span><span>${tok(v(m.tokens))}</span></p>`).join('')}</div>
    <div><h2>En qué se han ido</h2>${[['Contexto releído (caché)', r.cacheLeida], ['Contexto guardado en caché', r.cacheEscrita], ['Entrada nueva', r.entrada], ['Escrito por el modelo', r.salida]].map(([n, x]) => `<p class="dato"><span>${n}</span><span>${tok(x ?? 0)}</span></p>`).join('')}</div></div>
    ${ac.length ? `<h2>Lo que han hecho</h2><p class="leyenda" style="font-size:14px;margin:0">${ac.map((c) => `<span>${f0.format(d.acciones[c])} ${HECHOS[c]}</span>`).join('')}</p>` : ''}
    <h2>Sesiones</h2>${tablaSesiones(d.sesiones, false)}`);
}
async function cargarFicha() { const id = S.ficha; const d = await fuente.proyecto(id); if (S.ficha === id) { S.detalle = d; if (S.vista === 'ficha') ficha(); } }

// ---------- navegación ----------
function ir(vista, id) {
  S.vista = vista; if (vista === 'ficha') { S.ficha = id; S.detalle = null; cargarFicha(); }
  S.sel = -1; if (vista !== 'proyectos') S.filtro = '';
  for (const n of ['ahora', 'proyectos', 'registro', 'ficha']) $(`#v-${n}`).hidden = n !== vista;
  for (const b of $$('.vistas button')) { if (b.dataset.vista === (vista === 'ficha' ? 'proyectos' : vista)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  $('#contenido').scrollTop = 0;
  if (vista === 'registro') cargarSesiones();
  render();
}
function render() {
  if (!S.e) return;
  const e = S.e; const activos = e.servicios.filter((s) => !s.ausente);
  $('#version').textContent = e.version;
  $('#resumen').textContent = e.progreso ? `Leyendo tus registros: ${e.progreso.hecho} de ${e.progreso.total}` : `${plural(activos.length, 'suscripción', 'suscripciones')}, ${plural(e.proyectos.filter((p) => p.id !== GENERAL).length, 'proyecto', 'proyectos')}, ${tok(e.proyectos.reduce((a, p) => a + v(p.total), 0))} tokens registrados`;
  $('#raiz').textContent = e.raices.join('  ') || 'Elige dónde guardas tus proyectos con /carpeta';
  pintar($('#pie'), activos.filter((s) => s.ventanas.length).map((s) => { const m = s.ventanas.reduce((a, w) => (w.restante < a.restante ? w : a)); return `<span>${srv(s.id)} ${pct(m.restante)}</span>`; }).join(''));
  $('#quieto').textContent = quieto() ? 'Reanudar animación' : 'Pausar animación';
  if (S.vista === 'ahora') { limites(); agentes(); semana(); } else ({ proyectos, registro, ficha })[S.vista]();
}
let pidiendo = false; let otra = false;
async function actualizar() {
  if (pidiendo) { otra = true; return; }
  pidiendo = true;
  try { S.e = await fuente.estado(); S.desfase = S.e.ahora - Date.now(); render(); if (S.vista === 'registro') await cargarSesiones(); if (S.vista === 'ficha') await cargarFicha(); }
  catch { /* se reintenta con el siguiente aviso */ }
  pidiendo = false;
  if (otra) { otra = false; actualizar(); }
}

// ---------- línea de órdenes ----------
const entrada = $('#entrada'); const caja = $('#sugerencias'); let sug = []; let iSug = 0;
const hayAgente = (k) => S.e?.lanzables?.[k];
const ORDENES = [
  ['/ahora', 'Lo que te queda y quién está trabajando', () => ir('ahora')],
  ['/proyectos', 'Todos los proyectos', () => ir('proyectos')],
  ['/registro', 'Tokens por día y sesiones', () => ir('registro')],
  ['/nuevo', 'Crea un proyecto: /nuevo nombre', async (a) => { if (!a) { avisar('Escribe el nombre detrás: /nuevo mi-proyecto', true); return; } const n = await intentar(() => fuente.crearProyecto(a), `Creado ${a}`); if (n) { await actualizar(); ir('ficha', n); } }],
  ['/claude', 'Abre Claude en un proyecto: /claude nombre', (a) => lanzar(a, 'claude'), () => hayAgente('claude')],
  ['/agy', 'Abre Antigravity en un proyecto: /agy nombre', (a) => lanzar(a, 'agy'), () => hayAgente('agy')],
  ['/actualizar', 'Vuelve a preguntar los límites y relee los registros', () => { avisar('Preguntando a los tres servicios…'); intentar(() => fuente.refrescar(), 'Actualizado'); }],
  ['/exportar', 'Guarda todo el registro en un CSV', exportar],
  ['/carpeta', 'Elige dónde guardas tus proyectos', () => intentar(() => fuente.elegirCarpeta()), () => !!fuente.elegirCarpeta],
  ['/quieto', 'Pausa o reanuda la animación', alternarQuieto],
];
const disponibles = () => ORDENES.filter((o) => !o[3] || o[3]());
function buscarProyecto(t) { const x = t.toLocaleLowerCase('es'); const l = S.e.proyectos.filter((p) => p.existe); return l.find((p) => p.nombre.toLocaleLowerCase('es') === x) ?? l.find((p) => p.nombre.toLocaleLowerCase('es').startsWith(x)); }
function lanzar(a, con) { const p = a && buscarProyecto(a); if (!p) { avisar(a ? `No encuentro ningún proyecto llamado ${a}` : `Escribe el proyecto detrás: /${con} nombre`, true); return; } intentar(() => fuente.abrir(p.id, con), `Abriendo ${con === 'claude' ? 'Claude' : 'Antigravity'} en ${p.nombre}`); }
async function exportar() {
  const t = await intentar(() => fuente.csv()); if (!t) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv' })); a.download = `caudal-${diaDe(Date.now())}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function alternarQuieto() { pausar(!quieto()); render(); }
function sugerir() {
  const t = entrada.value;
  if (t.startsWith('/')) {
    const [o, ...r] = t.split(' '); const resto = r.join(' ').toLocaleLowerCase('es');
    if (r.length && /^\/(claude|agy)$/.test(o)) sug = S.e.proyectos.filter((p) => p.existe && p.nombre.toLocaleLowerCase('es').includes(resto)).slice(0, 8).map((p) => ({ t: `${o} ${p.nombre}`, d: p.ultimo ? hace(p.ultimo) : 'sin uso', ya: true }));
    else sug = r.length ? [] : disponibles().filter((x) => x[0].startsWith(o)).map((x) => ({ t: x[0], d: x[1], ya: !/nombre/.test(x[1]) }));
  } else sug = [];
  iSug = Math.max(0, Math.min(iSug, sug.length - 1));
  caja.hidden = !sug.length; entrada.setAttribute('aria-expanded', String(!!sug.length));
  caja.innerHTML = sug.map((s, i) => `<div role="option" id="o${i}" data-i="${i}" aria-selected="${i === iSug}"><span>${esc(s.t)}</span><span>${esc(s.d)}</span></div>`).join('');
  if (sug.length) { entrada.setAttribute('aria-activedescendant', `o${iSug}`); $(`#o${iSug}`).scrollIntoView({ block: 'nearest' }); } else entrada.removeAttribute('aria-activedescendant');
}
function limpiar() { entrada.value = ''; iSug = 0; sugerir(); }
function escribir(t) { entrada.value = t; entrada.focus(); sugerir(); }
function ejecutar() {
  const t = entrada.value.trim();
  if (sug.length) { const s = sug[iSug]; if (!s.ya) { escribir(`${s.t} `); return; } limpiar(); correr(s.t); return; }
  if (t.startsWith('/')) { limpiar(); correr(t); return; }
  if (S.vista === 'proyectos') { const p = visibles()[Math.max(0, S.sel)]; if (p && (t || S.sel >= 0)) { limpiar(); ir('ficha', p.id); } } else if (S.vista === 'ahora' && S.sel >= 0) $$('#semana .fila')[S.sel]?.click();
}
function correr(t) { const [o, ...r] = t.split(' '); const x = disponibles().find((y) => y[0] === o); if (x) x[2](r.join(' ').trim()); else avisar(`No conozco la orden ${o}. Escribe / para ver las que hay`, true); }
function mover(d) {
  if (sug.length) { iSug = (iSug + d + sug.length) % sug.length; sugerir(); return; }
  const filas = S.vista === 'proyectos' ? $$('#v-proyectos tbody tr') : S.vista === 'ahora' ? $$('#semana .fila') : [];
  if (!filas.length) { $('#contenido').scrollBy({ top: d * 80 }); return; }
  S.sel = Math.max(0, Math.min(filas.length - 1, S.sel + d));
  filas.forEach((f, i) => f.classList.toggle('sel', i === S.sel));
  filas[S.sel].scrollIntoView({ block: 'nearest' });
}
entrada.addEventListener('input', () => {
  iSug = 0; sugerir(); atajos(false);
  if (entrada.value.startsWith('/')) return;
  const f = entrada.value.trim();
  if (f && S.vista !== 'proyectos') { S.vista = 'proyectos'; ir('proyectos'); }
  S.filtro = f; S.sel = f ? 0 : -1; if (S.vista === 'proyectos') proyectos();
});
$('#orden').addEventListener('submit', (ev) => { ev.preventDefault(); ejecutar(); });
caja.addEventListener('pointerdown', (ev) => { const o = ev.target.closest('[data-i]'); if (o) { ev.preventDefault(); iSug = Number(o.dataset.i); ejecutar(); } });

const TECLAS = [['/', 'Ver las órdenes'], ['Flechas', 'Moverse por la lista'], ['Intro', 'Abrir lo seleccionado'], ['Esc', 'Borrar o volver'], ['Alt + 1, 2, 3', 'Cambiar de vista'], ['Re Pág, Av Pág', 'Desplazarse']];
$('#atajos').innerHTML = `<dl>${TECLAS.map(([k, d]) => `<dt>${k}</dt><dd>${d}</dd>`).join('')}</dl>`;
function atajos(si) { $('#atajos').hidden = !si; $('#ver-atajos').setAttribute('aria-expanded', String(si)); }

addEventListener('keydown', (ev) => {
  const enTexto = ev.target.matches('textarea, select');
  if (ev.altKey && '123'.includes(ev.key)) { ev.preventDefault(); limpiar(); ir(['ahora', 'proyectos', 'registro'][ev.key - 1]); return; }
  if (ev.key === 'Escape') {
    if (!$('#atajos').hidden) atajos(false); else if (entrada.value) { limpiar(); S.filtro = ''; render(); } else if (S.vista === 'ficha') ir('proyectos'); else if (S.vista !== 'ahora') ir('ahora');
    entrada.focus(); return;
  }
  if (enTexto) return;
  if (ev.key === '?' && !entrada.value) { ev.preventDefault(); atajos($('#atajos').hidden); return; }
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); mover(ev.key === 'ArrowDown' ? 1 : -1); return; }
  if (ev.key === 'PageDown' || ev.key === 'PageUp') { ev.preventDefault(); $('#contenido').scrollBy({ top: (ev.key === 'PageDown' ? 0.85 : -0.85) * $('#contenido').clientHeight }); return; }
  if (ev.key.length === 1 && ev.key !== ' ' && !ev.ctrlKey && !ev.metaKey && ev.target !== entrada) entrada.focus();
});

document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('button, tr[data-abre]'); if (!b) return;
  const d = b.dataset;
  if (d.abre) { limpiar(); ir('ficha', d.abre); return; }
  const fila = b.closest('tr[data-abre]'); if (fila) { limpiar(); ir('ficha', fila.dataset.abre); return; }
  if (d.vista) { limpiar(); ir(d.vista); } else if (d.ir) ir('ficha', d.ir);
  else if (d.medida) { S.medida = Number(d.medida); localStorage.setItem('medida', d.medida); render(); } else if (d.estado) { S.estado = d.estado; proyectos(); } else if (d.dias) { S.dias = Number(d.dias); registro(); cargarSesiones(); } else if ('servicio' in d) { S.servicio = d.servicio; registro(); cargarSesiones(); } else if (d.escribe) escribir(d.escribe);
  else if (d.con) intentar(() => fuente.abrir(S.ficha, d.con), d.con === 'carpeta' ? '' : 'Abriendo la consola');
  else if (d.hacer === 'exportar') exportar();
  else if (d.hacer === 'fijar') { const p = S.e.proyectos.find((x) => x.id === S.ficha); await intentar(() => fuente.guardarProyecto(p.id, { fijado: !p.fijado })); actualizar(); } else if (b.id === 'quieto') alternarQuieto(); else if (b.id === 'ver-atajos') atajos($('#atajos').hidden);
});
document.addEventListener('change', (ev) => {
  if (ev.target.id === 'orden-por') { S.orden = ev.target.value; proyectos(); }
  if (ev.target.id === 'ficha-estado') intentar(() => fuente.guardarProyecto(S.ficha, { estado: ev.target.value }), `Estado: ${ESTADOS[ev.target.value].toLowerCase()}`);
});
let relojNotas;
document.addEventListener('input', (ev) => { if (ev.target.id !== 'notas') return; const id = S.ficha; const t = ev.target.value; clearTimeout(relojNotas); relojNotas = setTimeout(() => intentar(() => fuente.guardarProyecto(id, { notas: t })), 500); });

// Globo con el detalle de cada barra
const globo = $('#globo');
document.addEventListener('pointermove', (ev) => {
  const o = ev.target.closest?.('[data-globo]');
  if (!o || !o.dataset.globo) { globo.hidden = true; return; }
  const [t, ...l] = o.dataset.globo.split('\n');
  globo.innerHTML = l.length ? `<b>${esc(t)}</b>${l.map((x) => { const [a, b] = x.split('|'); return `<p class="dato"><span>${esc(a)}</span><span>${esc(b ?? '')}</span></p>`; }).join('')}` : esc(t);
  globo.hidden = false;
  const r = globo.getBoundingClientRect();
  globo.style.left = `${Math.min(ev.clientX + 14, innerWidth - r.width - 8)}px`; globo.style.top = `${Math.max(8, ev.clientY - r.height - 12)}px`;
});
document.addEventListener('pointerleave', () => { globo.hidden = true; });
let relojAncho; addEventListener('resize', () => { clearTimeout(relojAncho); relojAncho = setTimeout(render, 120); });

if (window.caudal) document.body.classList.add('escritorio');
if (matchMedia('(pointer: fine)').matches) entrada.focus({ preventScroll: true });
fuente.alCambiar(actualizar);
actualizar();
setInterval(() => { if (!document.hidden) render(); }, 20e3); // los «hace 3 min» también envejecen
requestAnimationFrame(animar);
