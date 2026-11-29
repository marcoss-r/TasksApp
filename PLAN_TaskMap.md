# TaskMap — Plan de implementación para Claude Code

> Aplicación web **local y personal** de gestión de tareas (HTML + CSS + JavaScript vanilla), inspirada en Microsoft To Do pero con prioridades compuestas, dependencias, bloqueos, mapas de visualización y un planificador de tiempo libre.
> Sin backend, sin nube, sin cuentas, sin despliegue.
> **Se abre con doble clic sobre `index.html` (protocolo `file://`) en Google Chrome. Sin servidor local.**

---

## 0. Cómo usar este documento (instrucciones para Claude Code)

1. Lee el documento entero antes de escribir código.
2. Implementa **por fases** (sección 9). No empieces una fase sin que la anterior cumpla sus criterios de aceptación.
3. Las decisiones del usuario están en la sección 11. Las marcadas como **DECIDIDO** son obligatorias. En las demás, usa el valor por defecto marcado con ✅.
4. Toda la lógica de negocio (prioridades, grafos, planificador) va en **módulos puros sin DOM** y con tests (`node --test`).
5. Al terminar cada fase: ejecuta los tests, actualiza `CHANGELOG.md` y marca la fase como hecha en este archivo.
6. No añadas dependencias que requieran red en tiempo de ejecución. Las librerías de terceros se copian a `vendor/`.
7. **Restricción `file://` (crítica):** respeta las reglas de la sección 2.1. Cada fase se valida abriendo `index.html` con doble clic, nunca a través de un servidor.

---

## 1. Objetivos y no-objetivos

**Objetivos**
- Gestionar múltiples **listas** con color y prioridad propia.
- Tareas con prioridad, deadline, descripción, estimación de duración, dependencias y bloqueos.
- Orden automático según una **prioridad efectiva** configurable (lista × tarea × urgencia × dependencias).
- **Mapa por lista** (grafo de tareas, dependencias y bloqueos).
- **Mapa global** con todas las listas, coloreado por lista.
- **Planificador**: definir horas libres y generar una propuesta de sesiones (Pomodoro u otros métodos).
- Persistencia local fiable + exportar/importar copia de seguridad.

**No-objetivos**
- Sincronización, cuentas, multiusuario, servidor, PWA publicada, notificaciones push remotas.

---

## 2. Stack y arquitectura

| Aspecto | Decisión |
|---|---|
| Lenguaje | JavaScript ES2022 en **scripts clásicos** (sin `type="module"`, sin `import`/`export`) |
| Build | Ninguno. Sin bundler, sin framework |
| Ejecución | Doble clic en `index.html` → Chrome lo abre como `file://` |
| Módulos | Patrón de **espacio de nombres global**: cada archivo registra su API en `window.TaskMap.<módulo>`. Los `<script>` se cargan en orden de dependencias en `index.html` |
| Persistencia | **IndexedDB** + **copia automática a un archivo JSON** del disco (File System Access API) + exportar/importar manual |
| Grafos | **Cytoscape.js** + extensión **cytoscape-dagre** (layout jerárquico), copiadas en `vendor/` |
| Estilos | CSS puro con variables (`:root`), tema claro/oscuro |
| Tests | `node --test` sobre los módulos puros de `src/core/` |
| Estado | Store central con patrón pub/sub (sin librerías) |

### 2.1 Reglas por funcionar desde `file://`

Chrome trata de forma especial las páginas abiertas desde disco. Estas reglas evitan los problemas habituales:

| Prohibido | Motivo | Alternativa |
|---|---|---|
| `<script type="module">`, `import`, `export` | Chrome bloquea los módulos ES desde `file://` (CORS) | Scripts clásicos + `window.TaskMap.*` |
| `fetch()` / `XMLHttpRequest` de archivos locales | Bloqueado desde `file://` | Datos de demo y plantillas incrustados en archivos `.js` |
| Web Workers con archivo externo, Service Workers | No permitidos desde `file://` | Todo en el hilo principal (el volumen de datos lo permite) |
| Archivos de sonido externos | No se pueden cargar con `fetch` | Sonidos generados con **Web Audio API** (oscilador) |
| CDN | Sin red garantizada | Librerías copiadas en `vendor/` y cargadas con `<script src>` |

