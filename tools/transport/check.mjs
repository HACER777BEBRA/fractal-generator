// Проверка аукциона: node tools/transport/check.mjs [песчинок] [пар фигур] [ставок за порцию]
// На малых задачах сравнивает с точным ответом (венгерский алгоритм), на больших меряет время.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../src/transport-solver.js', import.meta.url), 'utf8'));
const T = window.TRANSPORT, [N, pairs, chunk] = [3000, 11, 400].map((v, i) => +(process.argv[2 + i] ?? v)), names = Object.keys(T.SHAPES), pc = (v) => `${(v * 100).toFixed(3)} %`;
const one = (to) => new Set(to).size === to.length && to.every((j) => j >= 0 && j < to.length);

function centred(A) { const n = A.length / 2, m = [0, 0]; A.forEach((v, i) => { m[i & 1] += v / n; }); return A.map((v, i) => v - m[i & 1]); }
function hungarian(P, Q) {
  const n = P.length / 2, c = (i, j) => (P[i * 2] - Q[j * 2]) ** 2 + (P[i * 2 + 1] - Q[j * 2 + 1]) ** 2, u = new Float64Array(n + 1), v = new Float64Array(n + 1), p = new Int32Array(n + 1), way = new Int32Array(n + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0; const least = new Float64Array(n + 1).fill(1e18), used = new Uint8Array(n + 1);
    do { used[j0] = 1; const i0 = p[j0]; let d = 1e18, j1 = 0; for (let j = 1; j <= n; j++) if (!used[j]) { const q = c(i0 - 1, j - 1) - u[i0] - v[j]; if (q < least[j]) { least[j] = q; way[j] = j0; } if (least[j] < d) { d = least[j]; j1 = j; } } for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += d; v[j] -= d; } else least[j] -= d; j0 = j1; } while (p[j0]);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  let sum = 0; for (let j = 1; j <= n; j++) sum += c(p[j] - 1, j - 1); return sum;
}

let worst = 0, bad = 0, tests = 0;
for (const n of [2, 5, 40, 150, 300]) for (let seed = 1; seed <= 12; seed++) {
  const r = T.random(seed * 100 + n), list = T.order(r), A = T.points(r, list[0], n).xy, B = T.points(r, list[1], n).xy, S = T.auction(A, B); while (!S.work(1000));
  const exact = hungarian(centred(A), centred(B)), over = S.cost() - exact; tests++; worst = Math.max(worst, over / exact); if (!one(S.to) || over < -1e-9 || over > n * S.eps + 1e-9 || over > T.LOOSE * exact + 1e-8) { bad++; console.log(`n=${n}, сид ${seed}: ПЛОХО, лишнее ${pc(over / exact)}`); }
}
console.log(`малые задачи: ${tests}, ошибок ${bad}, хуже точного ответа не больше чем на ${pc(worst)}`);

for (let k = 0; k < pairs; k++) {
  const r = T.random(k + 1), t0 = performance.now(), A = T.points(r, names[k % names.length], N), t1 = performance.now(), B = T.points(r, names[(k * 3 + 1) % names.length], N), S = T.auction(A.xy, B.xy); let chunks = 0, most = 0, all = 0;
  while (!S.done && chunks < 1e5) { const t = performance.now(); S.work(chunk); const ms = performance.now() - t; most = Math.max(most, ms); all += ms; chunks++; }
  console.log(`${names[k % names.length]} → ${names[(k * 3 + 1) % names.length]}: ${one(S.to) ? 'взаимно однозначно' : 'НЕ взаимно однозначно'}, ставок ${S.bids}, порций ${chunks}, всего ${all.toFixed(0)} мс, порция ${(all / chunks).toFixed(2)} мс, самая долгая ${most.toFixed(1)} мс, гарантия ${pc(N * S.eps / (S.cost() - N * S.eps))}, фигура ${(t1 - t0).toFixed(0)} мс`);
}
