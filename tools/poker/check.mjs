// Сходится ли обучение к теории: node tools/poker/check.mjs [пар] [уроков] [шаг обучения] [взгляд вперёд]
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../src/poker-solver.js', import.meta.url), 'utf8'));
const K = window.POKER; if (process.argv[5]) K.SET.look = +process.argv[5];
const [n, steps, rate] = [400, 3200, K.SET.rate].map((v, i) => +(process.argv[2 + i] ?? v)), f = (v, d = 4) => v.toFixed(d);

// Равновесия по формуле: блеф первого — любой от 0 до 1/3, тройку он ставит втрое чаще, двойкой отвечает на 1/3 чаще
const ideal = (x) => [x, 0, 3 * x, 0, x + 1 / 3, 1, 1 / 3, 0, 1, 0, 1 / 3, 1];
let worst = 0; for (let i = 0; i <= 20; i++) { const p = ideal(i / 60); worst = Math.max(worst, K.exploit(p), Math.abs(K.value(p) - K.VALUE)); }
console.log(`равновесия на отрезке 0…1/3: наибольшая ошибка ${worst.toExponential(1)}; за отрезком, при блефе 0,34: ${f(K.exploit(ideal(0.34).map((v) => Math.min(1, v))))}`);
// Сдвиг в сторону от отрезков должен открывать, на чём обыграть
for (const [name, q] of [['второй отвечает двойкой', 10], ['второй блефует единицей', 6]]) console.log(`${name}: ${[0.2, 0.3, 1 / 3, 0.37, 0.5].map((v) => { const p = ideal(0.15); p[q] = v; return `${f(v, 2)} → ${f(K.exploit(p))}`; }).join(', ')}`);

const S = K.school(n, K.random(1)); let ms = 0;
for (let t = 0; t <= steps; t++) {
  if (t % Math.round(steps / 9) === 0) {
    let e = 0, top = 0, v = 0, off = 0; for (let k = 0; k < n; k++) { const at = k * 12, x = K.exploit(S.p, at); e += x / n; top = Math.max(top, x); v += K.value(S.p, at) / n; off = Math.max(off, Math.abs(S.p[at + 10] - 1 / 3), Math.abs(S.p[at + 6] - 1 / 3), S.p[at] - 1 / 3, S.p[at + 4] - 2 / 3, 1 / 3 - S.p[at + 4]); }
    console.log(`урок ${String(t).padStart(5)}: обыграть в среднем на ${f(e)}, худшую пару на ${f(top)}; цена игры ${f(v)} (теория ${f(K.VALUE)}); дальше всех от отрезков ${f(off, 3)}`);
  }
  const at = performance.now(); S.lesson(rate); ms += performance.now() - at;
}
// Раздачи по выученным привычкам: средний выигрыш первого должен сойтись с ценой игры
const rand = K.random(5), M = 400000; let sum = 0;
for (let i = 0; i < M; i++) { const h = K.hand(S.p, 0, rand), big = h.moves.some((m) => m.kind === 'call'); sum += (h.win ? -1 : 1) * (big ? 2 : 1); }
console.log(`${M.toLocaleString('ru')} раздач: первый в среднем ${f(sum / M)} за раздачу, по привычкам должно быть ${f(K.value(S.p, 0))}`);
console.log(`урок для ${n} пар: ${f(ms / (steps + 1), 3)} мс`);