Funciona desde `file://` en Chrome (validar en la fase 0 con una página de diagnóstico):
- IndexedDB. Ojo: Chrome comparte un único almacenamiento para todo `file://`, así que todas las claves y bases de datos se nombran con el prefijo `taskmap_`.
- File System Access API (`showSaveFilePicker`) y la API `Notification`, porque Chrome considera `file://` un contexto seguro. Si alguna falla en el diagnóstico, se degrada como se indica en las secciones 6.4 y 7.

**Patrón de módulo**, compatible con el navegador y con los tests en Node:

```js
// src/core/priority.js
(function (root) {
  'use strict';
  function computeScore(task, list, settings, ctx) { /* … */ }
  const api = { computeScore /* , … */ };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;   // Node (tests)
  else { root.TaskMap = root.TaskMap || {}; root.TaskMap.priority = api; }      // Navegador
})(typeof globalThis !== 'undefined' ? globalThis : this);
```

En los módulos de `core/`, las dependencias de otros módulos se resuelven así: en Node con `require`, en el navegador leyendo `TaskMap.<módulo>`. Se encapsula en un pequeño helper `dep('graph')` dentro de cada archivo.

### 2.2 Estructura de carpetas

```
taskmap/
├── index.html                # abrir con doble clic; carga los <script> en orden
├── diagnostico.html          # comprueba IndexedDB, File System Access, Notification y Web Audio desde file://
├── CLAUDE.md                 # convenciones para Claude Code (ver sección 10)
├── CHANGELOG.md
├── package.json              # solo para los tests ("test": "node --test tests/"); SIN "type": "module"
├── vendor/                   # cytoscape.min.js, dagre.min.js, cytoscape-dagre.js
├── styles/
│   ├── base.css  layout.css  components.css  graph.css  themes.css
├── src/
│   ├── main.js               # arranque, router por hash (#/list/:id, #/map, #/planner…); se carga el último
│   ├── core/                 # LÓGICA PURA, sin DOM, testeada
│   │   ├── model.js          # fábricas y validación de entidades
│   │   ├── priority.js       # motor de prioridad efectiva
│   │   ├── graph.js          # DAG, detección de ciclos, orden topológico, estado bloqueado
│   │   ├── planner.js        # generador de planes
│   │   ├── availability.js   # cálculo de huecos libres
│   │   └── time.js           # utilidades de fecha/duración
│   ├── data/
│   │   ├── db.js             # IndexedDB
│   │   ├── store.js          # estado en memoria + suscripciones + persistencia
│   │   ├── migrations.js     # versionado del esquema
│   │   └── backup.js         # export/import JSON, autobackup
│   ├── ui/
│   │   ├── sidebar.js  listView.js  taskDetail.js  taskForm.js
│   │   ├── graphView.js      # mapa por lista y global
│   │   ├── plannerView.js  availabilityEditor.js  timer.js
│   │   ├── priorityLab.js    # “laboratorio” para ajustar la fórmula (ver 4.6)
│   │   └── components/       # modal, toast, chips, datepicker, etc.
│   └── utils/  (id.js, dom.js, keyboard.js)
└── tests/
    ├── priority.test.js  graph.test.js  planner.test.js  availability.test.js
```

---

## 3. Modelo de datos

