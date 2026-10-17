# Changelog — TaskMap

Formato: una entrada por fase. Las decisiones no cubiertas por el plan se marcan con **Decisión:**.

## Fase 0 — Esqueleto y diagnóstico
- Estructura de carpetas, `index.html` con scripts clásicos, router por hash, tema claro/oscuro/sistema, `diagnostico.html`.
- Vendor: cytoscape 3.34.4, dagre 0.8.5, cytoscape-dagre 4.0.1 (el minificado se copia como `vendor/cytoscape-dagre.js`).
- Tests: `npm test` (`node --test tests/*.test.js`; Node 24 no admite un directorio como argumento). `tests/html.test.js` valida que cada `<script>` existe, que todo `src/**/*.js` está cargado, sintaxis y ausencia de APIs prohibidas en file://.
- **Decisión:** `tools/smoke.js` abre la app en Chrome headless (DevTools Protocol, perfil temporal) para detectar errores de consola sin servidor.
- **Decisión:** la carpeta raíz del proyecto es la carpeta actual (no se crea una subcarpeta `taskmap/`).

## Fase 1 — Datos
- `model.js` (fábricas, validación, IDs `prefijo_uuid`), `migrations.js` (esquema 1, paso 0→1 para volcados sin versión), `db.js` (IndexedDB `taskmap_db`), `store.js` (pub/sub + persistencia por registro), `backup.js`.
- Archivo de datos vinculado: asistente de primer arranque (crear / elegir existente para restaurar / vincular carpeta / ahora no), handle guardado en IndexedDB, botón «Reconectar archivo de datos», escritura con debounce 3 s y al ocultar la pestaña, indicador ✔/⚠/⏳, oferta de carga si el archivo es más reciente o IndexedDB está vacía.
- Exportar/importar JSON con validación y vista previa. Ajustes → General y Copias de seguridad.
- **Decisión:** almacén extra `meta` en IndexedDB (handle del archivo, `updatedAt`, aviso descartado).
- **Decisión:** las copias rotativas por carpeta (`taskmap-AAAA-MM-DD.json`, últimas 14) se implementan ya aquí porque comparten el código de escritura.
- **Decisión:** campos añadidos al modelo de tarea: `pinned` (4.4), `myDay` (fecha en la que se añadió a «Mi día») y `reviewDate` en bloqueos (decisión 9).
- **Decisión:** disponibilidad por defecto: L–V 18–21, sáb 10–13 y 17–20, dom 10–13 (editable).
- Autoprueba de integración `?selftest` (`src/dev/selftest.js`) con base de datos aparte `taskmap_selftest_db`.

## Fase 2 — Listas y tareas (CRUD)
- Barra lateral con vistas y listas (color, icono, prioridad, nº pendientes, reordenables arrastrando). Modal de lista (crear/editar/borrar con deshacer).
- Vista de lista con pestañas Tareas | Mapa, alta rápida (`core/quickadd.js`: `!N`, `@hoy/@mañana/@viernes/@30/10/@+3`, `@18:00`, `~45m/~1h30m`, `#etiqueta`), agrupar por estado, mostrar completadas.
- Panel de detalle: todos los campos, deadline con hora opcional, descripción en Markdown ligero (seguro), checklist, Mi día, fijar, borrar con deshacer. Vistas Mi día, Siguiente (provisional) y Buscar.
- **Decisión:** `@lunes`…`@domingo` = próxima aparición incluyendo hoy; `@05/01` ya pasado → año siguiente.
- **Decisión:** preferencias de interfaz (agrupar, mostrar completadas, última lista) en `localStorage` `taskmap_ui`; no forman parte de los datos.

## Fase 3 — Motor de prioridades
- `core/priority.js`: pesos `(11−p)/10`, modelos multiplicativo con exponentes (por defecto α=1, β=0.7), aditivo y lexicográfico; urgencia por deadline con horas libres reales; antigüedad; herencia λ por dependencias; fijadas arriba; desglose «¿por qué está aquí?» (tooltip de la puntuación).
- `core/availability.js` adelantado a esta fase porque la urgencia lo necesita (`freeSlots`, `freeMinutesBetween`, franjas).
- Vistas ordenadas por puntuación efectiva; «Siguiente» = top N ejecutable global. Tests de los casos A–D y de los modificadores.
- **Decisión:** sin disponibilidad definida, la urgencia usa horas de calendario (H = 7 días).
- **Decisión:** la estimación usada en la urgencia es lo que queda (`estimateMin − spentMin`); sin estimación se toman 25 min (ajustable `planner.defaultEstimateMin`).
- **Decisión:** la caché de puntuaciones se invalida con cada cambio y cada 5 min.

## Fase 4 — Dependencias y bloqueos
- `core/graph.js`: ciclo al crear dependencia (con la ruta del ciclo), orden topológico (Kahn), ciclos existentes, estado bloqueado y motivos, ruta crítica.
- Panel de detalle: dependencias con buscador entre listas (las que crearían ciclo aparecen desactivadas), «Bloquea a», bloqueos externos con fecha de inicio y de revisión. «Mi día» muestra «Revisar bloqueo» cuando llega la fecha.
- Herencia de prioridad λ activa (ya en `priority.js`); las tareas bloqueadas se muestran atenuadas con 🔒 y no aparecen en «Siguiente».
- **Decisión:** una dependencia cancelada cuenta como resuelta (no bloquea).

## Fase 5 — Mapa por lista
- `ui/graphView.js`: Cytoscape + dagre (izquierda→derecha). Nodos = tareas (tamaño ∝ puntuación, borde según estado: continuo/doble/discontinuo/punteado, atenuado si bloqueada, título tachado con U+0336 si hecha), aristas prerequisito → dependiente, rombos rojos = bloqueos, nodos fantasma discontinuos con el color de la otra lista.
- Zoom, pan, clic abre el detalle, filtro por estado, resaltar ruta crítica (con duración), ajustar y reordenar. Se conserva el zoom/pan entre re-renderizados.
- **Decisión:** crear dependencias arrastrando entre nodos (opcional) no se implementa; se hace desde el panel de detalle.

## Fase 6 — Mapa global
- Vista `#/map`: todas las listas, color de nodo = color de su lista, agrupación opcional por lista (compound nodes), leyenda, filtros por lista y por estado, dependencias entre listas como aristas normales, ruta crítica global.
- Con más de 500 tareas, el filtro por defecto pasa a «Pendientes» (rendimiento, §8).
- **Decisión:** filtros del mapa guardados como preferencias de interfaz (`taskmap_ui`).

