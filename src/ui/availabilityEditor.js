// Editores de franjas: plantilla semanal (disponibilidad y timeWindows de listas) y excepciones por fecha.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount } = T.dom;
  const { time } = T;
  const SHORT = { mon: 'Lun', tue: 'Mar', wed: 'Mié', thu: 'Jue', fri: 'Vie', sat: 'Sáb', sun: 'Dom' };

  const sortSlots = (slots) => slots.slice().sort((a, b) => a.start.localeCompare(b.start));
  const slotChip = (s, onRemove) => h('span', { class: 'chip', style: { fontSize: '.85rem' } }, s.start + '–' + s.end,
    h('button', { class: 'icon-btn', style: { padding: '0 .2rem' }, 'aria-label': 'Quitar franja ' + s.start + '–' + s.end, onclick: onRemove }, '✕'));

  function addSlotControls(idBase, onAdd) {
    const a = h('input', { id: idBase + '-start', class: 'input', type: 'time', value: '18:00', style: { width: '105px' }, 'aria-label': 'Inicio' });
    const b = h('input', { id: idBase + '-end', class: 'input', type: 'time', value: '20:00', style: { width: '105px' }, 'aria-label': 'Fin' });
    return h('span', { class: 'row' }, a, '–', b, h('button', { class: 'btn btn-sm', type: 'button', 'aria-label': 'Añadir franja', onclick: () => {
      if (!a.value || !b.value || b.value <= a.value) { T.toast.show('La franja debe terminar después de empezar'); return; }
      onAdd({ start: a.value, end: b.value });
    } }, '＋'));
  }

  // Editor autónomo de plantilla semanal. weekly: {mon: [...]}; onChange(nuevoWeekly)
  function weeklyEditor(weekly, onChange, idPrefix) {
    const root = h('div', { class: 'stack' });
    let data = JSON.parse(JSON.stringify(weekly || {}));
    function draw() {
      mount(root, time.WEEKDAYS.map((d) => h('div', { class: 'row', style: { alignItems: 'center' } },
        h('strong', { style: { width: '2.6rem' } }, SHORT[d]),
        (data[d] || []).length ? sortSlots(data[d]).map((s) => slotChip(s, () => { data[d] = data[d].filter((x) => x !== s); onChange(data); draw(); })) : h('span', { class: 'muted small' }, '—'),
        h('span', { class: 'grow' }),
        addSlotControls((idPrefix || 'wk') + '-' + d, (s) => { data[d] = sortSlots((data[d] || []).concat([s])); onChange(data); draw(); }))));
    }
    draw();
    return root;
  }

  function overridesEditor(av) {
    const date = h('input', { id: 'ov-date', class: 'input', type: 'date', value: time.addDays(time.todayISO(), 1), style: { width: '160px' }, 'aria-label': 'Fecha de la excepción' });
    const setOv = (iso, slots) => { const next = Object.assign({}, av, { overrides: Object.assign({}, av.overrides) }); if (slots === undefined) delete next.overrides[iso]; else next.overrides[iso] = slots; T.store.setAvailability(next); };
    const keys = Object.keys(av.overrides || {}).filter((k) => k >= time.todayISO()).sort();
    return h('div', { class: 'stack' },
      keys.length ? keys.map((k) => h('div', { class: 'row' },
        h('strong', { style: { width: '8rem' } }, time.formatDateEs(k)),
        av.overrides[k].length ? sortSlots(av.overrides[k]).map((s) => slotChip(s, () => setOv(k, av.overrides[k].filter((x) => x !== s)))) : h('span', { class: 'chip chip-warn' }, 'sin tiempo libre'),
        h('span', { class: 'grow' }),
        addSlotControls('ov-' + k, (s) => setOv(k, sortSlots(av.overrides[k].concat([s])))),
        h('button', { class: 'btn btn-sm', onclick: () => setOv(k, undefined) }, 'Quitar excepción'))) : h('p', { class: 'muted small' }, 'Sin excepciones próximas.'),
      h('div', { class: 'row' }, date,
        h('button', { class: 'btn btn-sm', onclick: () => { if (date.value) setOv(date.value, []); } }, 'Día sin tiempo libre'),
        h('button', { class: 'btn btn-sm', onclick: () => { if (date.value) setOv(date.value, T.availability.slotsForDate(av, date.value).slice()); } }, 'Personalizar día')));
  }

  function render(el) {
    const av = T.store.getState().availability;
    const now = Date.now();
    const week = T.availability.freeMinutesBetween(av, now, now + 7 * time.DAY_MS);
    mount(el,
      h('h2', null, 'Disponibilidad'),
      h('p', { class: 'muted small' }, 'Plantilla semanal: ' + time.formatDuration(T.availability.templateWeeklyMinutes(av)) + ' · próximos 7 días: ' + time.formatDuration(week)),
      weeklyEditor(av.weekly, (weekly) => T.store.setAvailability(Object.assign({}, T.store.getState().availability, { weekly })), 'av'),
      h('h3', { style: { marginTop: '1rem' } }, 'Excepciones por fecha'),
      overridesEditor(av));
  }

  // Sección «Cuotas y franjas» del formulario de lista, con equivalencia en vivo (PLAN §4.5)
  function quotaSection(draft) {
    draft.quota = Object.assign(T.model.emptyQuota(), draft.quota);
    const now = Date.now();
    const s = T.store.getState();
    const weekFree = T.availability.freeMinutesBetween(s.availability, now, now + 7 * time.DAY_MS);
    const avgDayFree = weekFree / 7;
    const info = h('div', { class: 'muted small' });
    const warn = h('ul', { class: 'warning-list' });
    function refresh() {
      const q = draft.quota;
      const parts = [];
      if (q.minPercentOfFree) parts.push(q.minPercentOfFree + ' % ≈ ' + time.formatDuration(q.minPercentOfFree / 100 * weekFree) + ' esta semana');
      if (q.minMinutesPerWeek || q.minPercentOfFree) parts.push('mínimo aplicado: ' + time.formatDuration(T.planner.weeklyMinimum(draft, weekFree)) + '/semana');
      if (q.maxPercentOfFree) parts.push('tope ' + q.maxPercentOfFree + ' % ≈ ' + time.formatDuration(q.maxPercentOfFree / 100 * avgDayFree) + ' en un día medio');
      mount(info, 'Tiempo libre próximos 7 días: ' + time.formatDuration(weekFree) + (parts.length ? ' · ' + parts.join(' · ') : ''));
      const others = s.lists.filter((l) => l.id !== draft.id);
      mount(warn, T.planner.quotaWarnings(others.concat([draft]), weekFree).map((w) => h('li', null, '⚠ ' + w)));
    }
    const field = (key, label, max) => h('label', { class: 'field' }, h('span', null, label),
      h('input', { class: 'input', type: 'number', min: 0, max: max || null, value: draft.quota[key] == null ? '' : draft.quota[key],
        oninput: (e) => { draft.quota[key] = e.target.value === '' ? null : Math.max(0, +e.target.value); refresh(); } }));
    refresh();
    const hasWin = T.availability.hasWindows(draft.timeWindows);
    const winBox = h('div', { class: hasWin ? '' : 'hidden' }, weeklyEditor(draft.timeWindows || {}, (w) => { draft.timeWindows = T.availability.hasWindows(w) ? w : null; }, 'lw'));
    return h('details', { open: !!(draft.quota.minMinutesPerWeek || draft.quota.minPercentOfFree || draft.quota.maxMinutesPerDay || draft.quota.maxPercentOfFree || hasWin) },
      h('summary', null, 'Cuotas del planificador y franjas preferidas'),
      h('p', { class: 'muted small' }, 'Mínimo: si rellenas minutos y %, se aplica el mayor. Máximo: se aplica el menor.'),
      h('div', { class: 'field-grid' }, field('minMinutesPerWeek', 'Mínimo (min/semana)'), field('minPercentOfFree', 'Mínimo (% del tiempo libre)', 100),
        field('maxMinutesPerDay', 'Máximo (min/día)'), field('maxPercentOfFree', 'Máximo (% del tiempo libre)', 100)),
      info, warn,
      h('label', { class: 'row', style: { marginTop: '.5rem' } }, h('input', { type: 'checkbox', checked: hasWin, onchange: (e) => { winBox.classList.toggle('hidden', !e.target.checked); if (!e.target.checked) draft.timeWindows = null; } }),
        'Franjas preferidas (fuera de ellas la lista se planifica con menos preferencia)'), winBox);
  }
  T.listForm.extraSections.push(quotaSection);

  T.availabilityEditor = { render, weeklyEditor, SHORT };
})();