```js
// List
{
  id: "lst_xxx",
  name: "Trabajo",
  color: "#4F7BF7",
  icon: "💼",               // opcional
  priority: 2,              // 1 (máxima) … 10 (mínima)
  order: 0,                 // orden manual en la barra lateral
  quota: {                  // opcional, usado por el planificador (ver 4.5)
    minMinutesPerWeek: null,      // mínimo absoluto, p. ej. 240
    minPercentOfFree: null,       // mínimo relativo, % del tiempo libre de la semana, p. ej. 20
    maxMinutesPerDay: null,       // tope absoluto
    maxPercentOfFree: null        // tope relativo
  },
  timeWindows: null,        // opcional: franjas en las que se prefiere esta lista (p. ej. ocio = tardes/fines de semana)
  archived: false,
  createdAt, updatedAt
}

// Task
{
  id: "tsk_xxx",
  listId: "lst_xxx",
  title: "Preparar presupuesto",
  description: "",          // Markdown ligero
  priority: 3,              // 1 … 10
  status: "todo",           // todo | doing | done | cancelled
  deadline: null,           // ISO "2026-10-30" o "2026-10-30T18:00"
  estimateMin: 50,          // duración estimada en minutos
  spentMin: 0,              // tiempo registrado con el temporizador
  splittable: true,         // ¿puede repartirse en varias sesiones?
  energy: "medium",         // low | medium | high (opcional, para “Eat the frog”)
  dependsOn: ["tsk_yyy"],   // tareas que deben completarse antes (pueden ser de otras listas)
  blockers: [               // impedimentos externos, no son tareas
    { id: "blk_1", text: "Esperando respuesta de Ana", since: "2026-10-15", resolved: false }
  ],
  checklist: [ { id, text, done } ],
  tags: [],
  recurrence: null,         // fase opcional
  createdAt, updatedAt, completedAt, lastTouchedAt
}

// Availability
{
  weekly: {                 // plantilla semanal
    mon: [ { start: "18:00", end: "21:00" } ],
    sat: [ { start: "10:00", end: "13:00" }, { start: "17:00", end: "20:00" } ],
    ...
  },
  overrides: {              // excepciones por fecha
    "2026-10-20": [ ]       // día sin tiempo libre
  }
}

// Settings
{
  priority: { mode, alpha, beta, ... },   // ver sección 4
  planner: { method: "pomodoro", focusMin: 25, shortBreakMin: 5, longBreakMin: 15, longBreakEvery: 4, ... },
  theme: "system",
  schemaVersion: 1
}

// PlanSession (resultado del planificador, guardable)
{ id, date, blocks: [ { start, end, type: "focus"|"break", taskId|null } ], method, createdAt }
```

### Dependencia vs. bloqueo
- **Dependencia** (`dependsOn`): otra **tarea** de la app debe terminarse antes. Es una arista del grafo.
- **Bloqueo** (`blockers`): un impedimento **externo** (esperar a alguien, falta un material). Se muestra como nodo especial en el mapa.
- Una tarea está **bloqueada** si tiene alguna dependencia sin completar o algún bloqueo sin resolver. Las tareas bloqueadas no se proponen en el planificador y se muestran atenuadas.
- Al crear una dependencia se debe **rechazar cualquier ciclo** (con mensaje claro indicando el ciclo).

---

## 4. Motor de prioridades (propuesta)

### 4.1 El problema

Ordenar primero por lista y luego por tarea (orden lexicográfico) produce exactamente lo que no quieres: una tarea P10 de una lista P3 iría antes que cualquier tarea de la lista de ocio P4. Necesitamos **combinar** ambas prioridades en una puntuación continua y, además, garantizar que las listas de baja prioridad **reciban algo de tiempo** (no basta con ordenar).

### 4.2 Convertir prioridades en pesos

Escala P1 (máxima) … P10 (mínima). Se convierte a un peso entre 0,1 y 1:

```
w(p) = (11 − p) / 10        → P1 = 1.0, P5 = 0.6, P10 = 0.1
```

Nunca vale 0, así que ninguna tarea queda anulada.

### 4.3 Puntuación base: tres modelos comparados

Casos de prueba (los mismos que planteas):

| Caso | Tarea | Lista | w_t | w_l |
|---|---|---|---|---|
| A | P1 | P6 | 1.0 | 0.5 |
| B | P6 | P1 | 0.5 | 1.0 |
| C | P10 | P3 (trabajo) | 0.1 | 0.8 |
| D | P3 | P4 (ocio) | 0.8 | 0.7 |

| Modelo | Fórmula | A | B | C | D | Orden resultante |
|---|---|---|---|---|---|---|
| Lexicográfico (lista y luego tarea) | — | — | — | — | — | B > C > D > A ❌ |
| Multiplicativo puro | w_t · w_l | 0.50 | 0.50 | 0.08 | 0.56 | D > A = B > C (empate A/B) |
| **Multiplicativo con exponentes** ✅ | w_t^α · w_l^β (α=1, β=0.7) | **0.62** | 0.50 | 0.09 | **0.62** | D ≈ A > B > C ✔️ |
| Aditivo ponderado | 0.6·w_t + 0.4·w_l | 0.80 | 0.70 | 0.38 | 0.76 | A > D > B > C ✔️ |

