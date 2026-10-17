// Prueba de humo con Chrome headless + DevTools Protocol, abriendo la página desde file://.
// Uso: node tools/smoke.js [pagina.html] [query] [esperaMs]
// Muestra errores de consola y excepciones. Si la página expone window.__selftestDone / __selftestResult
// (ver src/dev/selftest.js, se activa con ?selftest), espera a que termine e imprime el resultado.
// Usa un perfil temporal nuevo: no toca los datos reales.
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { pathToFileURL } = require('node:url');

const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!chrome) { console.log('Chrome no encontrado; prueba de humo omitida'); process.exit(0); }
const page = process.argv[2] || 'index.html';
const url = pathToFileURL(path.join(__dirname, '..', page)).href + (process.argv[3] || '');
const waitMs = +(process.argv[4] || 4000);
const port = 9300 + Math.floor(Math.random() * 500);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'taskmap-smoke-'));
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function main() {
  let targets;
  for (let i = 0; i < 50 && !targets; i++) { await sleep(200); try { targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); } catch (e) { /* aún arrancando */ } }
  const target = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map(); const problems = []; const logs = [];
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    if (msg.method === 'Runtime.exceptionThrown') { const d = msg.params.exceptionDetails; problems.push('EXCEPCIÓN: ' + ((d.exception && d.exception.description) || d.text) + ' @' + d.url + ':' + d.lineNumber); }
    if (msg.method === 'Runtime.consoleAPICalled') {
      const text = msg.params.args.map((a) => a.value !== undefined ? a.value : a.description).join(' ');
      if (msg.params.type === 'error') problems.push('console.error: ' + text); else logs.push(msg.params.type + ': ' + text);
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') problems.push('LOG: ' + msg.params.entry.text + ' ' + (msg.params.entry.url || ''));
  });
  const send = (method, params) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const evaluate = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.result.value;
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Page.navigate', { url });
  await sleep(waitMs);
  if (await evaluate('typeof window.__selftestDone !== "undefined"')) {
    for (let i = 0; i < 300 && !(await evaluate('window.__selftestDone')); i++) await sleep(200);
    console.log('SELFTEST:\n' + (await evaluate('window.__selftestResult')));
  }
  if (process.env.EVAL) console.log('EVAL:', JSON.stringify(await evaluate(process.env.EVAL)));
  if (process.env.SHOT) { // SHOT=archivo.png [SHOT_EVAL=js a ejecutar antes]
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    if (process.env.SHOT_EVAL) { await evaluate(process.env.SHOT_EVAL); await sleep(1500); }
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(process.env.SHOT, Buffer.from(shot.result.data, 'base64'));
  }
  if (process.env.VERBOSE) logs.forEach((l) => console.log(l));
  problems.forEach((p) => console.log(p));
  console.log(problems.length ? problems.length + ' errores de consola' : 'Sin errores de consola');
  ws.close();
  return problems.length;
}
main().then((n) => finish(n ? 1 : 0), (e) => { console.error(e); finish(1); });
function finish(code) { proc.kill(); setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* bloqueado */ } process.exit(code); }, 500); }
