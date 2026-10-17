// Datos de demostración (incrustados: no se pueden leer archivos locales desde file://).
(function () {
  'use strict';
  const T = window.TaskMap;
  const { model, time } = T;

  function build() {
    const today = time.todayISO();
    const d = (n) => time.addDays(today, n);
    const ago = (n) => model.timestamp(Date.now() - n * time.DAY_MS);
    const L = {
      work: model.createList({ name: 'Trabajo', icon: '💼', color: '#4F7BF7', priority: 2, order: 0 }),
      study: model.createList({ name: 'Estudio', icon: '📚', color: '#AE3EC9', priority: 3, order: 1, quota: { minMinutesPerWeek: 120 } }),
      home: model.createList({ name: 'Casa', icon: '🏠', color: '#2F9E44', priority: 5, order: 2, quota: { maxMinutesPerDay: 90 } }),
      fun: model.createList({ name: 'Ocio', icon: '🎮', color: '#E8590C', priority: 6, order: 3, quota: { minPercentOfFree: 20 },
        timeWindows: { fri: [{ start: '19:00', end: '23:00' }], sat: [{ start: '10:00', end: '21:00' }], sun: [{ start: '10:00', end: '21:00' }] } })
    };
    const tasks = [];
    const add = (list, f) => { const t = model.createTask(Object.assign({ listId: L[list].id }, f)); tasks.push(t); return t; };
    const log = (min, daysAgo) => ({ date: d(-daysAgo), minutes: min, at: ago(daysAgo) });

    const req = add('work', { title: 'Recopilar requisitos', priority: 3, estimateMin: 60, spentMin: 75, status: 'done', completedAt: ago(1), timeLog: [log(50, 2), log(25, 1)] });
    const budget = add('work', { title: 'Preparar presupuesto', priority: 3, estimateMin: 50, deadline: d(3), dependsOn: [req.id], description: 'Incluir **horas** y *materiales*.\n- Revisar tarifas\n- Margen del 15 %' });
    const chapter = add('study', { title: 'Capítulo 3 de estadística', priority: 3, estimateMin: 120, spentMin: 30, timeLog: [log(30, 1)] });
    const pres = add('work', { title: 'Preparar la presentación', priority: 1, estimateMin: 90, splittable: false, dependsOn: [budget.id, chapter.id] });
    add('work', { title: 'Reunión con el cliente', kind: 'event', eventStart: d(6) + 'T10:00', eventEnd: d(6) + 'T11:30', priority: 1, estimateMin: null, dependsOn: [pres.id], description: 'Oficina central, sala 2.' });
    add('work', { title: 'Revisar contrato con Ana', priority: 2, estimateMin: 30, blockers: [model.createBlocker('Esperando respuesta de Ana', d(-4), today)] });
    add('work', { title: 'Responder correos atrasados', priority: 7, estimateMin: 25, tags: ['rutina'] });
    add('study', { title: 'Ejercicios del capítulo 3', priority: 4, estimateMin: 60, dependsOn: [chapter.id], checklist: [model.createChecklistItem('Ejercicios 1–5'), model.createChecklistItem('Ejercicios 6–10')] });
    add('study', { title: 'Repasar apuntes antiguos', priority: 6, estimateMin: 30, lastTouchedAt: ago(20), createdAt: ago(25) });
    add('study', { title: 'Leer artículo sobre regresión', priority: 5, estimateMin: 40, status: 'done', spentMin: 35, completedAt: ago(3), timeLog: [log(35, 3)] });
    add('home', { title: 'Pagar la factura de la luz', priority: 2, estimateMin: 10, deadline: today, myDay: today });
    const paint = add('home', { title: 'Comprar material de pintura', priority: 5, estimateMin: 45 });
    add('home', { title: 'Pintar el salón', priority: 4, estimateMin: 240, dependsOn: [paint.id] });
    add('home', { title: 'Arreglar el grifo', priority: 3, estimateMin: 30, blockers: [model.createBlocker('Llamar al fontanero', d(-1), d(2))] });
    add('fun', { title: 'Terminar la novela', priority: 4, estimateMin: 120, spentMin: 40, timeLog: [log(40, 0)] });
    add('fun', { title: 'Partida con amigos', priority: 6, estimateMin: 90, deadline: d(5) });
    add('fun', { title: 'Cena de cumpleaños de Laura', kind: 'event', eventStart: d(2) + 'T21:00', eventEnd: d(2) + 'T23:30', priority: 4, estimateMin: null });
    add('fun', { title: 'Ruta en bici', priority: 5, estimateMin: 150, splittable: false, energy: 'high' });

    return { app: 'TaskMap', schemaVersion: model.SCHEMA_VERSION, updatedAt: model.timestamp(), lists: Object.values(L), tasks,
      settings: T.store.getState().settings, availability: T.store.getState().availability, plans: [] };
  }

  async function load() {
    if (!T.store.isEmpty()) {
      const ok = await T.modal.confirm('Cargar datos de demostración', 'Se sustituirán tus listas y tareas actuales por los datos de demostración. Exporta antes una copia si quieres conservarlas.', 'Sustituir', true);
      if (!ok) return;
    }
    await T.store.replaceAll(build());
    T.app.go('#/next');
    T.toast.show('Datos de demostración cargados');
  }

  T.demo = { build, load };
})();
