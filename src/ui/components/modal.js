// Diálogos modales: open, confirm, prompt, choice.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount } = T.dom;
  let stack = [];

  // actions: [{ label, primary, danger, onClick }] — onClick devuelve false para no cerrar
  function open(opts) {
    const root = document.getElementById('modal-root');
    const prevFocus = document.activeElement;
    let backdrop;
    const close = (value) => {
      backdrop.remove();
      stack = stack.filter((m) => m.backdrop !== backdrop);
      if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true });
      if (opts.onClose) opts.onClose(value);
    };
    const actions = (opts.actions || [{ label: 'Cerrar' }]).map((a) =>
      h('button', { class: 'btn' + (a.primary ? ' btn-primary' : '') + (a.danger ? ' btn-danger' : ''), type: 'button',
        onclick: async () => {
          if (!a.onClick) return close(a.value);
          const r = await a.onClick();
          if (r !== false) close(r === undefined ? a.value : r);
        } }, a.label));
    const titleId = 'modal-title-' + Date.now();
    const dialog = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
      h('h2', { id: titleId }, opts.title || ''), opts.body || null, h('div', { class: 'modal-actions' }, actions));
    backdrop = h('div', { class: 'modal-backdrop', onmousedown: (e) => { if (e.target === backdrop && opts.dismissable !== false) close(null); } }, dialog);
    backdrop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && opts.dismissable !== false) { e.stopPropagation(); close(null); }
      if (e.key === 'Tab') { // atrapar el foco dentro del diálogo
        const f = dialog.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
    root.appendChild(backdrop);
    stack.push({ backdrop, close });
    const first = dialog.querySelector('input, select, textarea') || dialog.querySelector('.btn-primary') || actions[0];
    if (first) first.focus();
    return { close, dialog };
  }

  function confirm(title, message, okLabel, danger) {
    return new Promise((resolve) => open({
      title, body: h('p', null, message), onClose: (v) => resolve(v === true),
      actions: [{ label: 'Cancelar', value: false }, { label: okLabel || 'Aceptar', primary: !danger, danger, value: true }]
    }));
  }
  // choice: varias opciones → devuelve value o null
  function choice(title, message, options) {
    return new Promise((resolve) => open({ title, body: typeof message === 'string' ? h('p', null, message) : message, onClose: (v) => resolve(v == null ? null : v), actions: options }));
  }
  function prompt(title, label, value, type) {
    const input = h('input', { class: 'input', type: type || 'text', value: value == null ? '' : value, 'aria-label': label });
    return new Promise((resolve) => {
      const m = open({ title, body: h('label', { class: 'field' }, h('span', null, label), input), onClose: (v) => resolve(v == null ? null : v),
        actions: [{ label: 'Cancelar', value: null }, { label: 'Aceptar', primary: true, onClick: () => input.value }] });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); m.close(input.value); } });
    });
  }
  const isOpen = () => stack.length > 0;
  T.modal = { open, confirm, prompt, choice, isOpen, mountBody: mount };
})();
