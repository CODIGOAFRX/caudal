// Arranca la aplicación (o un ejecutable: node scripts/probar-escritorio.mjs dist/Caudal.exe), comprueba que responde y la captura.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const exe = process.argv[2] || null; const salida = process.argv[3] ?? 'escritorio.png';
const p = spawn(exe ?? 'node_modules/electron/dist/electron.exe', [...(exe ? [] : ['.']), '--remote-debugging-port=9347'], { stdio: ['ignore', 'inherit', 'inherit'] });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let url;
for (let i = 0; i < 80 && !url; i++) { await espera(500); try { url = (await (await fetch('http://127.0.0.1:9347/json')).json()).find((x) => x.type === 'page')?.webSocketDebuggerUrl; } catch { /* aún no */ } }
if (!url) { console.log('No ha arrancado'); p.kill(); process.exit(1); }
const ws = new WebSocket(url); await new Promise((r) => { ws.onopen = r; });
let n = 0; const cola = new Map(); const errores = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) cola.get(d.id)?.(d.result); else if (d.method === 'Runtime.exceptionThrown' || d.method === 'Log.entryAdded') errores.push(JSON.stringify(d.params).slice(0, 400)); };
const cdp = (method, params = {}) => new Promise((r) => { const id = ++n; cola.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => (await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
await cdp('Runtime.enable'); await cdp('Log.enable');
for (let i = 0; i < 60; i++) { if (await ev("document.querySelectorAll('.bloques').length > 5 && !/Leyendo/.test(document.querySelector('#resumen').textContent)")) break; await espera(500); }
console.log(await ev("document.querySelector('#resumen').textContent + ' | ' + document.querySelector('#pie').textContent + ' | node: ' + typeof require + ' | puente: ' + Object.keys(window.caudal).length"));
console.log('orden prohibida:', await ev("window.caudal.abrir('../..','carpeta').then(()=>'mal',e=>e.message)"));
fs.writeFileSync(salida, Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
console.log('errores:', errores);
await Promise.race([cdp('Browser.close'), espera(1500)]); await espera(500); p.kill(); process.exit(0);
