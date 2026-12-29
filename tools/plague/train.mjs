// Обучение вируса для сцены «Нейровирус»: node tools/plague/train.mjs [поколений]
// Правила и метод — в src/plague-game.js. Партии идут на всех ядрах, снимки сети складываются в tools/plague/work,
// а в src/plague-data.js попадают три уровня из четырёх: первый, «с нуля», каждый раз случайный.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import vm from 'node:vm';

const file = (p) => new URL(p, import.meta.url);
globalThis.window = globalThis;
vm.runInThisContext(readFileSync(file('../../src/plague-game.js'), 'utf8'));
const P = window.PLAGUE;
function play({ w, seeds }) { let gain = 0, win = 0; for (const seed of seeds) { const G = P.game({ rand: P.random(seed), w }); while (!G.over) P.step(G); gain += P.gain(G); win += G.over === 2 ? 1 : 0; } return [gain / seeds.length, win / seeds.length]; }

if (!isMainThread) parentPort.on('message', (jobs) => parentPort.postMessage(jobs.map(play)));
else {
  const GENS = +process.argv[2] || 600, PAIRS = 60, GAMES = 6, CORES = Math.max(1, availableParallelism() - 1), pool = Array.from({ length: CORES }, () => new Worker(new URL(import.meta.url)));
  async function run(jobs) {
    const out = []; await Promise.all(pool.map((w, c) => new Promise((r) => { w.once('message', (res) => { res.forEach((v, i) => { out[i * CORES + c] = v; }); r(); }); w.postMessage(jobs.filter((_, i) => i % CORES === c)); }))); return out;
  }
  const exam = async (w) => { const res = await run(Array.from({ length: 300 }, (_, i) => ({ w, seeds: [9e6 + i] }))); return [0, 1].map((k) => res.reduce((s, r) => s + r[k], 0) / res.length); };
  mkdirSync(file('work/'), { recursive: true });
  const rand = P.random(20261229), L = P.student(P.newborn(rand)), shots = [];
  for (let g = 0; g <= GENS; g++) {
    if (g < 40 ? g % 5 === 0 : g % 25 === 0) { const [gain, win] = await exam(L.w); shots.push({ g, gain, win, w: [...L.w] }); console.log(g, `награда ${gain.toFixed(3)}, побед ${(win * 100).toFixed(0)} %`); writeFileSync(file('work/shots.json'), JSON.stringify(shots)); }
    const eps = P.noises(rand, PAIRS), seeds = Array.from({ length: GAMES }, (_, i) => 1e5 + g * GAMES + i);
    const res = await run(eps.flatMap((e) => [1, -1].map((s) => ({ w: P.mutant(L.w, e, s), seeds }))));
    P.improve(L, eps, res.map((r) => r[0]), 0.04 * (1 - 0.8 * g / GENS));
  }
  // «Отлично» — лучший снимок, остальные уровни — первые, что прошли треть и две трети пути к нему
  const top = shots.reduce((a, b) => (b.gain > a.gain ? b : a)), way = (k) => shots.find((s) => s.gain >= shots[0].gain + (top.gain - shots[0].gain) * k), levels = [way(0.33), way(0.67), top];
  console.log('уровни:', levels.map((s) => `${s.g}: ${s.gain.toFixed(3)}, ${(s.win * 100).toFixed(0)} %`).join('; '));
  writeFileSync(file('../../src/plague-data.js'), `// Веса сети для сцены «Нейровирус», по порядку уровней 2–4. Файл пишет tools/plague/train.mjs, руками не править.\nwindow.PLAGUE_LEVELS = ${JSON.stringify(levels.map((s) => s.w.map((v) => +v.toFixed(3))))};\n`);
  process.exit(0);
}