**Propuesta: multiplicativo con exponentes.**
- `α` controla cuánto pesa la prioridad de la tarea; `β` cuánto pesa la de la lista.
- Con `β < α` la lista **matiza** pero no domina: una P1 de lista P6 supera a una P6 de lista P1, y una P10 de trabajo queda muy por detrás de una P3 de ocio.
- Con `β = 0` la lista se ignora; con `β` grande se acerca al comportamiento lexicográfico. Es un único mando fácil de entender.
- El modelo aditivo queda disponible como alternativa en ajustes (su ventaja: una tarea muy importante nunca se hunde por estar en una lista baja; su inconveniente: tareas irrelevantes de listas importantes conservan bastante puntuación).

### 4.4 Modificadores dinámicos

```
score = base × U_deadline × A_antigüedad
score_efectivo = max(score, λ · max(score_efectivo de las tareas que dependen de ella))
```

1. **Urgencia por deadline** (`U`): crece cuando el margen se acerca a la estimación.
   ```
   margen = horas_libres_hasta_deadline − estimación
   U = 1 + k · clamp(1 − margen / H, 0, 1)      (k = 1.5, H = 7 días de horas libres)
   vencida → U = 1 + k + 0.5
   ```
   Usar **horas libres** (según la disponibilidad) en lugar de horas de calendario hace la urgencia mucho más realista.
2. **Herencia de prioridad por dependencias** (`λ = 0.9`): si una tarea P8 bloquea a una P1, hereda casi la puntuación de la P1. Así lo que desbloquea cosas importantes sube solo.
3. **Antigüedad / anti-inanición** (`A`): `A = 1 + min(0.02 · días_sin_tocar, 0.5)`. Evita que tareas de listas bajas se queden olvidadas para siempre.
4. **Fijada manualmente** (opcional): una tarea puede marcarse “arriba del todo” y salta el cálculo.

Las tareas **bloqueadas** se calculan igualmente (para que puedan heredar a sus dependencias) pero se marcan como no ejecutables.

### 4.5 Garantizar tiempo a listas de baja prioridad: cuotas

> **Retirado en la fase 11 (simplificación).** Se conserva como referencia histórica.

Ordenar no basta: si siempre hay trabajo pendiente, el ocio nunca llega a planificarse. Por eso el planificador usa **cuotas por lista** además de la puntuación:

Las cuotas admiten **minutos y porcentaje** (DECIDIDO). Se puede rellenar uno, otro o ambos:

- **Mínimo**: `minMinutesPerWeek` (p. ej. Ocio = 4 h/semana) y/o `minPercentOfFree` (p. ej. Ocio = 20 % del tiempo libre).
  Si están los dos, se aplica el **mayor**: `mínimo = max(minutos, % × tiempo_libre_semana)`.
- **Máximo**: `maxMinutesPerDay` y/o `maxPercentOfFree`. Si están los dos, se aplica el **menor**.
- `timeWindows`: franjas preferidas (Ocio → tardes y fines de semana).

Reglas de validación y comportamiento:
- La interfaz avisa si la suma de mínimos de todas las listas supera el 100 % del tiempo libre o el total de minutos disponibles.
- Si en una semana no hay tiempo suficiente para todos los mínimos, se reparten proporcionalmente y se muestra un aviso.
- Una lista sin tareas ejecutables cede su cuota al resto. No se reserva tiempo vacío.
- El editor de la lista muestra la equivalencia en vivo, por ejemplo: “20 % ≈ 3 h 12 min esta semana”.

El planificador primero reserva las cuotas y después rellena el resto por puntuación. Este mecanismo es lo que realmente resuelve el caso “no quiero que el ocio quede relegado”; el exponente β solo lo atenúa.

### 4.6 Laboratorio de prioridades (UI)

Pantalla en Ajustes con:
- Selector de modelo (multiplicativo con exponentes / aditivo / lexicográfico).
- Deslizadores para α, β, k, λ y antigüedad.
- **Vista previa en vivo** del ranking de tus tareas reales y una tabla de los casos A–D, para calibrar antes de guardar.
- Desglose por tarea (tooltip “¿por qué está aquí?”): base, urgencia, herencia, antigüedad.

