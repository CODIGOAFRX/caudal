// Contraste, nombres accesibles y tamaños de pulsación en las cuatro vistas de la demo, en escritorio y móvil.
// Uso: node scripts/auditar.mjs (con «npm run web» en marcha).
import { chromium } from 'playwright-core';
const nav = await chromium.launch({ channel: 'msedge' });
const revisar = () => {
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const rgb = (s) => (s.match(/[\d.]+/g) ?? [0, 0, 0, 0]).map(Number);
  const fondo = (e) => { const capas = []; for (let n = e; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); const a = c[3] ?? 1; if (a > 0) capas.push([c, a]); if (a === 1) break; } return capas.reverse().reduce((b, [c, a]) => b.map((x, i) => x * (1 - a) + c[i] * a), [14, 15, 18]); };
  const malos = [];
  for (const e of document.querySelectorAll('body *')) {
    if (!e.checkVisibility() || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    let op = 1; for (let n = e; n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
    if (op < 0.1) continue;
    const s = getComputedStyle(e); const f = fondo(e); const t = rgb(e.closest('svg') ? s.fill : s.color).slice(0, 3).map((x, i) => x * op + f[i] * (1 - op));
    const [a, b] = [lum(t), lum(f)].sort((x, y) => y - x); const r = (a + 0.05) / (b + 0.05);
    if (r < 4.5) malos.push(`contraste ${r.toFixed(2)}: ${e.textContent.trim().slice(0, 30)}`);
  }
  for (const b of document.querySelectorAll('button, select, input, textarea')) {
    if (!b.checkVisibility()) continue;
    if (!(b.textContent.trim() || b.getAttribute('aria-label') || b.labels?.length)) malos.push(`sin nombre: ${b.outerHTML.slice(0, 60)}`);
    const r = (b.matches('[type=checkbox], [type=radio]') ? b.closest('label') : b).getBoundingClientRect(); if (r.height < 24 && !b.closest('p, th, .agente-linea')) malos.push(`pequeño ${Math.round(r.height)}px: ${b.textContent.trim().slice(0, 20) || b.id}`);
  }
  const m = document.querySelector('#contenido'); if (m.scrollWidth > m.clientWidth + 1) malos.push(`desborda ${m.scrollWidth}/${m.clientWidth}`);
  for (const t of document.querySelectorAll('.tabla')) if (t.checkVisibility() && t.scrollWidth > t.clientWidth + 1) malos.push(`tabla con desplazamiento ${t.scrollWidth}/${t.clientWidth}`);
  return [...new Set(malos)];
};
await Promise.all([[1440, 900], [390, 844]].flatMap(([width, height]) => ['', '?peor', '?vacio'].map(async (q) => {
  const p = await nav.newPage({ viewport: { width, height } }); const fallos = [];
  p.on('pageerror', (e) => fallos.push(`error: ${e.message}`));
  await p.goto(`http://localhost:4620/demo.html${q}`); await p.waitForTimeout(700);
  for (const v of ['ahora', 'proyectos', 'registro', 'ficha', 'nuevo']) {
    if (v === 'ficha') { await p.click('.vistas [data-vista=proyectos]'); if (!await p.locator('#cajas .entrar').count()) continue; await p.locator('#cajas .entrar').first().click(); } else if (v === 'nuevo') { await p.click('.vistas [data-vista=proyectos]'); await p.click('.mas'); await p.fill('#nuevo-nombre', 'mi-tienda'); if (await p.locator('summary').first().isVisible()) await p.locator('#nuevo-skills summary').click(); } else await p.click(`.vistas [data-vista=${v}]`);
    await p.waitForTimeout(400);
    for (const m of await p.evaluate(revisar)) fallos.push(`${v}: ${m}`);
  }
  console.log(`${width}${q || ' normal'}:`, fallos.length ? fallos : 'bien');
})));
await nav.close();
