// Насколько отжиг лучше жадного пути и правки без риска: node tools/route/check.mjs [городов] [сколько карт] [шагов] [попыток на город за шаг] [жар в начале] [жар в конце]
// Жар меряется в средних расстояниях между соседними городами.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../src/route-solver.js', import.meta.url), 'utf8'));
const R = window.ROUTE, [n, maps, steps, tries, hot, cold] = [250, 6, 1500, 6, 2, 0.02].map((v, i) => +(process.argv[2 + i] ?? v)), pc = (v) => `${(v * 100).toFixed(1)} %`, sum = [0, 0, 0];
for (let seed = 1; seed <= maps; seed++) {
  const rand = R.random(seed), P = R.cities(rand, n, 0.8, 0.31), unit = Math.sqrt(4 * 0.8 * 0.31 / n), mess = P.map((_, i) => i), greedy = R.measure(P, R.greedy(P)), A = R.solver(P, mess, rand), B = R.solver(P, mess, rand), line = [], from = A.length; let ms = 0;
  for (let i = 0; i < steps; i++) { const t = performance.now(); A.work(unit * hot * (cold / hot) ** (i / steps), n * tries); ms += performance.now() - t; B.work(0, n * tries); if (i % Math.round(steps / 8) === 0) line.push((A.length / greedy).toFixed(2)); }
  const drift = Math.abs(A.length - A.fix()), long = R.solver(P, Array.from(A.order), rand); for (let i = 0; i < 6000; i++) long.work(unit * 0.35 * (0.05) ** (i / 6000), n * 8);
  const best = Math.min(long.length, A.length), ok = new Set(A.order).size === n; sum[0] += greedy / best - 1; sum[1] += B.length / best - 1; sum[2] += A.length / best - 1;
  console.log(`карта ${seed}: клубок ${(from / greedy).toFixed(1)}, отжиг ${line.join(' ')}; хуже лучшего найденного: жадный ${pc(greedy / best - 1)}, без риска ${pc(B.length / best - 1)}, отжиг ${pc(A.length / best - 1)}; ${ok ? 'все города' : 'ГОРОДА ПОТЕРЯНЫ'}, ошибка длины ${drift.toExponential(0)}, шаг ${(ms / steps).toFixed(2)} мс`);
}
console.log(`в среднем: жадный ${pc(sum[0] / maps)}, без риска ${pc(sum[1] / maps)}, отжиг ${pc(sum[2] / maps)}`);