---

## 5. Vistas de la interfaz

1. **Barra lateral**: vista “Mi día”, “Siguiente” (top N global por puntuación), listas (con color y prioridad, arrastrables), Mapa global, Planificador, Ajustes.
2. **Vista de lista** (pestañas: *Tareas* | *Mapa*):
   - Tareas ordenadas por puntuación efectiva; opción de agrupar por estado o ver completadas.
   - Chips: prioridad, deadline (color según urgencia), estimación, 🔒 bloqueada, 🔗 nº de dependencias.
   - Alta rápida: `título !2 @mañana ~45m` (prioridad, fecha, duración).
3. **Panel de detalle de tarea** (lateral derecho): todos los campos, selector de dependencias con búsqueda (también entre listas), gestión de bloqueos, checklist, tiempo registrado.
4. **Mapa por lista**:
   - Nodos = tareas (tamaño ∝ puntuación, borde según estado, atenuado si bloqueada, tachado si hecha).
   - Aristas = dependencias (dirección: prerequisito → dependiente).
   - Nodos rombo rojos = bloqueos externos.
   - Dependencias hacia otras listas: nodo “fantasma” con el color de la otra lista.
   - Layout dagre izquierda→derecha; zoom, pan, clic abre detalle, filtro por estado, **resaltar ruta crítica** (cadena más larga de estimaciones pendientes).
   - Crear dependencia arrastrando de un nodo a otro (fase opcional).
5. **Mapa global**: igual que el anterior con todas las listas; color de nodo = color de su lista; agrupación opcional por lista (compound nodes); leyenda; filtros por lista y por estado.
6. **Planificador**: editor de disponibilidad (plantilla semanal + excepciones), generador de plan, línea temporal del día/semana, temporizador.
7. **Ajustes**: laboratorio de prioridades, método de organización, tema, copias de seguridad.

Atajos de teclado: `N` nueva tarea, `/` buscar, `G` mapa, `Esc` cerrar panel. (`P` planificador, retirado en la fase 11.)

---

## 6. Planificador

> **Retirado en la fase 11 (simplificación)**: disponibilidad, planificador, planes y eventos. Del apartado 6.4 queda el temporizador pomodoro (25/5/15×4, configurable en Ajustes → General).

### 6.1 Disponibilidad
- Plantilla semanal de franjas libres + excepciones por fecha.
- `availability.js` expone `freeSlots(fromDate, toDate)` → lista de intervalos.

### 6.2 Métodos soportados (configurables)

| Método | Funcionamiento |
|---|---|
| **Pomodoro** ✅ | Bloques de foco (25′) + descanso corto (5′), descanso largo (15′) cada 4 |
| Pomodoro largo / 52-17 | Foco 50–52′, descanso 10–17′ |
| Time-blocking | Bloques continuos del tamaño de la tarea, con descanso proporcional |
| Eat the frog | Igual que el anterior pero coloca primero la tarea de mayor puntuación y energía alta |
| Flowtime | Sin duración fija; el temporizador cuenta hacia arriba y sugiere descanso proporcional (≈ 1/5) |

Todos los tiempos son parámetros editables.

### 6.3 Algoritmo (greedy con restricciones)

```
entrada: huecos libres, tareas ejecutables, método, cuotas, deadlines
1. Partir los huecos en bloques de foco/descanso según el método.
2. Candidatas = tareas no completadas y no bloqueadas
   (una tarea cuyas dependencias se completan dentro del mismo plan
    pasa a ser candidata a partir de ese punto → respetar orden topológico).
3. Reservar cuotas mínimas por lista dentro de sus timeWindows.
4. Rellenar los bloques restantes por score_efectivo descendente,
   respetando maxMinutesPerDay y splittable.
5. Comprobación de deadlines (EDF): si alguna tarea con deadline no cabe,
   avisar y proponer qué desplazar.
6. Devolver plan + lista de “no ha cabido” + avisos.
```

- El plan es una **propuesta editable**: arrastrar bloques, cambiar tarea, fijar bloques y “replanificar el resto”.
- Horizonte: hoy / próximos 7 días.
- Opción “Siguiente tarea ahora”: con el tiempo que te queda en este momento, sugiere la mejor tarea que quepa.

