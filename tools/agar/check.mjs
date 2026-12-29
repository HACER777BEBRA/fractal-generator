// Проверка уровней: node tools/agar/check.mjs play|duel|school|cost [уровень 1–4] [сид]
//   play — партия сетей одного уровня между собой, duel — все уровни вместе, school — как уровень меняется, если учить его как в сцене, cost — цена такта
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
for (const f of ['agar-game', 'agar-data']) vm.runInThisContext(readFileSync(new URL(`../../src/${f}.js`, import.meta.url), 'utf8'));
const A = window.AGAR, [what = 'play', level = '4', seed = '1'] = process.argv.slice(2), rand = A.random(+seed * 7919);
const start = +level > 1 ? Float64Array.from(window.AGAR_LEVELS[+level - 2]) : A.newborn(rand);
const room = (brain, n = 25) => A.arena({ asp: 1.78, rand: A.random(+seed), players: n, meals: Math.round(1.78 * A.MEALS), brain });
function match(w, ticks = 2400) {
  const W = room(() => w); let parts = 0, top = 0;
  for (let i = 0; i < ticks; i++) { W.step(); for (const p of W.players) parts += p.parts.length > 1; top += Math.max(...W.players.map((p) => p.mass)); }
  const mean = (k) => W.players.reduce((s, p) => s + p[k], 0) / W.players.length;
  return `масса ${(A.START * (mean('sum') / ticks) ** 2).toFixed(0)}, лидер ${(top / ticks).toFixed(0)}, в минуту съедено ${(W.eaten / ticks * 1200).toFixed(1)}, умерло от голода ${(W.starved / ticks * 1200).toFixed(1)}, бросков за добычей ${(W.hunts / ticks * 1200).toFixed(1)}, еды на игрока ${mean('meals').toFixed(0)}, разделён ${(parts / ticks / W.players.length * 100).toFixed(0)} %`;
}
if (what === 'play') console.log(`уровень ${level}, сид ${seed}: ${match(start)}`);
if (what === 'duel') { // все четыре уровня на одной арене
  const all = [A.newborn(rand), ...window.AGAR_LEVELS], W = room((i) => all[i % 4], 28), ticks = 4800; for (let i = 0; i < ticks; i++) W.step();
  console.log(`сид ${seed}: ` + all.map((_, l) => { const g = W.players.filter((p) => p.id % 4 === l), sum = (k) => g.reduce((s, p) => s + p[k], 0) / g.length; return `ур. ${l + 1} — масса ${(A.START * (sum('sum') / ticks) ** 2).toFixed(0)}, съел ${sum('kills').toFixed(1)}, погиб ${sum('deaths').toFixed(1)}, бросков ${sum('hunts').toFixed(1)}, от голода ${sum('starved').toFixed(1)}`; }).join('; '));
}
if (what === 'cost') {
  const W = room(() => start), S = A.school({ w: start, rand, rate: 0.03 }); for (let i = 0; i < 400; i++) { W.step(); S.work(); }
  let t = performance.now(); for (let i = 0; i < 2000; i++) W.step(); const a = (performance.now() - t) / 2000;
  t = performance.now(); for (let i = 0; i < 2000; i++) S.work(); console.log(`такт арены ${a.toFixed(3)} мс, такт школы ${((performance.now() - t) / 2000).toFixed(3)} мс`);
}
if (what === 'school') { // 8 тактов школы за кадр, 60 кадров в секунду
  const S = A.school({ w: start, rand, rate: +process.argv[5] || 0.05 }), out = [`0 с: ${match(start, 1200)}`];
  for (let sec = 1; sec <= 120; sec++) { for (let i = 0; i < 480; i++) S.work(); if ([20, 60, 120].includes(sec)) out.push(`${sec} с, поколение ${S.age}: ${match(S.w, 1200)}`); }
  console.log(`уровень ${level}, сид ${seed}\n  ` + out.join('\n  '));
}
