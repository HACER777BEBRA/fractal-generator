// Учатся ли полковники: node tools/blotto/check.mjs [первый сид] [сколько сидов] [уроков] [n=холмов или любое число из SET ...]
// Печатает, сколько лишних очков взял бы лучший ответ на каждую сторону (0 % — обыграть нельзя), и сверяет производные.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../src/blotto-net.js', import.meta.url), 'utf8'));
const { SET, ...B } = window.BLOTTO, [first = '1', seeds = '3', lessons = '6000', ...sets] = process.argv.slice(2), K = { n: 5 };
for (const p of sets) { const [k, v] = p.split('='); (k in K ? K : SET)[k] = +v; }

{ // производная из blame() против разности: веса сдвигаем, шум повторяем
  const net = B.colonel(B.random(5), 4), prices = [0.1, 0.2, 0.3, 0.4], d = [0.7, -0.4, 1.1, 0.2], value = () => net.place(prices, B.random(9)).reduce((a, v, i) => a + v * d[i], 0);
  value(); net.blame(d); let worst = 0;
  for (let i = 0; i < B.WEIGHTS; i++) { const w = net.w[i]; net.w[i] = w + 1e-5; const up = value(); net.w[i] = w - 1e-5; const down = value(); net.w[i] = w; worst = Math.max(worst, Math.abs((up - down) / 2e-5 - net.g[i])); }
  console.log(`весов ${B.WEIGHTS}, наибольшее расхождение производных ${worst.toExponential(1)}`);
}
const ends = [];
const pc = (v) => (v * 100).toFixed(1).replace('.', ',');
for (let seed = +first; seed < +first + +seeds; seed++) {
  const values = B.map(B.random(seed), K.n), W = B.war(seed, { n: K.n, values }), line = []; let spent = 0;
  for (let i = 0; i <= +lessons; i++) { if (i % Math.ceil(+lessons / 8) === 0) line.push(`${i}: ${pc(W.judge(0, 2000))}/${pc(W.judge(1, 2000))}`); const t = performance.now(); W.lesson(); spent += performance.now() - t; }
  console.log(`сид ${seed}, очки ${values.join(' ')}, урок ${(spent / lessons).toFixed(2)} мс | ${line.join('  ')}`);
  ends.push(...line.slice(-4).flatMap((t) => t.split(': ')[1].split('/').map((v) => parseFloat(v.replace(',', '.')))));
  console.log(`  на экране сейчас: ${pc(W.judge(0))}/${pc(W.judge(1))}`);
  if (seed === +first && !sets.includes('brief=1')) W.sides.forEach((s, k) => W.values.forEach((v, f) => console.log(`  ${k ? 'B' : 'A'} холм ${v}: ${Array.from(s.hist[f], (h) => (h * B.BINS / 1.5).toFixed(1)).join(' ')}`)));
}
console.log(`в среднем за последние замеры ${(ends.reduce((a, b) => a + b, 0) / ends.length).toFixed(2).replace('.', ',')} %, худший ${Math.max(...ends).toFixed(1).replace('.', ',')} %`);
