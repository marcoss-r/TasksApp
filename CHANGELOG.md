# Changelog — TaskMap

Formato: una entrada por fase. Las decisiones no cubiertas por el plan se marcan con **Decisión:**.

## Fase 0 — Esqueleto y diagnóstico
- Estructura de carpetas, `index.html` con scripts clásicos, router por hash, tema claro/oscuro/sistema, `diagnostico.html`.
- Vendor: cytoscape 3.34.4, dagre 0.8.5, cytoscape-dagre 4.0.1 (el minificado se copia como `vendor/cytoscape-dagre.js`).
- Tests: `npm test` (`node --test tests/*.test.js`; Node 24 no admite un directorio como argumento). `tests/html.test.js` valida que cada `<script>` existe, que todo `src/**/*.js` está cargado, sintaxis y ausencia de APIs prohibidas en file://.
- **Decisión:** `tools/smoke.js` abre la app en Chrome headless (DevTools Protocol, perfil temporal) para detectar errores de consola sin servidor.
- **Decisión:** la carpeta raíz del proyecto es la carpeta actual (no se crea una subcarpeta `taskmap/`).

