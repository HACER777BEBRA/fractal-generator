// Делят ли нейроны направления: node tools/eye/check.mjs [первый сид] [сколько сидов] [секунд показа] [rate|swift|tire|noise=во сколько раз, или любое число из SET ...]
// Прогоняет тот же ход показа, что и сцена. Экзамен — новые пролёты с выключенной учёбой.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../src/eye-net.js', import.meta.url), 'utf8'));
const { SET, NEURONS, WAYS, ...E } = window.EYE, [first = '1', seeds = '3', long = '60', ...sets] = process.argv.slice(2);
const K = { rate: 1, swift: 1, tire: 1, noise: 1 }; for (const p of sets) { const [k, v] = p.split('='); (k in K ? K : SET)[k] = +v; }

function pass(eye, f) { const shots = []; eye.reset(); while (f.at < 1.45) { const j = eye.step((x, y) => E.spot(f, x, y), 0); if (j >= 0) shots.push(j); f.at += f.speed * K.swift; } return shots; }
// Сначала узнаём, кто на что отвечает, потом по этому угадываем направление других пролётов
function exam(net) {
  const rand = E.random(777), eye = E.eye(net, rand), table = Array.from({ length: NEURONS }, () => new Float32Array(WAYS)); let ok = 0, silent = 0;
  for (let i = 0; i < 240; i++) for (const j of pass(eye, E.flight(rand, i % WAYS))) table[j][i % WAYS]++;
  const sums = table.map((t) => t.reduce((a, b) => a + b, 0)), share = table.map((t, j) => t.map((v) => v / Math.max(1, sums[j]))), pure = share.map((t) => Math.max(...t)), all = sums.reduce((a, b) => a + b, 0);
  for (let i = 0; i < 240; i++) { const vote = new Float32Array(WAYS), s = pass(eye, E.flight(rand, i % WAYS)); if (!s.length) silent++; for (const j of s) share[j].forEach((v, k) => { vote[k] += v; }); if (s.length && vote.indexOf(Math.max(...vote)) === i % WAYS) ok++; }
  // Пятно зажигается в середине: край, откуда оно вылетело, уже не подсказывает
  let mid = 0, mute = 0;
  for (let i = 0; i < 240; i++) { const f = E.flight(rand, i % WAYS), vote = new Float32Array(WAYS); f.at = -0.35; const s = pass(eye, f); if (!s.length) mute++; for (const j of s) share[j].forEach((v, k) => { vote[k] += v; }); if (s.length && vote.indexOf(Math.max(...vote)) === i % WAYS) mid++; }
  return `угадано ${(ok / 2.4).toFixed(0)} %, без ответа ${(silent / 2.4).toFixed(0)} %, избирательность ${(pure.reduce((a, v, j) => a + v * sums[j], 0) / Math.max(1, all) * 100).toFixed(0)} %, молчат ${sums.filter((v) => !v).length}, самый частый берёт ${(Math.max(...sums) / Math.max(1, all) * 100).toFixed(0)} % выстрелов, занято ${new Set(share.filter((t, j) => sums[j] && pure[j] > 0.5).map((t) => t.indexOf(Math.max(...t)))).size} из ${WAYS}; с середины угадано ${(mid / 2.4).toFixed(0)} %, без ответа ${(mute / 2.4).toFixed(0)} %`;
}
for (let seed = +first; seed < +first + +seeds; seed++) {
  const C = E.course(E.random(seed)), out = [`  0 с: ${exam(C.net)}`]; let spent = 0; C.net.tire *= K.tire; C.net.noise *= K.noise;
  for (let i = 1; i <= +long * 60; i++) {
    const t = performance.now(); C.step(K); spent += performance.now() - t;
    if ([0.25, 0.5, 1].includes(i / (+long * 60))) out.push(`  ${i / 60} с: ${exam(C.net)}; на экране ${C.score().ok} из ${C.score().all}`);
  }
  console.log(`сид ${seed}, шаг ${(spent / long / 60).toFixed(3)} мс, пороги ${Math.min(...C.net.bar).toFixed(0)}–${Math.max(...C.net.bar).toFixed(0)}\n${out.join('\n')}`);
}
