// Проверка сцены «Нейронки против растений»: node tools/garden/check.mjs table|school|cost|mix [уровень растений 1–4] [уровень роботов 1–4] [сид]
//   table — доля побед растений для всех пар уровней, school — как меняются уровни, если учить их как в сцене,
//   cost — цена такта, mix — кого ставят обе сети
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
for (const f of ['garden-game', 'garden-data']) vm.runInThisContext(readFileSync(new URL(`../../src/${f}.js`, import.meta.url), 'utf8'));
const H = window.GARDEN, [what = 'table', a = '4', b = '4', seed = '1'] = process.argv.slice(2), rand = H.random(+seed * 7919);
const net = (side, level) => (+level > 1 ? Float64Array.from(window.GARDEN_LEVELS[side][+level - 2]) : H.newborn(rand)), pct = (v) => `${(v * 100).toFixed(0)} %`;
function games(make, n, watch) { const out = []; for (let i = 0; i < n; i++) { let end = null; const G = H.match({ rand: H.random(500 + i), brains: make(), after: (G) => { end = G.over; } }), seen = new Set(); while (!end) { G.step(); if (watch) for (const u of G.units) if (!seen.has(u.id)) { seen.add(u.id); watch(u); } } out.push(end); } return out; }
const wins = (make, n = 60) => games(make, n).filter((o) => o.win === 0).length / n;
if (what === 'table') { console.log('победы растений; строки — уровень растений, столбцы — роботов 1–4'); for (let p = 1; p <= 4; p++) console.log(p, [1, 2, 3, 4].map((r) => pct(wins(() => [net(0, p), net(1, r)]))).join('  ')); }
if (what === 'mix') {
  const count = {}, n = 60, res = games(() => [net(0, a), net(1, b)], n, (u) => { count[u.k.id] = (count[u.k.id] || 0) + 1 / n; }); console.log('в среднем за партию:', Object.entries(count).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
  console.log('победы растений', pct(res.filter((o) => !o.win).length / n), ' длина партии', (res.reduce((s, o) => s + o.clock, 0) / n).toFixed(0), 'с');
}
if (what === 'school') { // 150 тактов школы за шаг сцены, 60 шагов в секунду
  const minds = [net(0, a), net(1, b)], S = H.school({ minds, rand, rates: [a, b].map((l) => [0.05, 0.02, 0.015, 0.01][+l - 1]) });
  const show = (sec) => console.log(`${sec} с, поколение ${S.age}: растения против третьего уровня ${pct(wins(() => [S.w[0], net(1, 3)]))}, роботы ${pct(1 - wins(() => [net(0, 3), S.w[1]]))}`);
  show(0); for (let sec = 1; sec <= 170; sec++) { for (let i = 0; i < 9000; i++) S.work(); if (sec === 60 || sec === 170) show(sec); }
}
if (what === 'cost') {
  const minds = [net(0, a), net(1, b)], S = H.school({ minds, rand, rates: [0.01, 0.01] }), list = []; for (let i = 0; i < 8000; i++) { const t = performance.now(); for (let k = 0; k < 150; k++) S.work(); if (i > 1500) list.push(performance.now() - t); } list.sort((x, y) => x - y);
  console.log(`школа за шаг сцены: в среднем ${(list.reduce((x, y) => x + y) / list.length).toFixed(3)} мс, худший из ста ${list[Math.floor(list.length * 0.99)].toFixed(3)} мс`);
}
