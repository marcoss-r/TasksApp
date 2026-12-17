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

## Fase 7 — Disponibilidad y planificador
- `core/planner.js`: greedy cronológico. Pomodoro, Pomodoro largo 52/17, Time-blocking, Eat the frog y Flowtime; dependencias resueltas dentro del plan (orden topológico implícito), bloqueadas excluidas, `splittable` (una no divisible solo entra en un hueco donde cabe entera), cuotas mínimas (máx. de minutos y %) repartidas a lo largo del horizonte y dentro de sus `timeWindows`, topes diarios (mín. de minutos y %), reparto proporcional con aviso si no caben, cesión de cuota sin tareas ejecutables, comprobación EDF de deadlines con propuesta de qué desplazar, «no ha cabido» con motivo, «Siguiente tarea ahora».
- Vista Planificador: editor de disponibilidad (plantilla semanal + excepciones), método y parámetros, horizonte hoy/7 días, línea temporal editable (cambiar tarea, fijar, quitar, arrastrar un bloque sobre otro para intercambiar), «Replanificar el resto», «Aplicar propuesta (priorizar deadlines)». «Mi día» muestra el plan de hoy.
- Formulario de lista: cuotas con equivalencia en vivo («20 % ≈ 3 h 12 min esta semana»), aviso si los mínimos superan el 100 % o el tiempo libre, franjas preferidas.
- **Decisión:** se guarda un único plan vigente (`pln_current`) que cubre todo el horizonte, en lugar de una `PlanSession` por día; cada bloque lleva su `date`.
- **Decisión:** `maxPercentOfFree` se interpreta sobre el tiempo libre de cada día; el mínimo por % sobre los próximos 7 días; para horizonte «hoy» la cuota semanal se prorratea por tiempo libre.
- **Decisión:** una lista va «en déficit» si se retrasa medio bloque respecto a un reparto uniforme o si ya no le queda ventana; así el ocio no ocupa siempre el primer bloque. Fuera de sus franjas preferidas, la puntuación de la lista se multiplica por 0,5.
- **Decisión:** arrastrar bloques = intercambiar tareas entre bloques de foco (los horarios los fija el método); los bloques editados quedan fijados.

## Fase 8 — Temporizador
- `ui/timer.js`: foco/descanso con cuenta atrás calculada con `Date.now()` (no con ticks) + `setTimeout` al fin exacto; Flowtime cuenta hacia arriba y propone descanso ≈ 1/5. Pausa, reanudar, terminar antes, descartar. Sobrevive a recargas (`localStorage` `taskmap_timer`) y avisa si el bloque terminó con la app cerrada.
- Al terminar: pitido con Web Audio (el `AudioContext` se crea en el clic de inicio para poder sonar en segundo plano), notificación del sistema (permiso pedido al primer inicio), aviso destacado en la app y título «⏰ ¡Tiempo!».
- Cierre del bloque: «✓ Terminada» / «Continuar en el siguiente» / «Registrar y parar»; suma a `spentMin`; si supera la estimación, avisa y ofrece reestimar. Descansos corto/largo según el método.
- Inicio desde el detalle de tarea (sección Tiempo con barra estimado/real), desde un bloque del plan (▶) o desde «Siguiente tarea ahora». Mini temporizador en la barra superior.
- **Esquema 2**: `task.timeLog` (`{date, minutes, at}`) para estadísticas por semana; migración 1 → 2.

## Fase 9 — Laboratorio de prioridades
- Ajustes → Laboratorio: selector de modelo, deslizadores (α, β, peso aditivo, k, H, λ, antigüedad por día y tope), tabla A–D con el orden resultante, ranking real (top 25) con cambio de puesto respecto a la fórmula guardada y desglose por fila. Guardar / descartar / valores por defecto.
- **Decisión:** el borrador del laboratorio no se aplica hasta pulsar «Guardar».

## Fase 10 — Pulido
- Atajos (`utils/keyboard.js`): N nueva tarea, / buscar, G mapa global, P planificador, Esc cierra panel / limpia la búsqueda (ignorados al escribir o con un modal abierto).
- Búsqueda global (título, descripción, etiquetas y checklist; sin acentos). Datos de demostración incrustados (`data/demo.js`, 4 listas y 16 tareas con dependencias entre listas, bloqueos, cuotas y franjas), accesibles desde Ajustes y desde «Mi día» vacío.
- Estadísticas (`core/stats.js` + vista): tiempo por lista y por día de la semana (navegable), estimado vs. real por lista y mayores desviaciones.
- Accesibilidad: enlace «Saltar al contenido», `aria-label` en controles de icono, foco atrapado en modales y restaurado al cerrar, filas de tarea navegables con teclado, el estado nunca solo por color (chips con texto, bordes y formas en los mapas).
- Copias rotativas diarias: ya disponibles desde la fase 1 (vincular carpeta).
- Rendimiento medido en Chrome headless: lista de 2 000 tareas ≈ 165 ms por render completo.

