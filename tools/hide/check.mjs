// Проверка пряток: node tools/hide/check.mjs table|smoke|school|cost [уровень прячущихся 1–4] [уровень искателей 1–4] [сид]
//   table — кто кого: доля пойманных для всех пар уровней, smoke — часто ли бросают дым и помогает ли он, school — как меняются уровни, если учить их как в сцене, cost — цена такта
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
for (const f of ['hide-game', 'hide-data']) vm.runInThisContext(readFileSync(new URL(`../../src/${f}.js`, import.meta.url), 'utf8'));
const H = window.HIDE, [what = 'table', a = '1', b = '1', seed = '1'] = process.argv.slice(2), rand = H.random(+seed * 7919);
const net = (role, level) => (+level > 1 ? Float64Array.from(window.HIDE_LEVELS[role][+level - 2]) : H.newborn(rand)), pct = (v) => `${(v * 100).toFixed(0)} %`;
let puffs = 0; // бросков дыма на прячущегося за раунд
function caught(minds, rounds = 60, smoke = 1) { // комнаты для всех пар одинаковые, как в сцене на широком экране
  let sum = 0, done = 0; puffs = 0;
  while (done < rounds) { const W = H.room({ asp: 1.78, rand: H.random(500 + done), crew: [8, 2], brain: (p) => minds[p.role], rules: { ...H.RULES, smoke }, after(W) { sum += W.caught / W.total; puffs += W.puffs / W.total / rounds; done++; } }), was = done; while (done === was) W.step(); }
  return sum / rounds;
}
if (what === 'table') {
  console.log('поймано за раунд; строки — уровень прячущихся, столбцы — искателей 1–4');
  for (let h = 1; h <= 4; h++) console.log(h, [1, 2, 3, 4].map((s) => pct(caught([net(0, h), net(1, s)]))).join('  '));
}
if (what === 'smoke') for (let l = 2; l <= 4; l++) { const w = [net(0, l), net(1, l)], on = caught(w, 150), n = puffs; console.log(`уровень ${l} против ${l}: поймано ${pct(on)}, без дыма ${pct(caught(w, 150, 0))}; бросков на прячущегося за раунд ${n.toFixed(2)}`); }
if (what === 'school') { // 6 тактов школы за шаг сцены, 60 шагов в секунду
  const start = [net(0, a), net(1, b)], rates = [a, b].map((l) => [0.05, 0.02, 0.015, 0.01][+l - 1]), S = H.school({ minds: start, rand, rates });
  // Мерка: каждую команду проверяем против неизменного соперника третьего уровня
  const show = (sec, w) => console.log(`${sec} с, поколение ${S.age}: прячутся — поймано ${pct(caught([w[0], net(1, 3)], 40))}, ищут — поймали ${pct(caught([net(0, 3), w[1]], 40))}`);
  show(0, start); for (let sec = 1; sec <= 160; sec++) { for (let i = 0; i < 360; i++) S.work(); if ([40, 80, 160].includes(sec)) show(sec, S.w); }
}
if (what === 'cost') {
  const minds = [net(0, a), net(1, b)], W = H.room({ asp: 1.78, rand, crew: [8, 2], brain: (p) => minds[p.role] }), S = H.school({ minds, rand, rates: [0.01, 0.01] });
  const time = (f, n = 4000) => { const list = []; for (let i = 0; i < n; i++) { const t = performance.now(); f(); list.push(performance.now() - t); } list.sort((x, y) => x - y); return `в среднем ${(list.reduce((x, y) => x + y) / n).toFixed(3)} мс, худший из ста ${list[Math.floor(n * 0.99)].toFixed(3)} мс, самый долгий ${list[n - 1].toFixed(1)} мс`; };
  time(() => { W.step(); S.work(); }, 1500); console.log('такт комнаты:', time(W.step)); console.log('такт школы:  ', time(S.work));
}
