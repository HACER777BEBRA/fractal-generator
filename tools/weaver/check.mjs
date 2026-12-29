// Как ткёт Ткач: node tools/weaver/check.mjs [первый сид] [сколько тканей] [смелость]
// Сверяет расчёт с PyTorch (если рядом есть work/sample*.json), потом ткёт и считает повтор, зеркало и на что смотрят головы.
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
for (const f of ['weaver-net', 'weaver-data']) vm.runInThisContext(readFileSync(new URL(`../../src/${f}.js`, import.meta.url), 'utf8'));
const { SIDE, CELLS, HEADS, LAYERS, ROW, COL, ...W } = window.WEAVER, [first = '1', many = '40', bold = '1'] = process.argv.slice(2);
const pc = (v) => `${(v * 100).toFixed(0)} %`, mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
console.log(`весов ${W.WEIGHTS}`);

for (let level = 0; level <= window.WEAVER_DATA.length; level++) {
  const shot = window.WEAVER_DATA[level - 1], file = new URL(`work/sample${level}.json`, import.meta.url), net = shot ? W.unpack(shot) : W.newborn(W.random(+first));
  if (shot && existsSync(file)) {
    const { cloth, chance } = JSON.parse(readFileSync(file)), L = W.loom(net); let worst = 0;
    for (let i = 0; i < CELLS; i++) { L.think().forEach((v, k) => { worst = Math.max(worst, Math.abs(v - chance[i][k])); }); L.cloth[L.n++] = cloth[i]; }
    console.log(`  самое большое расхождение с PyTorch: ${worst.toFixed(4)}`);
  }
  const list = [], sure = [[], []], same = new Float64Array(LAYERS * HEADS), near = new Float64Array(LAYERS * HEADS); let spent = 0, art = null, looks = 0;
  for (let i = 0; i < +many; i++) {
    const dice = W.random(+first * 1000 + i), L = W.loom(net), t = performance.now(); if (level === window.WEAVER_DATA.length) Object.assign(L, W.MASTER);
    while (L.n < CELLS) {
      const n = L.n; L.weave(dice(), +bold); sure[n < 100 ? 0 : 1].push(L.sure[n]);
      if (n >= CELLS / 2 && n % 7 === 0) { looks++; for (let h = 0; h < LAYERS * HEADS; h++) for (let j = 0; j < n; j++) { const a = L.look[h * CELLS + j]; if (L.cloth[j] === L.cloth[n]) same[h] += a; if (Math.max(Math.abs(ROW[j] - ROW[n]), Math.abs(COL[j] - COL[n])) < 2) near[h] += a; } }
    }
    spent += performance.now() - t; list.push(W.judge(L.cloth)); if (i < 4) (art ||= []).push(L.cloth);
  }
  console.log(`${shot ? `${shot.steps} шагов` : 'без учёбы'}: повтор ${pc(mean(list.map((j) => j.repeat)))}, найден (от 93 %) у ${list.filter((j) => j.repeat > 0.93).length} из ${many}; зеркало от 95 % у ${list.filter((j) => Math.max(j.upright.ok, j.flat.ok) > 0.95).length}; уверенность вначале ${pc(mean(sure[0]))}, потом ${pc(mean(sure[1]))}; клетка ${(spent / many / CELLS).toFixed(3)} мс`);
  console.log(`  головы, внимание на клетки того же цвета: ${[...same].map((v) => pc(v / looks)).join(' ')}\n  на соседей: ${[...near].map((v) => pc(v / looks)).join(' ')}`);
  for (let r = 0; r < SIDE; r++) console.log('  ' + art.map((c) => Array.from({ length: SIDE }, (_, k) => '.#o+@-'[c[W.order(r, k)]]).join('')).join('   '));
}
