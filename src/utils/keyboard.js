// Atajos de teclado: N nueva tarea, / buscar, G mapa global, P planificador, Esc cerrar panel.
(function () {
  'use strict';
  const T = window.TaskMap;

  const typing = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

  function focusQuickAdd() {
    const qa = document.getElementById('quick-add');
    if (qa && !qa.disabled) { qa.focus(); return; }
    T.app.go('#/my-day');
    setTimeout(() => { const q = document.getElementById('quick-add'); if (q) q.focus(); }, 50);
  }

  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      if (T.modal.isOpen()) return; // el modal gestiona su Esc
      const a = document.activeElement;
      if (a && a.id === 'global-search' && a.value) { a.value = ''; T.app.go('#/my-day'); a.blur(); return; }
      if (T.ui.selectedTaskId) { T.app.selectTask(null); return; }
      if (typing(a)) a.blur();
      return;
    }
    if (typing(e.target) || T.modal.isOpen()) return;
    const k = e.key.toLowerCase();
    if (k === 'n') { e.preventDefault(); focusQuickAdd(); }
    else if (e.key === '/') { e.preventDefault(); const s = document.getElementById('global-search'); s.focus(); s.select(); }
    else if (k === 'g') { e.preventDefault(); T.app.go('#/map'); }
    else if (k === 'p') { e.preventDefault(); T.app.go('#/planner'); }
  }

  T.keyboard = { init: () => document.addEventListener('keydown', onKey) };
})();
