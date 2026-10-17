# TaskMap — convenciones
- La app se abre con DOBLE CLIC en index.html (file://) en Chrome. Nunca requerir servidor.
- JS vanilla en scripts CLÁSICOS. Prohibido type="module", import/export, fetch de archivos locales,
  Web/Service Workers y CDN. Cada archivo registra su API en window.TaskMap.<módulo> (patrón en PLAN 2.1).
- Al añadir un archivo .js, añadir su <script> en index.html respetando el orden de dependencias.
- Sin frameworks ni bundler. Librerías de terceros en vendor/.
- src/core/ es lógica pura: nada de DOM, nada de IndexedDB. Todo lo de core lleva tests.
- Ejecutar tests: `npm test` (node --test, CommonJS vía module.exports).
- Probar cada cambio abriendo index.html directamente y revisando la consola de Chrome.
- Prefijo taskmap_ en todo nombre de almacenamiento (IndexedDB, localStorage).
- Escala de prioridad: 1 = máxima, 10 = mínima. Nunca invertirla.
- IDs con prefijo (lst_, tsk_, blk_) generados con crypto.randomUUID().
- Fechas en ISO 8601, zona horaria local del navegador.
- Cualquier cambio de esquema → nueva migración y subir schemaVersion.
- Textos de la UI en español.
- Al cerrar una fase: tests en verde, actualizar CHANGELOG.md y marcar la fase en PLAN_TaskMap.md.
