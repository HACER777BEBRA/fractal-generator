// Проверка сцены Neurotale: node tools/neurotale/check.mjs learn|attacks|cost [сидов] [секунд]
//   learn — сколько ударов пропускает сеть по ходу учёбы, attacks — то же по видам атак, cost — цена шага
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../src/neurotale-game.js', import.meta.url), 'utf8'));
const N = window.NEUROTALE, [what = 'learn', seeds = '6', seconds = '80'] = isMainThread ? process.argv.slice(2) : workerData, LESSONS = 50; // тактов учёбы на шаг сцены, как в scenes-neurotale.js
const rules = { dense: 1, swift: 1 }, mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, ru = (v, n = 2) => v.toFixed(n).replace('.', ',');
// Экзамен на снарядах, которых в учёбе не было: ударов за 10 секунд. pilot — игрок по правилам вместо сети
function exam(w, kinds = N.KINDS, pilot = null, tries = 6) {
  let hits = 0, time = 0;
  for (const kind of kinds) for (let k = 0; k < tries; k++) {
    const B = N.box({ rand: N.random(9e6 + k * 7919), rules }); B.pilot = pilot; B.begin(kind);
    for (let i = 0; i < N.TURN / N.DT; i++) B.step(w);
    hits += B.hits; time += N.TURN;
  }
  return hits / time * 10;
}
const still = (me) => { me.dx = me.dy = 0; };
// Мерка: перебирает 12 направлений и «стоять» и точно считает, где через полсекунды будет просторнее
function planner(me, eye, shots) {
  let best = -1e9, bx = 0, by = 0;
  for (let d = -1; d < 12; d++) {
    const cx = d < 0 ? 0 : N.COS[d], cy = d < 0 ? 0 : N.SIN[d]; let worst = 1;
    for (const t of [0.07, 0.14, 0.21, 0.3, 0.4, 0.5]) { const x = Math.max(-0.94, Math.min(0.94, me.x + cx * N.FAST * t)), y = Math.max(-0.94, Math.min(0.94, me.y + cy * N.FAST * t)); for (const b of shots) { const fly = b.age + t - b.arm; if (fly >= 0 && b.age + t < b.life) worst = Math.min(worst, N.gap(b, x - b.vx * Math.min(t, fly), y - b.vy * Math.min(t, fly)) + t * 0.2); } }
    const v = Math.min(worst, 0.12) - 0.03 * Math.hypot(me.x + cx * 0.3, me.y + cy * 0.3); if (v > best) { best = v; bx = cx; by = cy; }
  }
  me.dx = bx; me.dy = by;
}
const make = (seed) => N.school({ w: N.newborn(N.random(seed)), rand: N.random(seed * 77), rules });


const STOPS = [0, 5, 10, 20, 30, 45, 60, 80, 120, 200].filter((t) => t <= +seconds);
const JOBS = {
  learn(seed) { const S = make(seed), out = [[exam(S.w), 0]]; for (let sec = 1; sec <= STOPS.at(-1); sec++) { for (let i = 0; i < 60 * LESSONS; i++) S.work(); if (STOPS.includes(sec)) out.push([exam(S.w), S.age]); } return out; },
  attacks(seed) { const S = make(seed); for (let k = 0; k < +seconds * 60 * LESSONS; k++) S.work(); return N.KINDS.map((k) => exam(S.w, [k])); },
};
// Каждый сид учится в своём потоке, потоков — не больше половины ядер
async function spread() {
  const out = []; let next = 1;
  await Promise.all(Array.from({ length: Math.min(+seeds, Math.max(1, availableParallelism() >> 1)) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: process.argv.slice(2) }), give = () => { if (next > +seeds) { w.terminate(); done(); } else w.postMessage(next++); };
    w.on('message', ([seed, r]) => { out[seed - 1] = r; give(); }); w.on('error', fail); give();
  })));
  return out;
}
if (!isMainThread) parentPort.on('message', (seed) => parentPort.postMessage([seed, JOBS[what](seed)]));
else if (what === 'learn') {
  const all = await spread();
  console.log(`Весов ${N.SIZE}. Ударов за 10 с: стоит на месте ${ru(exam(null, N.KINDS, still))}, точный расчёт ${ru(exam(null, N.KINDS, planner))}`);
  STOPS.forEach((t, i) => { const v = all.map((r) => r[i][0]); console.log(`  ${String(t).padStart(3)} с, поколение ${Math.round(mean(all.map((r) => r[i][1])))}: ${ru(mean(v))} (от ${ru(Math.min(...v))} до ${ru(Math.max(...v))})`); });
  const a = make(1), b = make(1); for (let i = 0; i < 60000; i++) { a.work(); b.work(); } const same = a.age > 0 && a.w.every((v, i) => v === b.w[i]); console.log(`повтор сида: ${same ? 'хорошо' : 'ПЛОХО'}`); if (!same) process.exitCode = 1;
} else if (what === 'attacks') {
  const all = await spread();
  N.KINDS.forEach((k, i) => console.log(`${N.ATTACKS[k].name}: стоит ${ru(exam(null, [k], still))}, сеть ${ru(mean(all.map((r) => r[i])))}, точный расчёт ${ru(exam(null, [k], planner))}`));
} else if (what === 'cost') {
  const S = make(1), t = []; for (let i = 0; i < 1500; i++) { const a = performance.now(); for (let k = 0; k < LESSONS; k++) S.work(); t.push(performance.now() - a); } t.sort((a, b) => a - b);
  console.log(`${LESSONS} тактов учёбы — ${ru(mean(t))} мс, у 1 % шагов дольше ${ru(t[1485])} мс`);
}
