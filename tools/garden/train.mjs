// Обучение сцены «Нейронки против растений»: node tools/garden/train.mjs [поколений]
// Взять уровни из готовых снимков, без обучения: node tools/garden/train.mjs pick 20,40,100 20,40,100 — номера поколений растений и роботов
// Игра и метод — в src/garden-game.js. Стороны учатся друг против друга, в том числе против прошлых версий соперника и игрока по правилам,
// иначе они ходят по кругу и забывают, как бороться со старыми уловками. Снимки складываются в tools/garden/work,
// в src/garden-data.js попадают уровни 2–4 каждой стороны: первый, «с нуля», каждый раз случайный.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import vm from 'node:vm';
import { rules } from './rules.mjs';

const file = (p) => new URL(p, import.meta.url);
globalThis.window = globalThis;
vm.runInThisContext(readFileSync(file('../../src/garden-game.js'), 'utf8'));
const H = window.GARDEN;
// Примерить баланс, не трогая игру и веса: GARDEN_TUNE='{"spit":{"hit":30}}', GARDEN_CORES — сколько ядер занять
const TUNE = JSON.parse(process.env.GARDEN_TUNE || 'null');
if (TUNE) Object.assign(H.RULES, TUNE.rules); if (TUNE) for (const k of H.KINDS.flat()) Object.assign(k, TUNE[k.id]);
const mind = (m) => (m === 'rules' ? rules(H) : m);
// Каждая пара [растения, роботы] играет партию с данным сидом
function play({ pairs, seeds, count }) {
  return pairs.map(([a, b], i) => { let out; const made = {}, seen = new Set(), G = H.match({ rand: H.random(seeds[i]), brains: [mind(a), mind(b)], after: (G) => { out = { worth: H.worth(G), win: G.over.win, clock: G.over.clock }; } }); while (!out) { G.step(); if (count) for (const u of G.units) if (!seen.has(u.id)) { seen.add(u.id); made[u.k.id] = (made[u.k.id] || 0) + 1; } } return { ...out, made }; });
}

const save = (levels) => writeFileSync(file('../../src/garden-data.js'), `// Веса обученных сетей для сцены «Нейронки против растений»: [растения, роботы], у каждой стороны уровни 2–4. Файл пишет tools/garden/train.mjs, руками не править.\nwindow.GARDEN_LEVELS = ${JSON.stringify(levels)};\n`);

if (!isMainThread) parentPort.on('message', (job) => parentPort.postMessage(play(job)));
else if (process.argv[2] === 'pick') {
  const shots = JSON.parse(readFileSync(file('work/shots.json'), 'utf8'));
  save([0, 1].map((r) => process.argv[3 + r].split(',').map((g) => shots.find((s) => s.g === +g).w[r].map((v) => +v.toFixed(4)))));
} else {
  const GENS = +process.argv[2] || 300, PAIRS = 64, GAMES = 4, CORES = +process.env.GARDEN_CORES || Math.max(1, availableParallelism() - 4), pool = Array.from({ length: CORES }, () => new Worker(new URL(import.meta.url)));
  async function run(pairs, seeds, count) {
    const size = 16, jobs = [], out = []; for (let i = 0; i < pairs.length; i += size) jobs.push({ pairs: pairs.slice(i, i + size), seeds: seeds.slice(i, i + size), count }); let next = 0;
    await Promise.all(pool.map(async (w) => { while (next < jobs.length) { const i = next++; w.postMessage(jobs[i]); out[i] = await new Promise((r) => w.once('message', r)); } }));
    return out.flat();
  }
  const duel = async (a, b, n = 200) => { const res = await run(Array.from({ length: n }, () => [a, b]), Array.from({ length: n }, (_, i) => 9000 + i), true), made = {}; for (const r of res) for (const k in r.made) made[k] = (made[k] || 0) + r.made[k] / n; return { made: Object.entries(made).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' '), win: res.filter((r) => r.win === 0).length / n, worth: res.reduce((s, r) => s + r.worth, 0) / n }; };
  mkdirSync(file('work/'), { recursive: true });
  const rand = H.random(20261229), L = [0, 1].map(() => H.student(H.newborn(rand))), shots = [];
  console.log('по правилам друг с другом: растения побеждают', (await duel('rules', 'rules')).win.toFixed(2));
  for (let g = 0; g <= GENS; g++) {
    if (g < 40 ? g % 5 === 0 : g % 20 === 0) {
      const w = L.map((l) => [...l.w]), a = await duel(w[0], 'rules'), b = await duel('rules', w[1]), c = await duel(w[0], w[1]); shots.push({ g, w, score: [a.worth, -b.worth], win: [a.win, 1 - b.win] });
      console.log(g, `растения против правил: ${a.win.toFixed(2)}  роботы против правил: ${(1 - b.win).toFixed(2)}  между собой, растения: ${c.win.toFixed(2)}  ${c.made}`); if (!TUNE) writeFileSync(file('work/shots.json'), JSON.stringify(shots));
    }
    for (const r of [0, 1]) {
      const eps = H.noises(rand, PAIRS), minds = eps.flatMap((e) => [H.mutant(L[r].w, e, 1), H.mutant(L[r].w, e, -1)]), games = [], seeds = [];
      for (let j = 0; j < GAMES; j++) { const foe = j < 2 ? L[1 - r].w : j === 2 ? shots[Math.floor(rand() * shots.length)].w[1 - r] : 'rules'; minds.forEach((m, i) => { games.push(r ? [foe, m] : [m, foe]); seeds.push(1e5 + g * 1000 + r * 500 + j * 100 + (i >> 1)); }); }
      const res = await run(games, seeds), gain = new Array(minds.length).fill(0); res.forEach((o, i) => { gain[i % minds.length] += o.worth * (r ? -1 : 1); });
      H.improve(L[r], eps, gain, 0.04 * (1 - 0.7 * g / GENS));
    }
  }
  // Последний уровень — лучший против всех: правил и поздних снимков соперника. Остальные — первые, что прошли треть и две трети пути
  const late = shots.slice(-6), levels = [];
  for (const r of [0, 1]) {
    for (const s of late) { s.total = s.score[r]; for (const o of late) s.total += (await duel(...(r ? [o.w[0], s.w[1]] : [s.w[0], o.w[1]]), 60)).worth * (r ? -1 : 1) / 3; }
    const top = late.reduce((a, b) => (b.total > a.total ? b : a)), low = shots[0].score[r], way = (k) => shots.find((s) => s.score[r] >= low + (top.score[r] - low) * k), list = [way(0.33), way(0.7), top];
    console.log(r ? 'роботы' : 'растения', list.map((s) => `${s.g}: ${s.win[r].toFixed(2)}`).join(', ')); levels.push(list.map((s) => s.w[r].map((v) => +v.toFixed(4))));
  }
  if (!TUNE) save(levels);
  process.exit(0);
}
