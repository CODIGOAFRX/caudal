# Caudal

Lee `README.md` para saber de dónde sale cada dato y `DESIGN.md` para el aspecto. Textos y comentarios en español de España.

- `src/nucleo/`: sin dependencias, sólo Node. `src/escritorio/`: Electron, con el núcleo en otro proceso. `ui/`: sin frameworks y compartida con la demo.
- Tras tocar `ui/`: `npm run web` y `node scripts/auditar.mjs`. Para el portfolio: `node scripts/publicar-demo.mjs` y `node scripts/capturas.mjs`.
- Al portfolio sólo van datos de `ui/demo.js`, nunca los reales.
- Desde Git Bash, `/usage` se convierte en una ruta y gasta una consulta: usa PowerShell o `spawn`.