### 6.4 Temporizador
- Cuenta atrás del bloque actual. Al terminar suena un aviso generado con Web Audio y aparece una notificación del sistema (`Notification` API). Si la notificación no está disponible, se muestra un aviso destacado dentro de la app y cambia el título de la pestaña.
- El temporizador calcula el tiempo restante con marcas de tiempo (`Date.now()`), no contando ticks, porque Chrome ralentiza los `setInterval` en pestañas en segundo plano.
- Al cerrar el bloque: “¿Terminada? / Continuar en el siguiente / Registrar y parar”. Suma a `spentMin`.
- Si `spentMin` supera la estimación, se avisa y se ofrece reestimar.

---

## 7. Persistencia y copias de seguridad
Al ejecutarse desde `file://`, los datos de IndexedDB se pierden si se borran los datos de navegación de Chrome. Por eso el **archivo JSON en disco es la copia de seguridad principal**, no un extra.

- IndexedDB (base `taskmap_db`) con almacenes `lists`, `tasks`, `settings`, `availability`, `plans`. Es el almacenamiento de trabajo.
- `schemaVersion` + `migrations.js` desde el primer día. Las migraciones también se aplican al importar un JSON antiguo.
- **Archivo de datos vinculado** (Chrome, File System Access API):
  - En el primer arranque, un asistente pide crear o elegir el archivo, por ejemplo `Documentos/TaskMap/taskmap-data.json`.
  - El `FileSystemFileHandle` se guarda en IndexedDB. En cada sesión Chrome exige volver a conceder permiso con un gesto del usuario, así que se muestra un botón discreto “Reconectar archivo de datos” que no bloquea el uso de la app.
  - Escritura tras cada cambio (debounce 3 s) y también al ocultar la pestaña (`visibilitychange`).
  - Indicador de estado siempre visible: ✔ guardado en archivo / ⚠ sin conexión con el archivo / ⏳ guardando.
  - **Al arrancar**: si IndexedDB está vacía pero hay un archivo vinculado, o si el archivo es más reciente que IndexedDB (comparando `updatedAt`), se ofrece cargar desde el archivo.
  - Copias rotativas opcionales: además del archivo principal, una copia diaria `taskmap-AAAA-MM-DD.json` (se conservan las últimas 14) si se vincula una carpeta en lugar de un archivo.
- **Exportar/Importar JSON** manual (descarga mediante `Blob` + `<a download>`; importación mediante `<input type="file">`), con validación y vista previa antes de sobrescribir.
- Llamar a `navigator.storage.persist()` al arrancar (puede no surtir efecto en `file://`; no depender de ello).

---

## 8. Calidad
- Tests unitarios obligatorios para `priority.js`, `graph.js`, `availability.js`, `planner.js` (incluidos los casos A–D de la sección 4.3 y la detección de ciclos).
- Accesibilidad básica: navegación por teclado, `aria-label`, contraste suficiente; el color nunca es el único indicador (los mapas también usan forma/borde).
- Rendimiento objetivo: 2 000 tareas sin lag apreciable en la lista; mapa global fluido con ~500 nodos (si hay más, filtrar por defecto las completadas).

---

## 9. Fases de implementación

Cada fase termina con: tests en verde, comprobación manual en el navegador, entrada en `CHANGELOG.md`.

- [x] **Fase 0 — Esqueleto y diagnóstico**: estructura de carpetas, `index.html` con scripts clásicos, patrón de módulo de la sección 2.1, router por hash, tema claro/oscuro, `CLAUDE.md`, `package.json` para tests, `diagnostico.html`.
  *Aceptación*: con doble clic sobre `index.html` la app abre en Chrome sin errores en consola y navega entre vistas vacías; `diagnostico.html` confirma IndexedDB, File System Access, Notification y Web Audio; `npm test` ejecuta un test de ejemplo que carga un módulo de `core/`.
- [x] **Fase 1 — Datos**: `model.js`, `db.js`, `store.js`, migraciones, export/import JSON, archivo de datos vinculado con asistente de primer arranque e indicador de estado.
  *Aceptación*: crear/editar/borrar entidades persiste tras cerrar y reabrir Chrome; tras borrar los datos de navegación, la app ofrece restaurar desde el archivo vinculado y lo recupera todo; export→import reproduce el estado.
