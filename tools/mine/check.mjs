// Проверка «Штольни»: node tools/mine/check.mjs levels | kinds | cost
// levels — боец каждого уровня против девяти соперников уровня «немного умные»; kinds — кто сильнее при равной обученности; cost — сколько стоит шаг
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import vm from 'node:vm';

globalThis.window = globalThis;
for (const f of ['mine-game.js', 'mine-data.js']) vm.runInThisContext(readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8'));
const M = window.MINE, KINDS = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1], LEVELS = ['с нуля', 'немного умные', 'уже неплохи', 'отлично играют'];
const mind = (kind, level, seed) => (level ? window.MINE_LEVELS[kind][level - 1] : M.newborn(M.random(seed * 2 + kind)));

function play({ seed, levels }) {
  const minds = KINDS.map((k, i) => mind(k, levels[i], seed)); let end = null;
  const W = M.match({ rand: M.random(seed), kinds: KINDS, brain: (p) => minds[p.id], after: (w) => { end = w.players.map((p) => ({ place: p.place, kills: p.kills, broke: p.broke, dealt: p.dealt })); end.push(w.clock); } });
  while (!end) W.step(); return end;
}
if (!isMainThread) parentPort.on('message', (job) => parentPort.postMessage(play(job)));
else {
  const what = process.argv[2] || 'levels', pool = Array.from({ length: Math.max(1, availableParallelism() - 2) }, () => new Worker(new URL(import.meta.url)));
  const run = async (jobs) => { const out = []; let next = 0; await Promise.all(pool.map(async (w) => { while (next < jobs.length) { const i = next++; w.postMessage(jobs[i]); out[i] = await new Promise((r) => w.once('message', r)); } })); return out; };
  const n = 300, seeds = Array.from({ length: n }, (_, i) => 70000 + i), show = (v, d = 1) => v.toFixed(d).replace('.', ',');
  if (what === 'levels') {
    const jobs = []; for (const k of [0, 1]) for (let l = 0; l < 4; l++) for (const seed of seeds) jobs.push({ seed, levels: KINDS.map((_, i) => (i === k ? l : 1)) });
    const res = await run(jobs); let j = 0;
    for (const k of [0, 1]) for (let l = 0; l < 4; l++) { const r = res.slice(j, j += n).map((e) => e[k]), mean = (f) => r.reduce((s, p) => s + f(p), 0) / n; console.log(`${M.KINDS[k].name}, ${LEVELS[l]}: место ${show(mean((p) => p.place))}, побед ${show(mean((p) => (p.place === 1 ? 100 : 0)), 0)} %, убийств ${show(mean((p) => p.kills))}, ящиков ${show(mean((p) => p.broke))}`); }
  } else if (what === 'kinds') {
    const res = await run([0, 1, 2, 3].flatMap((l) => seeds.map((seed) => ({ seed, levels: KINDS.map(() => l) }))));
    for (let l = 0; l < 4; l++) { const r = res.slice(l * n, l * n + n); console.log(`${LEVELS[l]}: матчей выиграли Шелли ${show(r.filter((e) => e.findIndex((p) => p.place === 1) % 2 === 0).length / n * 100, 0)} %, матч ${show(r.reduce((s, e) => s + e[10], 0) / n, 0)} с, без убийцы погибли ${show(r.reduce((s, e) => s + 9 - e.slice(0, 10).reduce((a, p) => a + p.kills, 0), 0) / n)} из 9`); }
  } else {
    const minds = [0, 1].map((k) => mind(k, 3, 1)), W = M.match({ rand: M.random(1), kinds: KINDS, brain: (p) => minds[p.kind] }), t = [];
    for (let i = 0; i < 6000; i++) { const a = performance.now(); W.step(); t.push(performance.now() - a); } t.sort((a, b) => a - b); console.log(`шаг: обычно ${show(t[3000], 3)} мс, худший из ста ${show(t[5940], 2)} мс, самый долгий ${show(t[5999], 1)} мс`);
  }
  pool.forEach((w) => w.terminate());
}
