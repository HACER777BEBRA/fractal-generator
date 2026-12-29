// Чего стоит обученный вирус: node tools/plague/check.mjs [партий]
// Одни и те же партии играют случайный выбор, простое правило и уровни сети. Партии в учёбе не встречались.
import { readFileSync, existsSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import vm from 'node:vm';

globalThis.window = globalThis;
const load = (p) => { const u = new URL(p, import.meta.url); if (existsSync(u)) vm.runInThisContext(readFileSync(u, 'utf8')); };
load('../../src/plague-game.js'); load('../../src/plague-data.js');
const P = window.PLAGUE, many = isMainThread ? +process.argv[2] || 400 : workerData.many;
const free = (G) => P.TRAITS.map((t, i) => i).filter((i) => !G.has[i] && (P.TRAITS[i].need === undefined || G.has[P.TRAITS[i].need]));
const chance = (G) => { const f = free(G); if (G.pick === undefined || G.has[G.pick]) G.pick = f.length ? f[Math.floor(G.rand() * f.length)] : P.T; return G.pick; };
// Правило опытного игрока: сначала тихо распространиться, потом бить
const QUIET = [0, 2, 4, 5, 16, 14, 15, 1, 3, 6], LOUD = [11, 12, 13, 17, 18];
const rule = (G) => { const go = (list) => list.find((t) => !G.has[t]); const loud = G.sum.ever > 0.6 && G.sum.places > 0.8 || G.day > 200; const t = loud ? go(LOUD) ?? go(QUIET) : go(QUIET); return t === undefined ? P.T : t; };
const players = [['случайный выбор', { brain: chance }], ['правило «сначала тихо»', { brain: rule }], ['сеть с нуля', null], ...(window.PLAGUE_LEVELS || []).map((w, i) => [`сеть, уровень ${i + 2}`, { w }])];
const pc = (v) => (v * 100).toFixed(1).replace('.', ',') + ' %';
function report([name, o]) {
  let dead = 0, ever = 0, win = 0, days = 0, traits = 0, bad = 0; const from = {}, first = {}, t0 = performance.now();
  for (let i = 0; i < many; i++) {
    const G = P.game({ rand: P.random(7e6 + i), ...(o || { w: P.newborn(P.random(i)) }) }); while (!G.over) P.step(G);
    for (let k = 0; k < P.N; k++) if (Math.abs(G.s[k] + G.i[k] + G.d[k] + G.r[k] - 1) > 1e-6) bad++;
    dead += G.sum.d / many; ever += G.sum.ever / many; win += (G.over === 2) / many; days += G.day / many; traits += G.order.length / many;
    const f = P.PLACES[G.from].name; from[f] = (from[f] || 0) + 1; const s = G.order.slice(0, 5).map((t) => P.TRAITS[t].key).join(' '); first[s] = (first[s] || 0) + 1;
  }
  const top = (q, n) => Object.entries(q).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ×${v}`).join(', ');
  return `${name}: победа ${pc(win)}, погибло ${pc(dead)}, заразилось ${pc(ever)}, дней ${days.toFixed(0)}, признаков ${traits.toFixed(1)}, ${((performance.now() - t0) / many).toFixed(1)} мс${bad ? `, ОШИБКА: доли не сходятся ${bad}` : ''}\n   старт: ${top(from, 4)}\n   начало: ${top(first, 2)}`;
}
if (!isMainThread) parentPort.postMessage(report(players[workerData.n]));
else { // каждый игрок — на своём ядре
  console.log(`точек ${P.DOTS.length}, стран ${P.N}, дорог ${P.WAYS.length}, весов ${P.WEIGHTS}`);
  const all = await Promise.all(players.map((_, n) => new Promise((done, fail) => new Worker(new URL(import.meta.url), { workerData: { n, many } }).on('message', done).on('error', fail))));
  console.log(all.join('\n'));
}
