// Сходится ли копилка отрезков с прямым розыгрышем и с точной формулой: node tools/secretary/check.mjs [очередей] [сид]
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../src/secretary-solver.js', import.meta.url), 'utf8'));
const S = window.SECRETARY, [runs, seed] = [200000, 1].map((v, i) => +(process.argv[2 + i] ?? v)), pc = (v) => `${(v * 100).toFixed(2)} %`;
let bad = 0;
for (const n of [1, 2, 3, 10, 30, 60]) {
  const rand = S.random(seed + n), count = new Float64Array(n), p = S.theory(n);
  let wrong = 0;
  for (let k = 0; k < runs; k++) {
    const q = S.queue(rand, n), [a, b] = S.wins(q); for (let r = a; r <= b; r++) count[r]++;
    if (k < 5000) for (let r = 0; r < n; r++) if ((q[S.pick(q, r)] === n - 1) !== (r >= a && r <= b)) wrong++;
  }
  // Формула из учебника, посчитанная в лоб
  const plain = (r) => { if (!r) return 1 / n; let sum = 0; for (let i = r + 1; i <= n; i++) sum += 1 / (i - 1); return r / n * sum; };
  const off = Math.max(...p.map((v, r) => Math.abs(v - plain(r)))), z = Math.max(...p.map((v, r) => (v < 1 ? Math.abs(count[r] / runs - v) / Math.sqrt(v * (1 - v) / runs) : 0))), top = S.best(p);
  if (wrong || off > 1e-12 || z > 4.5) bad++;
  console.log(`n = ${n}: лучший порог ${top} (${pc(top / n)}), теория ${pc(p[top])}, на деле ${pc(count[top] / runs)}, без пропуска ${pc(count[0] / runs)} при ${pc(1 / n)}; расхождений с розыгрышем ${wrong}, худшее отклонение ${z.toFixed(1)} σ`);
}
console.log(bad ? 'ОШИБКА' : 'всё сходится'); process.exit(bad ? 1 : 0);
