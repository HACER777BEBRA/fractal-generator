// Обучение героя сцены «Полёт в космосе»: node tools/hero/train.mjs [поколений]
// Полёт и метод — в src/hero-game.js. Копии летают на всех ядрах, снимки сети складываются в tools/hero/work,
// а в src/hero-data.js попадают три уровня из четырёх: первый, «с нуля», каждый раз случайный.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import vm from 'node:vm';

const file = (p) => new URL(p, import.meta.url);
globalThis.window = globalThis;
vm.runInThisContext(readFileSync(file('../../src/hero-game.js'), 'utf8'));
const H = window.HERO, SHAPES = [0.5, 1, 1.6, 1.78, 1.78, 2.2];
function fly({ w, seeds, ticks }) {
  let gain = 0, hits = 0;
  for (const seed of seeds) {
    const r = H.random(seed), W = H.space({ asp: SHAPES[seed % SHAPES.length], rand: r, rules: { dense: 0.8 + r() * 0.9, swift: 0.85 + r() * 0.4 } });
    for (let i = 0; i < ticks; i++) W.step(w);
    gain += H.gain(W); hits += W.hits;
  }
  return [gain / seeds.length, hits / seeds.length / (ticks * H.DT) * 60];
}

if (!isMainThread) parentPort.on('message', (jobs) => parentPort.postMessage(jobs.map(fly)));
else {
  const GENS = +process.argv[2] || 400, PAIRS = 44, CORES = Math.max(1, availableParallelism() - 2), pool = Array.from({ length: CORES }, () => new Worker(new URL(import.meta.url)));
  async function run(jobs) {
    const parts = pool.map((_, c) => jobs.filter((_, i) => i % CORES === c)), out = [];
    await Promise.all(pool.map((w, c) => new Promise((r) => { w.once('message', (res) => { res.forEach((v, i) => { out[i * CORES + c] = v; }); r(); }); w.postMessage(parts[c]); })));
    return out;
  }
  // Мерка: полёты, которых в учёбе не было, ударов в минуту
  const exam = async (w) => { const res = await run(Array.from({ length: 60 }, (_, i) => ({ w, seeds: [9e6 + i], ticks: 1800 }))); return res.reduce((s, r) => s + r[1], 0) / res.length; };
  mkdirSync(file('work/'), { recursive: true });
  const rand = H.random(20261229), L = H.student(H.newborn(rand)), shots = [];
  for (let g = 0; g <= GENS; g++) {
    if (g < 40 ? g % 5 === 0 : g % 25 === 0) { const hits = await exam(L.w); shots.push({ g, hits, w: [...L.w] }); console.log(g, `ударов в минуту ${hits.toFixed(2)}`); writeFileSync(file('work/shots.json'), JSON.stringify(shots)); }
    const eps = H.noises(rand, PAIRS), seeds = Array.from({ length: 4 }, (_, i) => 1e5 + g * 10 + i);
    const res = await run(eps.flatMap((e) => [1, -1].map((s) => ({ w: H.mutant(L.w, e, s), seeds, ticks: 600 }))));
    H.improve(L, eps, res.map((r) => r[0]), 0.04 * (1 - 0.8 * g / GENS));
  }
  // «Отлично» — лучший снимок, остальные уровни — первые, что прошли половину и четыре пятых пути к нему
  const top = shots.reduce((a, b) => (b.hits < a.hits ? b : a)), way = (k) => shots.find((s) => s.hits <= shots[0].hits + (top.hits - shots[0].hits) * k), levels = [way(0.5), way(0.8), top];
  console.log('уровни:', levels.map((s) => `${s.g}: ${s.hits.toFixed(2)}`).join(', '));
  writeFileSync(file('../../src/hero-data.js'), `// Веса героя для сцены «Полёт в космосе», по порядку уровней 2–4. Файл пишет tools/hero/train.mjs, руками не править.\nwindow.HERO_LEVELS = ${JSON.stringify(levels.map((s) => s.w.map((v) => +v.toFixed(4))))};\n`);
  process.exit(0);
}