## Tiempo de tarea: estimado, dedicado y restante
- Nueva sección «Tiempo» en el detalle (justo tras los campos principales): **Estimado** (editable, admite `45`, `45m`, `1h`, `1h30m`), **Dedicado** (suma automática de los pomodoros + tiempo añadido a mano) y **Restante** = estimado − dedicado.
- Añadir tiempo a mano: campo libre (`20`, `1h`, `-10` para corregir a la baja, nunca por debajo de 0), botones +5/+15/+25 y «Deshacer». Cada entrada del registro lleva `source: 'timer' | 'manual'` y cuenta en las estadísticas.
- Las filas muestran «⏱ dedicado / estimado · quedan X» (o «+X» en aviso si se excede).
- El tiempo restante tiene una única definición (`model.remainingMin`), que usan el planificador, la urgencia por deadline y «Siguiente tarea ahora». Sin estimación se toma `defaultEstimateMin` (25 min); una tarea excedida no se planifica hasta reestimarla.
- **Decisión:** se elimina el campo editable «Registrado (min)»; las correcciones se hacen con tiempo negativo para que el registro diario siga cuadrando.

## Eventos (compromisos con fecha y hora fijas)
- **Esquema 3**: una tarea puede ser `kind: 'event'` con `eventStart`/`eventEnd` (`YYYY-MM-DDTHH:MM`); migración 2 → 3. Se crean con «📅 Nuevo evento» (vista de lista y Mi día) o con «Convertir en evento» desde el detalle (y al revés).
- El planificador no pone nada encima de un evento (resta su hueco del tiempo libre), lo muestra en la línea temporal y avisa si dos eventos se solapan. Lo que depende de un evento se programa después de que termine.
- Preparación: las tareas de las que depende un evento (también las indirectas) heredan como fecha límite el inicio del evento (`model.effectiveDeadlines`): suben de urgencia, el desglose dice «Debe estar lista antes del evento…» y el planificador avisa si no llegan a tiempo.
- Un evento no puntúa en «Siguiente», no se cronometra ni consume tiempo restante; cuando pasa su hora de fin cuenta como terminado. En las filas: «📅 Evento · vie 23 oct 10:00–11:30» y «⚠ preparación pendiente». En el mapa: hexágono con fecha. «Mi día» muestra los eventos de hoy.
- Aviso antes de cada evento (Ajustes → General, 15 min por defecto): notificación, sonido y aviso en la app. Solo funciona con TaskMap abierto.
- «Siguiente tarea ahora» cuenta el tiempo disponible solo hasta el próximo evento.
- **Decisión:** los eventos no consumen la cuota de su lista ni cuentan en las estadísticas de tiempo; no hay eventos recurrentes (fase opcional).

## Eventos sin prioridad y sin solapes
- **Esquema 4**: los eventos tienen `priority: null` (migración 3 → 4). Se muestran como «P –» en las filas y con la prioridad desactivada («–») en el detalle. Al convertir un evento en tarea recupera P5.
- Los eventos ya no puntúan ni aparecen en el laboratorio. Su preparación no hereda prioridad del evento: sube por urgencia, porque su fecha límite es el inicio del evento.
- Los eventos no pueden coincidir: crear, mover o convertir en evento algo que se solapa con otro evento pendiente se rechaza indicando con cuál choca (`model.eventConflicts`). Que uno empiece justo cuando acaba otro está permitido.

## Fase 11 — Simplificación
- **Fuera**: disponibilidad (franjas libres), planificador y planes, cuotas y franjas horarias por lista, eventos con hora fija (y sus avisos), energía y «se puede repartir en varias sesiones». Se borran `core/availability.js`, `core/planner.js`, `ui/availabilityEditor.js`, `ui/plannerView.js` y sus tests; la ruta `#/planner` y el atajo `P` desaparecen.
- **Se mantiene**: puntuación de prioridad (base × urgencia × antigüedad, herencia por dependencias, laboratorio), tiempo estimado / dedicado / restante, pomodoro, dependencias, mapas, bloqueos, checklist, Mi día, Siguiente, estadísticas y copias de seguridad.
- La urgencia por fecha límite usa ahora horas de calendario: margen = tiempo hasta la fecha − tiempo restante, dentro del horizonte H (7 días por defecto). Sin estimación, el restante se muestra como «—» y no se supone ningún valor.
- Temporizador: los ajustes pasan de `settings.planner` a `settings.timer` (foco, descanso corto, descanso largo y cada cuántos pomodoros), editables en Ajustes → General. Sin flowtime. El temporizador en curso se muestra en Mi día y Siguiente; el mini temporizador de la barra superior lleva a Mi día.
- **Esquema 5** (migración 4 → 5): los eventos pasan a tareas normales con fecha límite = su inicio y prioridad P5; se eliminan `kind`, `eventStart`, `eventEnd`, `energy`, `splittable`, `quota`, `timeWindows`, `availability`, `plans`, `settings.planner` y `eventReminderMin`. IndexedDB pasa a la versión 2 y borra los almacenes `availability` y `plans`. Las copias exportadas con esquema 4 siguen siendo importables.
- Datos de demostración: 4 listas y 17 tareas, sin cuotas ni eventos.
- Icono propio (`assets/taskmap.svg`, cuaderno con checklist) como favicon y `assets/taskmap.ico` (16–256 px) para el acceso directo del escritorio, que abre `index.html` en Chrome.

