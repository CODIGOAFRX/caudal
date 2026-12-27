// Lo que las recetas de transitions.dev necesitan de JavaScript. Las duraciones salen de transiciones.css.
const raizCss = document.documentElement;
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
const ms = (nombre, si = 0) => { const v = parseFloat(getComputedStyle(raizCss).getPropertyValue(nombre)); return Number.isFinite(v) ? v : si; };
// Safari en iPhone sólo aplica :active si hay alguien escuchando el toque.
document.addEventListener('touchstart', () => {}, { passive: true });

// Tabs sliding (16). Cada [data-barra] lleva una pastilla que viaja a la opción activa, también si la pantalla se ha repintado entera.
const ACTIVA = '[aria-selected="true"], [aria-pressed="true"], [aria-current]:not([aria-current="false"]), :checked';
const sitios = new Map();
const medidor = new ResizeObserver(entradas => {
  for (const { target } of entradas) {
    if (!target.isConnected) { medidor.unobserve(target); continue; }
    // El primer aviso llega sólo por empezar a mirar: no hay que cortar el viaje.
    if (target.ancho !== undefined && target.ancho !== target.offsetWidth) colocar(target, false);
    target.ancho = target.offsetWidth;
  }
});
function colocar(barra, animar = true) {
  let activa = barra.querySelector(ACTIVA), pastilla = barra.querySelector(':scope > .t-tabs-pill');
  const nueva = !pastilla;
  if (nueva && !activa) return; // aún no hay opciones
  if (nueva) {
    pastilla = Object.assign(document.createElement('span'), { className: 't-tabs-pill' });
    pastilla.setAttribute('aria-hidden', 'true');
    barra.prepend(pastilla);
    medidor.observe(barra);
  }
  if (activa?.matches('input')) activa = activa.closest('label') ?? activa;
  const oculta = !activa || !activa.offsetWidth;
  if (pastilla.hidden !== oculta) pastilla.hidden = oculta; // escribirlo siempre despertaría al observador
  if (oculta) return;
  const a = activa.getBoundingClientRect(), b = barra.getBoundingClientRect();
  const sitio = [a.left - b.left - barra.clientLeft + barra.scrollLeft, a.top - b.top - barra.clientTop + barra.scrollTop, a.width, a.height].map(n => Math.round(n * 100) / 100);
  const poner = ([x, y, ancho, alto]) => { pastilla.style.transform = `translate(${x}px, ${y}px)`; pastilla.style.width = `${ancho}px`; pastilla.style.height = `${alto}px`; };
  const antes = sitios.get(barra.dataset.barra);
  if (!nueva && animar && String(antes) === String(sitio)) return;
  if (nueva || !animar) {
    pastilla.style.transition = 'none';
    poner(nueva && animar && antes ? antes : sitio);
    void pastilla.offsetWidth;
    pastilla.style.transition = '';
  }
  poner(sitio);
  sitios.set(barra.dataset.barra, sitio);
}

// Number subtle change (36). Sólo se mueven las cifras que cambian; al acabar vuelve a ser texto normal.
const cifras = new Map();
export function cifra(el, antes, ahora) {
  if (quieto.matches || antes === ahora) return;
  const numero = t => parseFloat(t.replace(/[^\d,-]/g, '').replace(',', '.')) || 0;
  const iguales = antes.length === ahora.length, hueco = c => (c === ' ' ? '\u00a0' : c);
  const caja = Object.assign(document.createElement('span'), { className: 't-subtle-number is-animating' });
  caja.style.setProperty('--subtle-dir', numero(ahora) >= numero(antes) ? '1' : '-1');
  [...ahora].forEach((c, i) => {
    if (iguales && antes[i] === c) { caja.append(hueco(c)); return; }
    const casilla = Object.assign(document.createElement('span'), { className: 't-subtle-slot' });
    if (iguales) {
      const vieja = Object.assign(document.createElement('span'), { className: 't-subtle-old', textContent: hueco(antes[i]) });
      vieja.setAttribute('aria-hidden', 'true');
      casilla.append(vieja);
    }
    casilla.append(Object.assign(document.createElement('span'), { className: 't-subtle-new', textContent: hueco(c) }));
    caja.append(casilla);
  });
  el.replaceChildren(caja);
  setTimeout(() => { if (caja.isConnected) el.replaceChildren(ahora); }, ms('--subtle-dur', 455) + 40);
}
// Para quien escribe la cifra a mano: si no cambia, no se toca.
export function ponerCifra(el, texto) {
  const antes = el.dataset.valor;
  if (antes === texto) return;
  el.dataset.valor = texto;
  el.textContent = texto;
  if (antes && texto) cifra(el, antes, texto);
}
function mirarCifra(el) {
  if (el.querySelector('.t-subtle-number')) return;
  const clave = el.dataset.cifra, ahora = el.textContent, antes = cifras.get(clave);
  cifras.set(clave, ahora);
  if (antes !== undefined && antes !== ahora) cifra(el, antes, ahora);
}

