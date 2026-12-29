// Обучение бегуна сцены Server Surfers: node tools/surf/train.mjs [поколений]
// Дорога и метод — в src/surf-game.js. Копии бегут на всех ядрах, снимки сети складываются в tools/surf/work,
// а в src/surf-data.js попадают три уровня из четырёх: первый, «с нуля», каждый раз случайный.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import vm from 'node:vm';

const file = (p) => new URL(p, import.meta.url);
globalThis.window = globalThis;
vm.runInThisContext(readFileSync(file('../../src/surf-game.js'), 'utf8'));
const S = window.SURF; // calm: сначала за лишние прыжки не наказываем, иначе сеть боится двигаться и так и не учится
function run1({ w, seeds, ticks, plain, calm }) {
  let gain = 0, hits = 0;
  for (const seed of seeds) {
    const r = S.random(seed), W = S.road({ rand: r, rules: plain ? { dense: 1, swift: 1 } : { dense: 0.8 + r() * 0.7, swift: 0.85 + r() * 0.4 }, from: plain ? 0 : r() * 120 });
    for (let i = 0; i < ticks; i++) W.step(w);
    gain += S.gain(W, calm); hits += W.hits;
  }
  return [gain / seeds.length, hits / seeds.length / (ticks * S.DT) * 60];
}

if (!isMainThread) parentPort.on('message', (jobs) => parentPort.postMessage(jobs.map(run1)));
else {
  const GENS = +process.argv[2] || 400, PAIRS = 48, CORES = Math.max(1, availableParallelism() - 2), pool = Array.from({ length: CORES }, () => new Worker(new URL(import.meta.url)));
  async function run(jobs) {
    const parts = pool.map((_, c) => jobs.filter((_, i) => i % CORES === c)), out = [];
    await Promise.all(pool.map((w, c) => new Promise((r) => { w.once('message', (res) => { res.forEach((v, i) => { out[i * CORES + c] = v; }); r(); }); w.postMessage(parts[c]); })));
    return out;
  }
  // Мерка: дороги, которых в учёбе не было, полторы минуты с разгоном, ударов в минуту
  const exam = async (w) => { const res = await run(Array.from({ length: 80 }, (_, i) => ({ w, seeds: [9e6 + i], ticks: 2700, plain: true }))); return res.reduce((s, r) => s + r[1], 0) / res.length; };
  mkdirSync(file('work/'), { recursive: true });
  const rand = S.random(6), L = S.student(S.newborn(rand)), shots = [], began = performance.now();
  for (let g = 0; g <= GENS; g++) {
    if (g < 40 ? g % 5 === 0 : g % 25 === 0) { const hits = await exam(L.w); shots.push({ g, hits, w: [...L.w] }); console.log(g, `ударов в минуту ${hits.toFixed(2)}, ${((performance.now() - began) / 1000).toFixed(0)} с`); writeFileSync(file('work/shots.json'), JSON.stringify(shots)); }
    const eps = S.noises(rand, PAIRS), seeds = Array.from({ length: 4 }, (_, i) => 1e5 + g * 10 + i);
    const res = await run(eps.flatMap((e) => [1, -1].map((s) => ({ w: S.mutant(L.w, e, s), seeds, ticks: 600, calm: Math.max(0, Math.min(1, (g - 60) / 100)) }))));
    S.improve(L, eps, res.map((r) => r[0]), 0.04 * (1 - 0.85 * g / GENS));
  }
  // «Отлично» — лучший снимок, остальные уровни — первые, что прошли половину и 85 % пути к нему
  const top = shots.reduce((a, b) => (b.hits < a.hits ? b : a)), way = (k) => shots.find((s) => s.hits <= shots[0].hits + (top.hits - shots[0].hits) * k), levels = [way(0.5), way(0.85), top];
  console.log('уровни:', levels.map((s) => `${s.g}: ${s.hits.toFixed(2)}`).join(', '));
  writeFileSync(file('../../src/surf-data.js'), `// Веса бегуна для сцены Server Surfers, по порядку уровней 2–4. Файл пишет tools/surf/train.mjs, руками не править.\nwindow.SURF_LEVELS = ${JSON.stringify(levels.map((s) => s.w.map((v) => +v.toFixed(4))))};\n`);
  process.exit(0);
}
