// Превью для меню: node tools/previews.mjs [id,id,...] — без списка снимает только недостающие, all — все заново.
// Открывает скрытый Edge, показывает каждую сцену дважды и оставляет более удачный кадр. Нужен Node 22+.
import { spawn, execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'previews'), arg = process.argv[2];
const EDGE = process.env.EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', WORKERS = 3;
mkdirSync(out, { recursive: true });

const SHOOT = `window.shoot = (id) => {
  const small = (c, w, h) => { const o = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = o.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return [o, g]; };
  const AT = { 'dream-loop': 0.3, 'dream-skips': 0.3, 'dream-sines': 0.3, ebru: 0.9, ferrofluid: 0.7, script: 0.8, margolus: 0.065, crystal: 0.27, maze: 0.75, cracks: 0.34, ivy: 0.62, roots: 0.45, coral: 0.6, 'living-cell': 0.71, hide: 0.15, garden: 0.42, neurotale: 0.06, 'coal-flight': 0.3, 'server-surf': 0.24, 'mine-brawl': 0.28, 'spike-eye': 0.9, blotto: 0.4, 'three-body': 0.22, salesman: 0.72, grover: 0.53, 'light-speed': 0.42, weaver: 0.72, neurovirus: 0.5, 'kuhn-poker': 0.12, 'ship-search': 0.2, secretary: 0.55, transport: 0.37 }, TRIES = { 'lightning-storm': 8, crystal: 4, lenia: 4, langton: 4 }; // где искать лучший кадр и сколько раз
  let best = null, top = -1e9; const sim = SCENES.some((x) => x.id === id);
  for (let k = 0; k < (TRIES[id] || 2); k++) {
    const [o] = small(debugShow(id, AT[id] || (sim ? 0.55 : 0.4), 24, 1, true).canvas, 304, 171), d = small(o, 48, 27)[1].getImageData(0, 0, 48, 27).data;
    let m = 0, q = 0, sat = 0; const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { const l = (d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1) / 255; m += l / n; q += l * l / n; sat += (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])) / 255 / n; }
    const score = 2 * Math.sqrt(Math.max(0, q - m * m)) + 0.6 * sat - 3 * Math.max(0, 0.14 - m) - 2 * Math.max(0, m - 0.6); // контраст и цвет, но не слишком темно и не пересвечено
    if (score > top) { top = score; best = o; }
  }
  return best.toDataURL('image/webp', 0.8).split(',')[1];
}`;

async function browser(k) {
  const port = 9361 + k;
  const p = spawn(EDGE, ['--headless=new', `--user-data-dir=${join(tmpdir(), 'fractal-previews-' + k)}`, '--no-first-run', `--remote-debugging-port=${port}`, '--window-size=1280,720', '--enable-gpu', '--use-angle=d3d11', pathToFileURL(join(root, 'index.html')).href], { stdio: 'ignore' });
  let page = null;
  for (let i = 0; i < 40 && !page; i++) { await sleep(250); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch { /* ещё запускается */ } }
  const ws = new WebSocket(page.webSocketDebuggerUrl), wait = new Map(); let n = 0;
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); } };
  const send = (method, params = {}) => new Promise((r) => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await sleep(1500);
  return {
    async run(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
    async close() { await Promise.race([send('Browser.close'), sleep(1000)]); try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* уже закрыт */ } },
  };
}

let queue = arg && arg !== 'all' ? arg.split(',') : null;
const first = await browser(0);
if (!queue) queue = (await first.run('[...FRACTALS, ...SCENES].map((x) => x.id)')).filter((id) => arg === 'all' || !existsSync(join(out, id + '.webp')));
const total = queue.length; let done = 0;
const rest = await Promise.all(Array.from({ length: Math.min(WORKERS, total) - 1 }, (_, k) => browser(k + 1)));
await Promise.all([first, ...rest].map(async (b) => {
  await b.run(SHOOT + '; 0');
  for (let id; (id = queue.shift());) {
    try { writeFileSync(join(out, id + '.webp'), Buffer.from(await b.run(`shoot(${JSON.stringify(id)})`), 'base64')); console.log(`${++done}/${total} ${id}`); } catch (e) { console.log(`${id}: ${e.message.slice(0, 300)}`); }
  }
  await b.close();
}));
process.exit(0);
