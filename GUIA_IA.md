# Editar los datos de TaskMap con una IA

TaskMap guarda todo en el archivo de datos vinculado (`taskmap-data.json`, o el que elegiste en Ajustes → Copias de seguridad).
Una IA (Claude Code, Claude con acceso a la carpeta, etc.) puede editar ese archivo **con la app abierta**: TaskMap lo
comprueba cada 2 segundos y al volver a la pestaña, y si ha cambiado carga los datos y avisa con «Datos actualizados desde el archivo».

- Si el archivo queda roto o no es válido, la app **no carga nada** y avisa del error; basta con corregirlo y guardar otra vez.
- Si en ese momento tenías cambios en la app sin guardar (se guardan a los 3 s), te pregunta con qué datos quedarte.
- Mejor no tocar a la vez el mismo dato en la app y en el archivo.

## Instrucciones para la IA (cópialas en tu petición)

Edita `taskmap-data.json` respetando estas reglas:

1. Es un objeto con `app`, `schemaVersion`, `updatedAt`, `exportedAt`, `lists`, `tasks` y `settings`. **No cambies `app`, `schemaVersion` ni `settings`.**
2. Pon `updatedAt` a la fecha y hora actual en ISO 8601 con zona horaria (p. ej. `2026-12-02T18:30:00.000+01:00`).
3. **Lista** — campos obligatorios: `id` (`lst_` + UUID v4), `name`, `priority` (1–10), `color` (`#rrggbb`), `order` (número).
4. **Tarea** — campos obligatorios: `id` (`tsk_` + UUID v4), `listId` (id de una lista existente), `title`, `priority`, `status`.
   - `priority`: entero 1–10, **1 = máxima, 10 = mínima**.
   - `status`: `todo` (pendiente), `doing` (en curso), `done` (hecha) o `cancelled` (cancelada).
   - Opcionales: `description` (texto, admite Markdown ligero), `deadline` (`YYYY-MM-DD` o `YYYY-MM-DDTHH:MM`, hora local),
     `estimateMin` (minutos estimados), `tags` (lista de textos), `dependsOn` (ids de tareas que deben hacerse antes, sin ciclos),
     `checklist` (lista de `{ "id": "chk_" + UUID, "text": "...", "done": false }`), `myDay` (`YYYY-MM-DD` para que salga en Mi día).
   - Los campos que no pongas se completan solos con valores por defecto.
5. **No borres ni cambies** `spentMin`, `timeLog`, `createdAt` ni `completedAt` de tareas existentes (son el historial de tiempo).
6. Para **desglosar** una tarea: crea subtareas en la misma lista y haz que la tarea original dependa de ellas
   (`dependsOn` de la original = ids de las subtareas), o bien añade pasos a su `checklist` si son pequeños.
7. Escribe JSON válido (sin comentarios ni comas finales) y guarda el archivo completo de una vez.
