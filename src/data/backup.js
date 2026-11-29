// Copias de seguridad: archivo de datos vinculado (File System Access API), exportar/importar JSON manual.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount, debounce } = T.dom;
  const MAIN_NAME = 'taskmap-data.json';
  const DAILY_RE = /^taskmap-\d{4}-\d{2}-\d{2}\.json$/;
  const KEEP_DAILY = 14;
  const fsSupported = () => typeof window.showSaveFilePicker === 'function';

  let handle = null;        // FileSystemFileHandle | FileSystemDirectoryHandle
  let connected = false;    // permiso concedido en esta sesión
  let status = 'none';      // none | offline | saving | saved | error
  let lastSavedAt = null, lastError = null;
  let writing = Promise.resolve();
  let suppressNextWrite = false;

  const isDir = () => handle && handle.kind === 'directory';
  const targetName = () => (handle ? handle.name + (isDir() ? '/' + MAIN_NAME : '') : '');

  function setStatus(s, err) { status = s; lastError = err || null; renderStatus(); }

  function renderStatus() {
    const el = document.getElementById('file-status');
    if (!el) return;
    el.className = 'file-status ' + status;
    const labels = {
      none: ['save', 'Sin archivo de datos', 'Vincula un archivo para no perder datos'],
      offline: ['warning', 'Sin conexión con el archivo', 'Chrome necesita que vuelvas a conceder permiso'],
      saving: ['timer', 'Guardando…', targetName()],
      saved: ['check', 'Guardado en archivo', targetName() + (lastSavedAt ? ' · ' + new Date(lastSavedAt).toLocaleTimeString() : '')],
      error: ['warning', 'Error al guardar', lastError || '']
    }[status];
    const kids = [h('span', { title: labels[2] }, T.icon(labels[0]), labels[1])];
    if (status === 'offline' || status === 'error') kids.push(h('button', { class: 'btn btn-sm', onclick: reconnect }, status === 'offline' ? 'Reconectar archivo de datos' : 'Reintentar'));
    if (status === 'none' && fsSupported()) kids.push(h('button', { class: 'btn btn-sm', onclick: wizard }, 'Vincular'));
    mount(el, kids);
  }

  // ---------- Lectura / escritura del destino ----------
  async function mainFileHandle(create) { return isDir() ? handle.getFileHandle(MAIN_NAME, { create }) : handle; }

  async function readTarget() {
    let fh;
    try { fh = await mainFileHandle(false); } catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
    const text = await (await fh.getFile()).text();
    if (!text.trim()) return null;
    return JSON.parse(text);
  }

  async function writeFile(fh, json) { const w = await fh.createWritable(); await w.write(json); await w.close(); }

  async function writeTarget(json) {
    await writeFile(await mainFileHandle(true), json);
    if (isDir()) { // copia diaria rotativa
      await writeFile(await handle.getFileHandle('taskmap-' + T.time.todayISO() + '.json', { create: true }), json);
      const daily = [];
      for await (const name of handle.keys()) if (DAILY_RE.test(name)) daily.push(name);
      daily.sort();
      for (const name of daily.slice(0, Math.max(0, daily.length - KEEP_DAILY))) await handle.removeEntry(name);
    }
  }

  function writeNow() {
    if (!handle || !connected) { if (handle) setStatus('offline'); return Promise.resolve(false); }
    writing = writing.then(async () => {
      setStatus('saving');
      try {
        await writeTarget(JSON.stringify(T.store.snapshot(), null, 1));
        lastSavedAt = Date.now();
        setStatus('saved');
        return true;
      } catch (e) {
        console.error(e);
        if (e.name === 'NotAllowedError' || e.name === 'SecurityError') { connected = false; setStatus('offline'); }
        else setStatus('error', e.message);
        return false;
      }
    });
    return writing;
  }
  const scheduleWrite = debounce(writeNow, 3000);

  // ---------- Vincular / reconectar ----------
  async function rememberHandle(hd) {
    handle = hd; connected = true;
    await T.db.setMeta('linkedHandle', hd);
  }
  const JSON_TYPES = [{ description: 'Datos de TaskMap (JSON)', accept: { 'application/json': ['.json'] } }];

  async function linkNewFile() {
    try {
      const hd = await window.showSaveFilePicker({ suggestedName: MAIN_NAME, types: JSON_TYPES });
      await rememberHandle(hd);
      await writeNow();
      T.toast.show('Archivo de datos vinculado: ' + hd.name);
      return true;
    } catch (e) { if (e.name !== 'AbortError') T.toast.error(e.message); return false; }
  }
  async function linkExistingFile() {
    try {
      const [hd] = await window.showOpenFilePicker({ types: JSON_TYPES, multiple: false, mode: 'readwrite' });
      await rememberHandle(hd);
      let p = await hd.queryPermission({ mode: 'readwrite' });
      if (p !== 'granted') { try { p = await hd.requestPermission({ mode: 'readwrite' }); } catch (e) { /* sin gesto: se reconecta después */ } }
      connected = p === 'granted';
      await syncFromTarget(true); // la lectura funciona aunque falte el permiso de escritura
      return true;
    } catch (e) { if (e.name !== 'AbortError') T.toast.error(e.message); return false; }
  }
  async function linkFolder() {
    try {
      const hd = await window.showDirectoryPicker({ mode: 'readwrite', id: 'taskmap' });
      await rememberHandle(hd);
      await syncFromTarget(true);
      T.toast.show('Carpeta vinculada: ' + hd.name + ' (copia diaria, se conservan ' + KEEP_DAILY + ')');
      return true;
    } catch (e) { if (e.name !== 'AbortError') T.toast.error(e.message); return false; }
  }
  async function unlink() {
    handle = null; connected = false;
    await T.db.delMeta('linkedHandle');
    setStatus('none');
  }

  // Requiere gesto del usuario (clic en «Reconectar»)
  async function reconnect() {
    if (!handle) return wizard();
    try {
      const p = await handle.requestPermission({ mode: 'readwrite' });
      if (p !== 'granted') { setStatus('offline'); return; }
      connected = true;
      await syncFromTarget(false);
    } catch (e) { setStatus('error', e.message); }
  }

  // Compara el archivo con IndexedDB y ofrece cargar si el archivo es más reciente.
  async function syncFromTarget(userPicked) {
    let data;
    try { data = await readTarget(); } catch (e) { setStatus('error', 'No se pudo leer el archivo: ' + e.message); return; }
    if (!data) return writeNow();
    const errors = T.model.validateData(data);
    if (errors.length) { setStatus('error', 'El archivo no es válido'); T.toast.error('El archivo vinculado no es válido: ' + errors[0]); return; }
    const fileTime = Date.parse(data.updatedAt || 0) || 0;
    const localTime = Date.parse(T.store.getState().updatedAt || 0) || 0;
    const fileHasData = data.lists.length || data.tasks.length;
    if (fileHasData && (T.store.isEmpty() || fileTime > localTime)) {
      const choice = await T.modal.choice('Cargar desde el archivo de datos',
        h('div', null,
          h('p', null, T.store.isEmpty() ? 'Los datos del navegador están vacíos, pero el archivo vinculado contiene datos.' : 'El archivo vinculado es más reciente que los datos del navegador.'),
          h('p', { class: 'muted small' }, 'Archivo: ' + data.lists.length + ' listas, ' + data.tasks.length + ' tareas · actualizado ' + fmt(data.updatedAt)),
          T.store.isEmpty() ? null : h('p', { class: 'muted small' }, 'Navegador: ' + T.store.getState().lists.length + ' listas, ' + T.store.getState().tasks.length + ' tareas · actualizado ' + fmt(T.store.getState().updatedAt))),
        [{ label: 'Mantener los del navegador', value: 'local' }, { label: 'Cargar desde el archivo', primary: true, value: 'file' }]);
      if (choice === 'file') {
        suppressNextWrite = true;
        await T.store.replaceAll(data);
        lastSavedAt = Date.now();
        setStatus('saved');
        T.toast.show('Datos cargados desde ' + targetName());
        return;
      }
      if (choice === 'local') return writeNow();
      setStatus(connected ? 'saved' : 'offline');
      return;
    }
    if (localTime > fileTime || userPicked) return writeNow();
    lastSavedAt = fileTime; setStatus('saved');
  }
  const fmt = (iso) => (iso ? new Date(iso).toLocaleString() : 'desconocido');

  // ---------- Asistente de primer arranque ----------
  function wizard() {
    if (!fsSupported()) {
      return T.modal.open({ title: 'Copia de seguridad', body: h('p', null, 'Este navegador no permite vincular un archivo. Usa Ajustes → Copias de seguridad → Exportar con regularidad.') });
    }
    const body = h('div', { class: 'stack' },
      h('p', null, 'TaskMap guarda tus datos en el navegador, pero se pierden si borras los datos de navegación de Chrome. Vincula un archivo JSON de tu disco (p. ej. Documentos/TaskMap/taskmap-data.json) como copia principal: se actualiza solo tras cada cambio.'),
      h('p', { class: 'muted small' }, 'Si ya tenías un archivo de TaskMap, elígelo para restaurar tus datos. En cada sesión Chrome pedirá volver a conceder permiso con el botón «Reconectar archivo de datos».'));
    return T.modal.open({
      title: 'Archivo de datos', body,
      actions: [
        { label: 'Ahora no', onClick: () => { T.db.setMeta('wizardDismissed', true); } },
        { label: 'Vincular carpeta…', onClick: () => linkFolder() },
        { label: 'Elegir archivo existente…', onClick: () => linkExistingFile() },
        { label: 'Crear archivo nuevo…', primary: true, onClick: () => linkNewFile() }
      ]
    });
  }

  // ---------- Exportar / importar manual ----------
  function exportDownload() {
    const blob = new Blob([JSON.stringify(T.store.snapshot(), null, 1)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'taskmap-backup-' + T.time.todayISO() + '.json' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  // Devuelve { data } o { errors }
  function parseBackup(text) {
    let data;
    try { data = JSON.parse(text); } catch (e) { return { errors: ['JSON no válido: ' + e.message] }; }
    const errors = T.model.validateData(data);
    if (errors.length) return { errors };
    try { return { data: T.migrations.migrate(data) }; } catch (e) { return { errors: [e.message] }; }
  }
  function importPick() {
    const input = h('input', { type: 'file', accept: '.json,application/json', class: 'hidden' });
    input.addEventListener('change', async () => {
      const file = input.files[0]; input.remove();
      if (file) importText(await file.text(), file.name);
    });
    document.body.appendChild(input); input.click();
  }
  async function importText(text, name) {
    const r = parseBackup(text);
    if (r.errors) {
      return T.modal.open({ title: 'No se puede importar', body: h('div', null, h('p', null, name + ' no es una copia válida de TaskMap:'), h('ul', { class: 'warning-list' }, r.errors.slice(0, 10).map((e) => h('li', null, e)))) });
    }
    const s = T.store.getState(), d = r.data;
    const ok = await T.modal.confirm('Importar copia de seguridad',
      'Vista previa de «' + name + '»: ' + d.lists.length + ' listas, ' + d.tasks.length + ' tareas (actualizado ' + fmt(d.updatedAt) +
      '). Se sustituirán los datos actuales (' + s.lists.length + ' listas, ' + s.tasks.length + ' tareas).', 'Importar y sobrescribir', true);
    if (!ok) return;
    await T.store.replaceAll(d);
    T.toast.show('Copia importada');
    writeNow();
  }

  // ---------- Sección en Ajustes ----------
  function renderSettings(el) {
    const fs = fsSupported();
    mount(el,
      h('h2', null, 'Copias de seguridad'),
      h('p', { class: 'muted' }, 'El archivo vinculado es la copia principal: los datos del navegador se pierden si borras los datos de navegación.'),
      h('div', { class: 'card stack' },
        h('div', null, h('strong', null, 'Archivo de datos: '), handle ? targetName() + (isDir() ? ' (carpeta con copia diaria, últimas ' + KEEP_DAILY + ')' : '') : 'ninguno',
          h('span', { class: 'muted small' }, handle ? ' · ' + (connected ? 'conectado' : 'sin permiso en esta sesión') : '')),
        fs ? h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: async () => { await linkNewFile(); T.app.refresh(); } }, 'Crear archivo nuevo…'),
          h('button', { class: 'btn', onclick: async () => { await linkExistingFile(); T.app.refresh(); } }, 'Elegir archivo existente…'),
          h('button', { class: 'btn', onclick: async () => { await linkFolder(); T.app.refresh(); } }, 'Vincular carpeta…'),
          handle && !connected ? h('button', { class: 'btn btn-primary', onclick: async () => { await reconnect(); T.app.refresh(); } }, 'Reconectar archivo de datos') : null,
          handle && connected ? h('button', { class: 'btn', onclick: () => writeNow() }, 'Guardar ahora') : null,
          handle ? h('button', { class: 'btn btn-danger', onclick: async () => { await unlink(); T.app.refresh(); } }, 'Desvincular') : null)
          : h('p', { class: 'muted' }, 'Este navegador no admite File System Access. Usa exportar/importar.')),
      h('div', { class: 'card row', style: { marginTop: '1rem' } },
        h('button', { class: 'btn', onclick: exportDownload }, T.icon('download'), 'Exportar JSON'),
        h('button', { class: 'btn', onclick: importPick }, T.icon('upload'), 'Importar JSON…'),
        h('span', { class: 'muted small' }, 'La importación muestra una vista previa antes de sobrescribir.')));
  }

  async function init() {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    T.store.subscribe((kind) => {
      if (suppressNextWrite && kind === 'replace') { suppressNextWrite = false; return; }
      if (handle) { if (connected) { setStatus('saving'); scheduleWrite(); } else setStatus('offline'); }
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && scheduleWrite.pending()) scheduleWrite.flush(); });
    try { handle = (await T.db.getMeta('linkedHandle')) || null; } catch (e) { handle = null; }
    if (handle && !handle.queryPermission) handle = null;
    if (!handle) {
      setStatus('none');
      if (T.store.isEmpty() && !(await T.db.getMeta('wizardDismissed')) && !/[?&]selftest\b/.test(location.search)) wizard();
      return;
    }
    let p = 'prompt';
    try { p = await handle.queryPermission({ mode: 'readwrite' }); } catch (e) { /* handle obsoleto */ }
    if (p === 'granted') { connected = true; await syncFromTarget(false); }
    else setStatus('offline');
  }

  T.backup = { init, wizard, reconnect, linkNewFile, linkExistingFile, linkFolder, unlink, writeNow, exportDownload, importPick, importText, parseBackup, renderSettings, status: () => status };
})();
