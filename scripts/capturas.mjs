// Capturas del portfolio, siempre desde la demo inventada. Necesita «npm run web».
import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const M = fileURLToPath(new URL('../../portfolio/proyecto/caudal/media/', import.meta.url));
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'cau-'));
const nav = await chromium.launch({ channel: 'msedge' });
const abrir = async (w, h, dpr) => { const p = await nav.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr }); await p.goto('http://localhost:4620/demo.html'); await p.waitForTimeout(1500); return p; };
const guardar = async (p, n, ancho, o = {}) => { const f = path.join(T, `${n}.png`); await p.screenshot({ path: f, ...o }); const s = path.join(M, `${n}${o.jpg ? '.jpg' : '.webp'}`); const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', f, '-vf', `scale=${ancho}:-2:flags=lanczos`, ...(o.jpg ? ['-q:v', '3'] : ['-quality', '86']), s]); if (r.status) throw new Error(String(r.stderr)); };
await Promise.all([
  (async () => { const p = await abrir(1296, 810, 2); await guardar(p, 'ahora', 2160); const b = await p.locator('.pianola').first().boundingBox(); await guardar(p, 'pianola', 2400, { clip: { x: b.x, y: b.y - 2, width: b.width, height: 100 } }); await p.click('.vistas [data-vista=proyectos]'); await p.waitForTimeout(300); await guardar(p, 'proyectos', 2160); })(),
  (async () => { const p = await abrir(1120, 700, 2); await p.click('.vistas [data-vista=registro]'); await p.waitForTimeout(500); await guardar(p, 'registro', 1600); await p.click('.vistas [data-vista=proyectos]'); await p.locator('#cajas .entrar').first().click(); await p.waitForTimeout(500); await guardar(p, 'ficha', 1600); })(),
  (async () => { const p = await abrir(1120, 700, 2); await p.click('.vistas [data-vista=proyectos]'); await p.click('.mas'); await p.fill('#nuevo-nombre', 'tienda-de-te'); await p.waitForTimeout(300); await guardar(p, 'nuevo', 1600); })(),
  (async () => { const p = await abrir(1296, 810, 2); const a = await p.locator('.limite').nth(0).boundingBox(); const c = await p.locator('.limite').nth(1).boundingBox(); await guardar(p, 'limites', 1460, { clip: { x: a.x - 24, y: a.y - 44, width: c.x + c.width - a.x + 48, height: 190 } }); })(),
  (async () => { const p = await abrir(390, 844, 3); await guardar(p, 'movil', 1170); })(),
  (async () => { const p = await abrir(1200, 630, 1); await guardar(p, 'og', 1200, { jpg: true }); })(),
]);
await nav.close(); fs.rmSync(T, { recursive: true });