- [x] **Fase 2 — Listas y tareas (CRUD)**: barra lateral, vista de lista, alta rápida, panel de detalle, completar/deshacer, checklist.
  *Aceptación*: flujo completo tipo To Do sin prioridades compuestas.
- [x] **Fase 3 — Motor de prioridades**: `priority.js` con los tres modelos, modificadores y desglose; orden de las vistas por puntuación; vista “Siguiente”.
  *Aceptación*: tests de los casos A–D; cambiar prioridad de una lista reordena en vivo.
- [x] **Fase 4 — Dependencias y bloqueos**: `graph.js` (DAG, ciclos, topológico, estado bloqueado, ruta crítica), UI de selección, herencia de prioridad.
  *Aceptación*: un ciclo se rechaza con mensaje; completar un prerequisito desbloquea la dependiente.
- [x] **Fase 5 — Mapa por lista**: Cytoscape + dagre, estilos, interacción, filtros, ruta crítica.
- [x] **Fase 6 — Mapa global**: colores por lista, agrupación, leyenda, filtros, dependencias entre listas.
- [x] **Fase 7 — Disponibilidad y planificador**: editor de franjas, `planner.js`, vista de plan editable, cuotas, avisos de deadline.
  *Aceptación*: con disponibilidad y tareas de ejemplo, el plan respeta dependencias, cuotas y deadlines.
- [x] **Fase 8 — Temporizador**: métodos, notificaciones, registro de tiempo.
- [x] **Fase 9 — Laboratorio de prioridades**: UI con deslizadores y vista previa.
- [x] **Fase 10 — Pulido**: atajos, búsqueda, copias rotativas diarias, accesibilidad, datos de demostración, estadísticas simples (tiempo por lista/semana, estimado vs. real).
- [x] **Fase 11 — Simplificación**: fuera disponibilidad, planificador, planes, cuotas y franjas por lista, eventos, energía y «divisible». Se mantienen la puntuación de prioridad, el tiempo estimado/dedicado/restante y el pomodoro. Esquema 5. Acceso directo con icono propio.
  *Aceptación*: la urgencia funciona con horas de calendario; los datos antiguos migran sin errores; tests y autoprueba en verde.
- [ ] **Opcional**: tareas recurrentes, subtareas como tareas reales, vista calendario, importación desde Microsoft To Do (export CSV/JSON).

---

## 10. Contenido inicial de `CLAUDE.md`

```md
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
```

---

## 11. Decisiones

### Decididas por el usuario

1. **DECIDIDO — Escala**: P1–P10, P1 = máxima prioridad.
2. **DECIDIDO — Listas y tareas** usan la misma escala P1–P10.
3. **DECIDIDO — Cuotas** en minutos y en % del tiempo libre, combinables (ver 4.5).
4. **DECIDIDO — Dependencia ≠ bloqueo**: una dependencia es otra tarea de la app; un bloqueo es un impedimento externo (ver sección 3).
5. **DECIDIDO — Navegador**: Google Chrome. Se puede usar la File System Access API sin alternativa para otros navegadores (basta con exportar/importar manualmente).
6. **DECIDIDO — Arranque**: doble clic en `index.html`, sin servidor local (reglas en 2.1).

### Pendientes (se usa el valor ✅ si no se indica otra cosa)

7. **Modelo de combinación por defecto**: ✅ multiplicativo con exponentes (α = 1, β = 0.7), ajustable en el laboratorio.
8. **Dependencias entre listas**: ✅ permitidas.
9. **Bloqueos**: ✅ texto libre + fecha de inicio + **fecha de revisión opcional**. Cuando llega esa fecha, el bloqueo aparece en “Mi día” como “Revisar bloqueo”.
10. **Deadline**: ✅ fecha con hora opcional, sin distinguir entre fecha límite dura y fecha objetivo.
11. **Método de organización por defecto**: ✅ Pomodoro 25/5/15×4.
12. **Librería de grafos**: ✅ Cytoscape.js + dagre en `vendor/` (funcionan como scripts clásicos).
13. **Tareas recurrentes y subtareas reales**: ✅ fuera del alcance inicial (fase opcional).
14. **Idioma**: ✅ interfaz en español.
