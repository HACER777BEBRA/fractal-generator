// Проверка сцены «Учатся ходить»: node tools/walkers/check.mjs physics|learn|draw|cost [сидов] [секунд]
//   physics — не взрываются ли фигуры и не едут ли без ног, learn — сколько пробегают по ходу учёбы,
//   draw — что будет, если посреди показа нарисовать горку, cost — цена шага
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../src/walkers-game.js', import.meta.url), 'utf8'));
const W = window.WALKERS, [what = 'learn', seeds = '6', seconds = '70'] = process.argv.slice(2), LESSONS = 200; // тактов учёбы на шаг сцены, как в scenes-walkers.js
const make = (B, seed, hills = 0.3) => { const G = W.ground(W.random(seed * 11), hills), w = W.newborn(B, W.random(seed)); return { G, w, S: W.school({ B, w, G, rand: W.random(seed * 77) }) }; };
const spread = (list, n = 1) => { const a = [...list].sort((x, y) => x - y); return `${a[0].toFixed(n)} / ${(a.reduce((x, y) => x + y) / a.length).toFixed(n)} / ${a.at(-1).toFixed(n)}`; };
let bad = 0; const verdict = (ok) => { if (!ok) bad++; return ok ? 'хорошо' : 'ПЛОХО'; };

if (what === 'physics') for (const B of W.BODIES) {
  let stretch = 0, top = 0, deep = 0, finite = true, slip = 0, drift = 0, rise = 0;
  const watch = (c, G) => {
    B.bones.forEach(([a, b], k) => { stretch = Math.max(stretch, Math.abs(Math.hypot(c.x[a] - c.x[b], c.y[a] - c.y[b]) / B.long[k] - 1)); });
    for (let i = 0; i < c.x.length; i++) { top = Math.max(top, Math.hypot(c.vx[i], c.vy[i])); deep = Math.max(deep, G.at(c.x[i]) + B.points[i][3] - c.y[i]); if (!Number.isFinite(c.x[i] + c.y[i])) finite = false; }
  };
  for (let seed = 1; seed <= +seeds; seed++) {
    // Случайные грубые сети на холмах, под ногами в это время растут и исчезают горы
    const { G } = make(B, seed, 1), rand = W.random(seed * 5), c = W.creature(B, W.newborn(B, rand).map((v) => v * 4), G);
    for (let i = 0; i < 1800; i++) { if (i % 90 === 0) { const x = c.mid() + rand() * 2 - 1, y = (rand() * 2 - 1) * W.TALL; G.draw(x - 1, G.at(x - 1), x, y); G.draw(x, y, x + 1, G.at(x + 1)); } G.step(); c.step(); watch(c, G); }
    // Без мышц на ровном месте: осесть можно, ехать нельзя
    const flat = W.ground(W.random(1), 0), limp = W.creature(B, W.newborn(B, rand), flat); limp.limp = 0; let was = 0;
    for (let i = 0; i < 1200; i++) { limp.step(); if (i === 600) was = limp.mid(); } slip = Math.max(slip, Math.abs(limp.mid() - was));
    // В невесомости мышцы не должны сдвигать центр масс. Небольшое вращение за 10 с набегает: это погрешность мелких шагов
    const free = W.creature(B, W.newborn(B, rand), flat); for (let i = 0; i < free.y.length; i++) free.y[i] += 20; const at = free.mid();
    for (let i = 0; i < 600; i++) free.step(0); drift = Math.max(drift, Math.abs(free.mid() - at));
    let spin = 0, cy = 0, inert = 0; B.points.forEach((p, i) => { cy += p[2] * free.y[i] / B.mass; }); B.points.forEach((p, i) => { spin += p[2] * ((free.x[i] - free.mid()) * free.vy[i] - (free.y[i] - cy) * free.vx[i]); inert += p[2] * ((free.x[i] - free.mid()) ** 2 + (free.y[i] - cy) ** 2); }); rise = Math.max(rise, Math.abs(spin / inert));
  }
  console.log(`${B.name}: числа ${verdict(finite)}; кости растянулись не больше чем на ${(stretch * 100).toFixed(1)} % ${verdict(stretch < 0.1)}; скорость точки до ${top.toFixed(1)} м/с; в землю уходит до ${(deep * 100).toFixed(1)} см ${verdict(deep < 0.12)}; без мышц за 10 с сползает на ${(slip * 1000).toFixed(2)} мм ${verdict(slip < 0.01)}; в невесомости сдвиг ${(drift * 1000).toFixed(3)} мм ${verdict(drift < 0.001)}, набежавшее вращение до ${rise.toFixed(2)} рад/с`);
}
if (what === 'learn') for (const B of W.BODIES) {
  const at = [0, 5, 10, 20, 30, 45, 60, 70].filter((t) => t <= +seconds), rows = at.map(() => []), ages = at.map(() => []); let same = true;
  for (let seed = 1; seed <= +seeds; seed++) {
    const { S, G, w } = make(B, seed), look = (i) => { rows[i].push(S.age ? S.top.way : raw); ages[i].push(S.age); };
    const c = W.creature(B, w, G); while (!c.fell && c.tick < W.HEAT) c.step(); const raw = c.way; look(0);
    for (let sec = 1; sec <= +seconds; sec++) { for (let i = 0; i < 60; i++) S.work(LESSONS); const i = at.indexOf(sec); if (i > 0) look(i); }
    if (seed === 1) { const two = make(B, seed).S; for (let i = 0; i < 1200; i++) two.work(LESSONS); const three = make(B, seed).S; for (let i = 0; i < 1200; i++) three.work(LESSONS); same = two.w.every((v, i) => v === three.w[i]); }
  }
  console.log(`${B.name}, весов ${B.SIZE}, сидов ${seeds}; лучшая сеть пробегает за 10 с, м (худший / средний / лучший сид); повтор сида ${verdict(same)}`);
  at.forEach((t, i) => console.log(`  ${String(t).padStart(2)} с, поколение ${Math.round(ages[i].reduce((a, b) => a + b) / ages[i].length)}: ${spread(rows[i])}`));
}
if (what === 'draw') for (const B of W.BODIES) {
  const before = [], hit = [], after = [];
  for (let seed = 1; seed <= +seeds; seed++) {
    const { S, G } = make(B, seed), go = (sec) => { for (let i = 0; i < sec * 60; i++) { G.step(); S.work(LESSONS); } };
    go(30); before.push(S.top.way); G.draw(3, 0, 4.5, 0.7); G.draw(4.5, 0.7, 6, 0); go(1.5); // выросла горка 70 см, прежний чемпион пересдаёт экзамен
    const c = W.creature(B, S.top.w, G); while (!c.fell && c.tick < W.HEAT) c.step(); hit.push(c.way); go(40); after.push(S.top.way);
  }
  console.log(`${B.name}, м: до горки ${spread(before)}; сразу после ${spread(hit)}; ещё через 40 с ${spread(after)}`);
}
if (what === 'cost') for (const B of W.BODIES) {
  const { S } = make(B, 1); for (let i = 0; i < 600; i++) S.work(LESSONS);
  const t = []; for (let i = 0; i < 1500; i++) { const a = performance.now(); S.work(LESSONS); t.push(performance.now() - a); } t.sort((a, b) => a - b);
  console.log(`${B.name}: ${LESSONS} тактов учёбы — ${(t.reduce((a, b) => a + b) / t.length).toFixed(2)} мс, у 1 % шагов дольше ${t[1485].toFixed(2)} мс, самый долгий ${t.at(-1).toFixed(2)} мс`);
}
process.exitCode = bad ? 1 : 0;
