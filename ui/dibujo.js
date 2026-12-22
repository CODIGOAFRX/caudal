// Dibujo con bloques: el logotipo y la pianola de cada agente.
export const CARRILES = ['piensa', 'lee', 'escribe', 'ejecuta', 'navega', 'delega'];
export const COLOR = { claude: '#d97757', codex: '#35a47c', antigravity: '#4285f4' };
const TRAMO = 10e3; // cada columna son diez segundos
const PASO = 9;
const ALTO = 16;

const reducido = matchMedia('(prefers-reduced-motion: reduce)');
let pausado = localStorage.getItem('quieto') === '1';
export const quieto = () => pausado || reducido.matches;
export const pausar = (v) => { pausado = v; localStorage.setItem('quieto', v ? '1' : '0'); };

// Tres corrientes que se juntan en una. Ondulan sólo cuando hay alguien trabajando.
export function logo(lienzo, t, vivo) {
  const c = lienzo.getContext('2d');
  c.clearRect(0, 0, 72, 60);
  const col = Object.values(COLOR);
  const f = vivo && !quieto() ? t / 420 : 0;
  for (let x = 0; x < 12; x++) {
    const junta = Math.min(1, x / 8);
    for (let k = 0; k < 3; k++) {
      const y = 1 + k * 3.4 * (1 - junta) + junta * (3 + k) + Math.sin(x * 0.8 + k * 0.6 - f) * 0.7;
      c.fillStyle = col[k];
      c.fillRect(x * 6, Math.round(y * 2) * 3 + 6, 6, junta > 0.8 ? 6 : 9);
    }
  }
}

export function pianola(lienzo, { acciones, servicio, tipo, hasta, vivo }, t) {
  const an = lienzo.clientWidth;
  if (!an) return;
  const dpr = devicePixelRatio || 1;
  const al = ALTO * CARRILES.length;
  if (lienzo.width !== Math.round(an * dpr)) { lienzo.width = Math.round(an * dpr); lienzo.height = Math.round(al * dpr); }
  const c = lienzo.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, an, al);
  const n = Math.floor(an / PASO);
  const fin = Math.floor(hasta / TRAMO);
  const cuenta = new Map();
  let ultima = 0;
  for (const [ts, k] of acciones) {
    const x = n - 1 - (fin - Math.floor(ts / TRAMO));
    const y = CARRILES.indexOf(k);
    if (x < 0 || x >= n || y < 0) continue;
    cuenta.set(y * 10000 + x, (cuenta.get(y * 10000 + x) ?? 0) + 1);
    ultima = Math.max(ultima, ts);
  }
  const margen = an - n * PASO;
  c.fillStyle = '#1c1f25';
  for (let y = 0; y < CARRILES.length; y++) for (let x = 0; x < n; x++) c.fillRect(margen + x * PASO + 2, y * ALTO + 6, 3, 3);
  c.fillStyle = COLOR[servicio];
  for (const [k, v] of cuenta) {
    c.globalAlpha = v > 3 ? 1 : v > 1 ? 0.82 : 0.6;
    c.fillRect(margen + (k % 10000) * PASO, Math.floor(k / 10000) * ALTO + 2, 7, 12);
  }
  // La cabeza lectora late en el carril de lo que está haciendo ahora.
  const y = CARRILES.indexOf(tipo);
  if (vivo && y >= 0) {
    c.globalAlpha = quieto() ? 1 : 0.55 + 0.45 * Math.sin(t / 260);
    c.fillStyle = '#e8e9ec';
    c.fillRect(margen + (n - 1) * PASO, y * ALTO + 2, 7, 12);
  }
  c.globalAlpha = 1;
}
export const minutosVisibles = (an) => Math.round((Math.floor(an / PASO) * TRAMO) / 60e3);
export const GIRO = '⣷⣯⣟⡿⢿⣻⣽⣾';
