// Проверка сцены «Полёт в космосе»: node tools/hero/check.mjs levels|school|show|cost [сид]
//   levels — ударов в минуту у каждого уровня и у мерок, school — учёба с нуля во время показа, show — целые показы: ускорение, удары и попытки у каждого уровня, cost — цена такта
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
for (const f of ['hero-game', 'hero-data']) { const p = new URL(`../../src/${f}.js`, import.meta.url); if (existsSync(p)) vm.runInThisContext(readFileSync(p, 'utf8')); }
const H = window.HERO, LEVELS = window.HERO_LEVELS || [], what = process.argv[2] || 'levels', LESSONS = 240; // тактов учёбы на шаг сцены, как в scenes-hero.js
const ru = (v) => v.toFixed(2).replace('.', ','), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
function exam(w, { pilot = null, asp = 1.78, dense = 1, swift = 1, n = 20 } = {}) {
  const hits = Array.from({ length: n }, (_, k) => { const W = H.space({ asp, rand: H.random(7e6 + k * 31), rules: { dense, swift } }); W.pilot = pilot; for (let i = 0; i < 1800; i++) W.step(w); return W.hits; });
  return mean(hits);
}
const still = (me) => { me.gx = me.gy = 0; };
// Мерка: перебирает 12 направлений и «стоять» и точно считает, где в ближайшие 0,8 секунды просторнее
function planner(me, W) {
  let best = -1e9, bx = 0, by = 0;
  for (let d = -1; d < 12; d++) {
    const cx = d < 0 ? 0 : Math.cos(d / 6 * Math.PI), cy = d < 0 ? 0 : Math.sin(d / 6 * Math.PI); let worst = 12;
    for (let t = 0.1; t < 0.85; t += 0.1) {
      const x = Math.max(H.REACH - W.w / 2, Math.min(W.w / 2 - H.REACH, me.x + cx * H.FAST * Math.max(0, t - 0.1))), y = Math.max(H.FLOOR - W.h / 2, Math.min(W.h * 0.3, me.y + cy * H.FAST * 0.8 * Math.max(0, t - 0.1)));
      for (const b of W.items) worst = Math.min(worst, H.gap(me, { x: b.x + b.vx * t, y: b.y + b.vy * t, r: b.r }, x, y) + t * 4);
    }
    const v = worst - 0.02 * Math.hypot(me.x + cx * 20, me.y + W.h * 0.22 + cy * 20); if (v > best) { best = v; bx = cx; by = cy; }
  }
  me.gx = bx; me.gy = by;
}
if (what === 'levels') {
  const minds = [H.newborn(H.random(5)), ...LEVELS.map((w) => Float64Array.from(w))];
  console.log(`Весов ${H.SIZE}. Ударов в минуту: висит на месте ${ru(exam(null, { pilot: still }))}, точный расчёт ${ru(exam(null, { pilot: planner }))}`);
  minds.forEach((w, i) => console.log(`уровень ${i + 1}: обычный космос ${ru(exam(w))}, гуще в 1,6 раза ${ru(exam(w, { dense: 1.6 }))}, телефон ${ru(exam(w, { asp: 0.5 }))}`));
}
if (what === 'school') for (const seed of process.argv[3] ? [+process.argv[3]] : [1, 2, 3]) {
  const make = () => H.school({ w: H.newborn(H.random(seed)), asp: 1.78, rand: H.random(seed * 77), rules: { dense: 1, swift: 1 }, rate: 0.07 }), S = make(), out = [`0 с ${ru(exam(S.w))}`];
  for (let sec = 1; sec <= 90; sec++) { for (let i = 0; i < 60 * LESSONS; i++) S.work(); if ([15, 30, 60, 90].includes(sec)) out.push(`${sec} с ${ru(exam(S.w))}`); }
  const a = make(), b = make(); for (let i = 0; i < 40000; i++) { a.work(); b.work(); }
  console.log(`сид ${seed}: ${out.join(', ')}; поколение ${S.age}; повтор сида: ${a.age > 0 && a.w.every((v, i) => v === b.w[i]) ? 'хорошо' : 'ПЛОХО'}`);
}
if (what === 'show') for (const level of process.argv[3] ? [+process.argv[3]] : [1, 2, 3, 4]) { // то же, что делает сцена: 90 секунд, три жизни
  const rows = [], n = 6;
  for (let seed = 1; seed <= n; seed++) {
    const rules = {}, lesson = {}, start = level > 1 ? Float64Array.from(LEVELS[level - 2]) : H.newborn(H.random(seed)), S = H.school({ w: start, asp: 1.78, rand: H.random(seed * 77), rules: lesson, rate: H.RATES[level - 1] });
    let W, w = start, lives = 0, tries = 0, flown = 0, half = 0, early = 0; const hits = [0, 0, 0], paces = [], rand = H.random(seed * 13);
    for (let t = 0; t < 5400; t++) {
      H.tune(rules, lesson, S.pace, flown); if (!lives) { W = H.space({ asp: 1.78, rand, rules }); lives = 3; tries++; flown = 0; } flown++;
      if (t % 2 && W.step(w)) { lives--; hits[Math.floor(t / 1800)]++; }
      for (let i = 0; i < LESSONS; i++) if (S.work()) w = Float64Array.from(S.w);
      if (t % 1800 === 1799) paces.push(S.pace);
    }
    rows.push([...hits, ...paces, tries]);
  }
  const col = (i) => mean(rows.map((r) => r[i]));
  console.log(`уровень ${level}: ударов по третям показа ${[0, 1, 2].map((i) => ru(col(i))).join(' / ')}, скорость в конце трети ${[3, 4, 5].map((i) => '×' + ru(col(i))).join(' / ')}, попыток ${ru(col(6))}`);
}
if (what === 'cost') {
  const S = H.school({ w: LEVELS[2] || H.newborn(H.random(1)), asp: 1.78, rand: H.random(2), rules: { dense: 1, swift: 1 }, rate: 0.02 }), t = [];
  for (let i = 0; i < 1500; i++) { const a = performance.now(); for (let k = 0; k < LESSONS; k++) S.work(); t.push(performance.now() - a); } t.sort((a, b) => a - b);
  console.log(`${LESSONS} тактов учёбы — ${ru(mean(t))} мс, у 1 % шагов дольше ${ru(t[1485])} мс`);
}