## Iconos neón (sin emojis)
- Se retiran todos los emojis de la interfaz. `src/utils/icons.js` (`T.icon(nombre)`) dibuja iconos SVG de trazo fino (1,3), sin relleno, con halo neón del color del trazo (`.ico` en `components.css`, `drop-shadow` con `currentColor`).
- Navegación en gris neón: Mi día = reloj, Siguiente = flecha a la derecha, Mapa global = mapa del tesoro (camino punteado y X), Estadísticas = diagrama de barras, Ajustes = engranaje. Fijar = chincheta gris neón.
- Tema: sol naranja neón (claro), luna azul neón (oscuro), monitor gris (según el sistema).
- Bloqueado = señal de prohibido: círculo rojo neón con barra blanca neón.
- El resto de botones, chips y avisos usan iconos del mismo estilo; el título de la pestaña lleva solo texto («¡Tiempo! · », «24:59 · », «Descanso 04:59 · »).
- **Decisión:** se quita el campo «Icono (emoji)» de las listas (el color ya las identifica); el dato `icon` se conserva en el modelo pero no se muestra.
- La autoprueba comprueba que ninguna vista principal muestra emojis.

## Completadas en desplegables
- En la vista de lista, las secciones son desplegables (`<details>`). Sin agrupar: la lista de pendientes y debajo «Completadas (n)», plegada por defecto. Por estado: «En curso», «Pendiente» (abiertas por defecto), «Hecha» y «Cancelada» (plegadas por defecto).
- Se retira la casilla «Mostrar completadas»: basta con abrir el desplegable.
- **Decisión:** qué secciones están abiertas se recuerda en `taskmap_ui` (`openGroups`), para que no se cierren al completar una tarea o refrescar la vista.

## Reloj
- Nueva pestaña **Reloj** (`#/clock`, encima de Ajustes) con tres modos: **Cronómetro** (cuenta hacia arriba), **Temporizador** (cuenta atrás; minutos a mano o 5/10/15/25/45/60) y **Pomodoro** (foco y descansos de Ajustes). Play, pausa, parar y descartar.
- La tarea es opcional al empezar. Al **parar** (o cuando acaba el temporizador o el pomodoro) se pregunta **a qué tarea va el tiempo**, con los minutos editables: Registrar, Registrar y terminar tarea, o Descartar.
- El mini reloj de la barra superior lleva ahora a Reloj. Si se cierra la app con un cierre sin contestar, se vuelve a preguntar al abrirla en lugar de perder el tiempo.
- `timer.js`: modos `stopwatch` y `countdown` (`startStopwatch`, `startCountdown`, `stop`, `taskSelect`). Nueva vista `src/ui/clockView.js`. Autoprueba nueva del reloj.
- **Decisión:** el modo elegido, los minutos del temporizador y la última tarea se recuerdan en `taskmap_ui`; no cambia el esquema de datos.

## Scroll del detalle
- Al añadir (o marcar, editar o quitar) un paso de la checklist, o cualquier cambio que vuelva a pintar la misma tarea, el panel de detalle conserva su scroll en vez de saltar arriba. Al abrir otra tarea empieza desde arriba.

## Archivo de datos editable desde fuera (IA)
- Con la app abierta, TaskMap vigila el archivo de datos vinculado (cada 2 s y al volver a la pestaña). Si cambia fuera de la app (una IA, un editor…) y es válido, carga sus datos y avisa «Datos actualizados desde el archivo (antes → después)». No lo reescribe al cargarlo.
- Si el archivo queda roto o no es válido se avisa una vez y se mantienen los datos actuales. Si había cambios locales aún sin guardar, se pregunta: «Mis cambios» o «Los del archivo».
- Las tareas y listas que lleguen sin algunos campos (checklist, timeLog, dependsOn…) se completan con valores por defecto al cargar el archivo o importar una copia. `validateTask` admite `dependsOn`/`blockers` ausentes.
- `GUIA_IA.md`: reglas del formato para pedir a una IA que cree o desglose tareas en el JSON.
- **Decisión:** el cambio se detecta por la fecha de modificación del archivo, no por `updatedAt`, para que funcione aunque la IA no lo actualice.

## Descripción y checklist sin scroll
- La descripción es una sola caja: muestra el Markdown formateado completo y, al hacer clic, se edita en el mismo sitio con un editor que crece con el texto. Se guarda al salir (o con Ctrl+Enter); Esc cancela. Un clic en un enlace lo abre sin entrar a editar. Si se refresca el panel mientras escribes, no se pierde lo escrito.
- Los pasos de la checklist ajustan el texto en varias líneas y la caja crece en altura: ya no hay scroll horizontal. Enter guarda el paso.
- El panel de detalle no tiene scroll horizontal.

## Puntuación con tiempo restante
- Confirmado y cubierto por tests: la urgencia por fecha límite usa los minutos **restantes** (estimado − dedicado), no el estimado total; si se ha superado la estimación cuenta como 0 min restantes. La ruta crítica del mapa usa el mismo criterio.
