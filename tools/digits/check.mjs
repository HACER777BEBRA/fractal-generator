// Как сеть учит цифры: node tools/digits/check.mjs [сид] [сила расстройки] [скорость].
// Печатает точность по ходу урока, время одного шага, точность по каждой цифре и чем её путают.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../src/digits-net.js', import.meta.url), 'utf8'));
const D = window.DIGITS, [seed = '1', shake = '1', rate = '1'] = process.argv.slice(2), rand = D.random(+seed), names = [1, 2, 3, 4, 5, 6, 7, 8, 9, '—'];
const C = D.course(rand, { shake: +shake, rate: () => +rate }), exam = Array.from({ length: 3000 }, ((r) => () => D.example(r))(D.random(777)));
const score = () => exam.filter((e) => C.net.ask(e.pix) === e.label).length / exam.length, pc = (v) => `${(v * 100).toFixed(1)} %`;
for (let i = 0; i < C.WARM; i++) C.warm(i);
const out = [`0 с: ${pc(score())}`]; let spent = 0;
for (let i = 1; i <= 45 * 60; i++) { const t = performance.now(); C.step(rand); spent += performance.now() - t; if (i % 180 === 0) out.push(`${i / 60} с: ${pc(score())}`); }
console.log(`сид ${seed}\n${out.join(', ')}\nшаг ${(spent / 2700).toFixed(3)} мс, примеров ${C.seen}`);
for (let k = 0; k < D.OUT; k++) {
  const mine = exam.filter((e) => e.label === k), wrong = {}; let ok = 0;
  for (const e of mine) { const a = C.net.ask(e.pix); if (a === k) ok++; else wrong[names[a]] = (wrong[names[a]] || 0) + 1; }
  console.log(`${names[k]}: ${pc(ok / mine.length)}  ${Object.entries(wrong).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([a, n]) => `${a} ×${n}`).join(', ')}`);
}
