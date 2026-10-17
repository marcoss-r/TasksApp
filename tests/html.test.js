// Comprobaciones estáticas de las reglas file:// (PLAN 2.1) y de index.html.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const scriptsOf = (html) => [...html.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1]);

function walk(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name).split(path.sep).join('/')] : []);
}

for (const page of ['index.html', 'diagnostico.html']) {
  test(page + ': scripts clásicos existentes', () => {
    const attrs = scriptsOf(read(page));
    for (const a of attrs) {
      assert.ok(!/type\s*=\s*["']?module/.test(a), 'type=module prohibido: ' + a);
      const src = /src\s*=\s*"([^"]+)"/.exec(a);
      if (src) {
        assert.ok(!/^(https?:)?\/\//.test(src[1]), 'CDN prohibido: ' + src[1]);
        assert.ok(fs.existsSync(path.join(ROOT, src[1])), 'no existe: ' + src[1]);
      }
    }
  });
}

test('todo src/**/*.js está cargado en index.html', () => {
  const srcs = scriptsOf(read('index.html')).map((a) => (/src\s*=\s*"([^"]+)"/.exec(a) || [])[1]).filter(Boolean);
  for (const f of walk('src')) assert.ok(srcs.includes(f), 'falta <script> para ' + f);
  assert.equal(srcs[srcs.length - 1], 'src/main.js', 'main.js debe cargarse el último');
});

test('src/: sintaxis válida y sin APIs prohibidas en file://', () => {
  for (const f of walk('src')) {
    const code = read(f);
    assert.ok(!/^\s*(import|export)\s/m.test(code), f + ': import/export');
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|new\s+Worker|serviceWorker/.test(code), f + ': API prohibida');
    execFileSync(process.execPath, ['--check', path.join(ROOT, f)]);
  }
});