// List row (48) y Table sort (54). Las filas llevan data-fila: la nueva entra con un destello y las demás se deslizan a su sitio.
// Un repintado a mitad de camino sigue desde donde iba.
const nacidas = new Map();
export function repintarFilas(raiz, pintar) {
  const leer = () => new Map([...raiz.querySelectorAll('[data-fila]')].filter(f => f.offsetParent).map(f => [f.dataset.fila, f]));
  const antes = new Map([...leer()].map(([clave, fila]) => [clave, fila.getBoundingClientRect()]));
  pintar();
  if (quieto.matches || !antes.size) return;
  const ahora = leer(), dura = ms('--rows-flash-dur', 1200);
  if (![...ahora.keys()].some(clave => antes.has(clave))) return; // es otra pantalla
  const seVe = caja => caja.bottom > 0 && caja.top < innerHeight;
  for (const [clave, fila] of ahora) {
    const vieja = antes.get(clave), caja = fila.getBoundingClientRect();
    if (!vieja) nacidas.set(clave, performance.now());
    const edad = performance.now() - (nacidas.get(clave) ?? -Infinity);
    if (edad < dura) {
      fila.style.setProperty('--fila-edad', `${-Math.round(edad)}ms`);
      fila.setAttribute('data-new', '');
      setTimeout(() => { fila.removeAttribute('data-new'); fila.style.removeProperty('--fila-edad'); }, dura - edad);
    } else nacidas.delete(clave);
    if (!vieja) continue;
    const dx = vieja.left - caja.left, dy = vieja.top - caja.top;
    if (Math.abs(dx) + Math.abs(dy) < 0.5 || !(seVe(caja) || seVe(vieja))) continue;
    fila.style.translate = `${dx}px ${dy}px`;
    void fila.offsetWidth;
    fila.classList.add('is-moving');
    fila.style.translate = '';
    setTimeout(() => fila.classList.remove('is-moving'), ms('--tsort-dur', 300) + 40);
  }
}
// La que se borra se apaga antes; el hueco lo cierra el repintado siguiente.
export function salir(fila) {
  if (!fila || quieto.matches) return Promise.resolve();
  fila.classList.add('is-leaving');
  return new Promise(sigue => setTimeout(sigue, ms('--rows-exit', 150)));
}

// Las pantallas se repintan enteras: esto vuelve a enganchar lo que aparece y anima lo que cambia.
export function mirar(raiz = document.body) {
  const repasar = () => {
    if (raiz.matches('[data-barra]')) colocar(raiz);
    for (const barra of raiz.querySelectorAll('[data-barra]')) colocar(barra);
    for (const el of raiz.querySelectorAll('[data-cifra]')) mirarCifra(el);
  };
  let pedido = false;
  const pedir = () => { if (!pedido) { pedido = true; queueMicrotask(() => { pedido = false; repasar(); }); } };
  new MutationObserver(pedir).observe(raiz, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-selected', 'aria-pressed', 'aria-current', 'hidden'] });
  raiz.addEventListener('change', pedir);
  repasar();
}
