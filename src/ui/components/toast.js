// Avisos breves con acción opcional (p. ej. «Deshacer»).
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h } = T.dom;
  function show(msg, opts) {
    opts = opts || {};
    const box = document.getElementById('toasts');
    if (!box) return;
    const el = h('div', { class: 'toast' + (opts.error ? ' error' : ''), role: opts.error ? 'alert' : 'status' }, h('span', null, msg));
    const close = () => el.remove();
    if (opts.action) el.appendChild(h('button', { onclick: () => { close(); opts.action.fn(); } }, opts.action.label));
    el.appendChild(h('button', { 'aria-label': 'Cerrar aviso', onclick: close }, '×'));
    box.appendChild(el);
    setTimeout(close, opts.timeout || (opts.action ? 7000 : 3500));
  }
  T.toast = { show, error: (msg) => show(msg, { error: true, timeout: 8000 }) };
})();
