// Mira la ficha y la página del portfolio en local: node scripts/ver-portfolio.mjs <carpeta> [origen]
import { chromium } from 'playwright-core';
import path from 'node:path';
const [, , dir, origen = 'http://127.0.0.1:8010'] = process.argv;
const nav = await chromium.launch({ channel: 'msedge' });
await Promise.all([[1440, 900], [390, 844]].flatMap(([width, height]) => [
  (async () => {
    const p = await nav.newPage({ viewport: { width, height } }); const malos = [];
    p.on('response', (r) => { if (r.status() >= 400 && r.url().includes('caudal')) malos.push(`${r.status()} ${r.url()}`); });
    await p.goto(origen, { waitUntil: 'load' }); const f = p.locator('#caudal');
    await f.evaluate((e) => { for (const x of e.querySelectorAll('img')) x.loading = 'eager'; });
    const alto = {}; for (const id of ['pera', 'cuadro', 'caudal']) alto[id] = await p.locator(`#${id}`).evaluate((e) => e.offsetHeight);
    const n = Math.ceil(alto.caudal / height); for (let i = 0; i <= n; i++) { await f.evaluate((e, y) => scrollTo({ top: e.getBoundingClientRect().top + scrollY + y, behavior: 'instant' }), i * height); await p.waitForTimeout(250); }
    await p.waitForTimeout(900);
    await f.screenshot({ path: path.join(dir, `ficha-${width}.png`) });
    console.log(width, 'altos', alto, 'desborda', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), malos);
  })(),
  (async () => {
    const p = await nav.newPage({ viewport: { width, height } }); const malos = [];
    p.on('console', (m) => m.type() === 'error' && malos.push(m.text().slice(0, 200))); p.on('pageerror', (e) => malos.push(e.message)); p.on('response', (r) => r.status() >= 400 && malos.push(`${r.status()} ${r.url()}`));
    await p.goto(`${origen}/proyecto/caudal/`, { waitUntil: 'load' }); await p.waitForTimeout(1500);
    await p.screenshot({ path: path.join(dir, `pag-${width}-1.png`) });
    await p.evaluate(() => { const s = document.querySelector('.pianola'); scrollTo({ top: s.offsetTop + (s.offsetHeight - innerHeight) * 0.7, behavior: 'instant' }); }); await p.waitForTimeout(400);
    await p.screenshot({ path: path.join(dir, `pag-${width}-2.png`) });
    await p.evaluate(() => { for (const x of document.images) x.loading = 'eager'; document.querySelector('.pianola').style.height = '100vh'; }); await p.waitForTimeout(700);
    await p.screenshot({ path: path.join(dir, `pag-${width}-t.png`), fullPage: true });
    console.log(width, 'página: desborda', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), malos);
  })(),
]));
await nav.close();
