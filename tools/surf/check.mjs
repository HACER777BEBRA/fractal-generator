// Проверка сцены Server Surfers: node tools/surf/check.mjs levels|road|school|show|cost [сид]
//   levels — ударов в минуту у каждого уровня и у мерок, road — во что врезается лучшая сеть, school — учёба с нуля во время показа,
//   show — целые показы: попытки и расстояние у каждого уровня, cost — цена шага
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
for (const f of ['surf-game', 'surf-data']) { const p = new URL(`../../src/${f}.js`, import.meta.url); if (existsSync(p)) vm.runInThisContext(readFileSync(p, 'utf8')); }
const S = window.SURF, LEVELS = (window.SURF_LEVELS || []).map((w) => Float64Array.from(w)), what = process.argv[2] || 'levels', LESSONS = 240; // тактов учёбы на шаг сцены, как в scenes-surf.js
const ru = (v) => v.toFixed(2).replace('.', ','), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
function exam(w, { pilot = null, dense = 1, swift = 1, n = 40, from = 0, seen = null } = {}) {
  return mean(Array.from({ length: n }, (_, k) => { const W = S.road({ rand: S.random(7e6 + k * 31), rules: { dense, swift }, from }); W.pilot = pilot; for (let i = 0; i < 2700; i++) { const b = W.step(w); if (b && seen) seen[b.kind] = (seen[b.kind] || 0) + 1; } return W.hits / 1.5; }));
}
// Мерка: знает правила и проигрывает наперёд все пары действий, а потом берёт пару, с которой бежать дольше всего
function planner(W) {
  const { me } = W, near = W.items.filter((b) => b.z0 < me.z + W.v * 2.4 && b.z1 > me.z - 2);
  const play = (a, wait, b) => {
    const m = { ...me }, its = near.map((q) => ({ ...q })); let left = 0;
    const act = (k) => { if (k < 0) return; if (k < 2) { const to = m.lane + (k ? 1 : -1); if (Math.abs(to) <= 1 && Math.abs(m.x - m.lane * S.WIDE) < 0.7) m.lane = to; } else if (k === 2 && m.ground) { m.vy = 11.1; m.ground = false; m.roll = 0; } else if (k === 3 && m.roll <= 0) { m.roll = S.ROLL; if (!m.ground) m.vy = -24; } };
    for (let t = 0; t < 40; t++) {
      if (t === 0) act(a); if (t === wait) act(b); if (t > wait + 8 && t % 4 === 0) { const c = its.find((q) => q.lane === m.lane && q.z0 > m.z && q.z0 - m.z < W.v * 0.2); if (c && c.kind === 'low') act(2); if (c && c.kind === 'bar') act(3); }
      const py = m.y, pz = m.z; m.z += W.v * S.DT; m.x += Math.max(-11 * S.DT, Math.min(11 * S.DT, m.lane * S.WIDE - m.x)); if (m.ground || m.vy > -24) m.roll -= S.DT; m.vy -= 30.9 * S.DT; m.y += m.vy * S.DT; let floor = 0;
      for (const q of its) {
        if (q.rush) { if (!q.on && q.z0 - m.z < 40) q.on = true; if (q.on) { q.z0 -= W.v * 0.4 * S.DT; q.z1 -= W.v * 0.4 * S.DT; } }
        if (Math.abs(m.x - q.lane * S.WIDE) > 1.15 || q.z0 > m.z + 0.3 || q.z1 < pz - 0.3) continue;
        if (q.kind === 'rack' && m.y > S.TOP - 0.45 || q.kind === 'ramp' && m.y > S.height(q, m.z) - 0.6 - W.v * S.DT * S.TOP / S.SLOPE) { floor = Math.max(floor, S.height(q, m.z)); continue; }
        if (q.kind === 'low' && Math.max(m.y, py) > S.LOW - 0.12 || q.kind === 'bar' && m.roll > 0 && m.y < 0.35) continue;
        return t;
      }
      if (m.y <= floor) { m.y = floor; m.vy = 0; m.ground = true; } else m.ground = m.vy <= 0 && m.y - floor < 0.05; left = t;
    }
    return left + 1;
  };
  let best = -1, top = -1; for (const a of [-1, 0, 1, 2, 3]) for (const wait of [4, 8, 12, 18, 24]) for (const b of [-1, 0, 1, 2, 3]) { const v = play(a, wait, b) - (a >= 0 ? 0.3 : 0) - (b >= 0 ? 0.1 : 0); if (v > top) { top = v; best = a; } }
  return best;
}
const minds = [S.newborn(S.random(5)), ...LEVELS];
if (what === 'levels') {
  console.log(`Весов ${S.SIZE}. Ударов в минуту: ничего не делает ${ru(exam(null, { pilot: () => -1 }))}, точный расчёт ${ru(exam(null, { pilot: planner, n: 6 }))}`);
  minds.forEach((w, i) => console.log(`уровень ${i + 1}: обычная дорога ${ru(exam(w))}, гуще в 1,5 раза ${ru(exam(w, { dense: 1.5 }))}, быстрее в 1,3 раза ${ru(exam(w, { swift: 1.3 }))}, после двух минут разгона ${ru(exam(w, { from: 120 }))}`));
}
if (what === 'road') { const seen = {}; console.log('точный расчёт на полной скорости', ru(exam(null, { pilot: planner, n: 6, from: 120, seen })), seen); const s = {}; console.log('сеть', ru(exam(minds.at(-1), { from: 120, seen: s })), s); }
if (what === 'school') for (const seed of process.argv[3] ? [+process.argv[3]] : [1, 2, 3]) {
  const make = () => S.school({ w: S.newborn(S.random(seed)), rand: S.random(seed * 77), rules: { dense: 1, swift: 1 }, rate: S.RATES[0] }), L = make(), out = [`0 с ${ru(exam(L.w))}`];
  for (let sec = 1; sec <= 90; sec++) { for (let i = 0; i < 60 * LESSONS; i++) L.work(); if ([15, 30, 60, 90].includes(sec)) out.push(`${sec} с ${ru(exam(L.w))}`); }
  const a = make(), b = make(); for (let i = 0; i < 40000; i++) { a.work(); b.work(); }
  console.log(`сид ${seed}: ${out.join(', ')}; поколение ${L.age}; повтор сида: ${a.age > 0 && a.w.every((v, i) => v === b.w[i]) ? 'хорошо' : 'ПЛОХО'}`);
}
if (what === 'show') for (const level of process.argv[3] ? [+process.argv[3]] : [1, 2, 3, 4]) { // то же, что делает сцена: 90 секунд, удар — новая попытка через две секунды
  const rows = [], n = 8;
  for (let seed = 1; seed <= n; seed++) {
    const rules = { dense: 1, swift: 1 }, start = level > 1 ? LEVELS[level - 2] : S.newborn(S.random(seed)), L = S.school({ w: start, rand: S.random(seed * 77), rules, rate: S.RATES[level - 1] }), rand = S.random(seed * 13);
    let W = null, w = start, tries = 0, dead = 0, best = 0;
    for (let t = 0; t < 5400; t++) {
      if (!W) { W = S.road({ rand, rules }); tries++; dead = 0; }
      if (dead) { if (++dead > 120) W = null; } else if (t % 2) { if (W.step(w)) dead = 1; best = Math.max(best, W.me.z); }
      for (let i = 0; i < LESSONS; i++) if (L.work()) w = Float64Array.from(L.w);
    }
    rows.push([tries, best]);
  }
  console.log(`уровень ${level}: попыток ${ru(mean(rows.map((r) => r[0])))}, лучшая дистанция ${Math.round(mean(rows.map((r) => r[1])))} м`);
}
if (what === 'cost') {
  const L = S.school({ w: minds.at(-1), rand: S.random(2), rules: { dense: 1, swift: 1 }, rate: 0.01 }), t = [];
  for (let i = 0; i < 1500; i++) { const a = performance.now(); for (let k = 0; k < LESSONS; k++) L.work(); t.push(performance.now() - a); } t.sort((a, b) => a - b);
  console.log(`${LESSONS} тактов учёбы — ${ru(mean(t))} мс, у 1 % шагов дольше ${ru(t[1485])} мс`);
}
