# Caudal

Aplicación de escritorio para Windows que reúne lo que queda en las suscripciones de Claude, Codex (ChatGPT) y Antigravity (Gemini), reparte cada token por proyecto y enseña en directo qué hace cada agente.

![Pantalla principal de Caudal con datos inventados](docs/ahora.webp)

- **[Descargar para Windows](https://github.com/CODIGOAFRX/caudal/releases/latest/download/Instalar-Caudal.exe)** (108 MB). No está firmado, así que Windows avisará de que el editor es desconocido. Necesita tener instalados y con la sesión abierta los clientes que quieras medir.
- Página y demo con datos inventados: https://www.pedrogomez.dev/proyecto/caudal/
- Con el código y Node 24: `npm install`, `npm start` abre la aplicación, `npm run web` la enseña en http://localhost:4620, `npm test` pasa las pruebas y `npm run empaquetar` crea `dist/Instalar-Caudal.exe`.

## De dónde salen los datos

| | Límites | Tokens y actividad |
|---|---|---|
| Claude | `claude -p /usage` (no gasta) | `~/.claude/projects/**/*.jsonl` y `~/.claude/sessions` |
| Codex | `codex app-server`, `account/rateLimits/read` | `~/.codex/sessions/**`, también los `.jsonl.zst` |
| Antigravity | `agy usage --json` | `~/.gemini/antigravity*/conversations/*.db` |
| CaseFlow | los de Claude y Codex | `%LOCALAPPDATA%/dev.pedrogomez.caseflow/caseflow.db` |

La consola de Claude tiene su propia sesión, distinta de la de la aplicación de escritorio, y caduca a plazo fijo. Cuando pasa, Caudal lo dice y ofrece «Iniciar sesión», que abre `claude auth login`.

De CaseFlow se leen sólo los casos de Sol (ChatGPT) y Sonnet (Claude), que no dejan registro en sus programas. Los tokens de Helium salen de Antigravity, que abre una conversación por caso: Caudal junta las de cada jornada en una. Los tres salen en «Ahora» mientras trabajan, con una tarjeta cada uno.

Caudal no lee ni guarda claves. Del archivo de credenciales de Claude sólo coge el nombre del plan. El histórico propio está en `~/.caudal/caudal.db`; si se borra, se reconstruye con lo que los clientes conserven.

## Proyectos nuevos

La primera caja de «Proyectos» crea la carpeta, le pone las skills y abre un chat de la IA elegida. Las skills salen de `.claude/skills` y `.agents/skills` de la carpeta donde viven los proyectos y se copian a `.claude/skills` (Claude) o `.agents/skills` (Codex y Antigravity). Con Claude se copian también los subagentes y `settings.json`; los permisos de `settings.local.json`, no. Se copian porque, si el proyecto tiene su propio Git, ninguna IA mira más arriba.

Claude y Codex se abren en su aplicación con `claude://code/new` y `codex://new`, o en la consola. Antigravity, en la consola.

## Cómo se cuenta

- Cada respuesta se suma una vez, por su identificador.
- «Con caché» incluye el contexto releído; «sin caché», entrada nueva, escritura en caché y salida.
- El proyecto se deduce: manda el último archivo escrito y, si no, la carpeta de trabajo o las rutas de las órdenes. Lo anterior al primer indicio se asigna al primer proyecto que aparezca en la sesión.

## Límites conocidos

- Sólo Windows. Probado en Windows 11.
- El uso en las webs de los servicios cuenta en los límites, pero no aparece por proyecto.
- CaseFlow guarda un total por caso, sin desglose: esos tokens cuentan enteros como entrada nueva, también en «sin caché». El modelo sólo se sabe de los casos que Caudal ve en marcha. Los tokens de Sonnet suben al acabar cada caso; los de Sol, con cada respuesta.
- El formato de Antigravity no está documentado y `/usage` de Claude es texto: un cambio de versión puede obligar a ajustar `src/nucleo/fuentes/antigravity.js` o `src/nucleo/limites.js`.

## Licencia

MIT. La letra Cascadia Code se distribuye con su licencia OFL, en `ui/fuentes/`. Claude, Codex, ChatGPT, Gemini y Antigravity son marcas de sus dueños; Caudal es un proyecto independiente.
