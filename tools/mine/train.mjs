// Обучение сцены «Штольня»: node tools/mine/train.mjs [поколений]
// Игра и метод — в src/mine-game.js. В каждом матче пять Шелли и пять Буллов, у каждого своя чуть изменённая сеть.
// Парный матч повторяет первый с теми же случайными числами, но все изменения взяты с обратным знаком: так удача меньше мешает сравнению.
// Снимки складываются в tools/mine/work. Уровни 2–4 каждого бойца записывает в src/mine-data.js отдельная команда,
// у неё номера поколений: node tools/mine/train.mjs pick 5 50 500. Первый уровень, «с нуля», каждый раз случайный.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import vm from 'node:vm';

const file = (p) => new URL(p, import.meta.url);
globalThis.window = globalThis;
vm.runInThisContext(readFileSync(file('../../src/mine-game.js'), 'utf8'));
const M = window.MINE, KINDS = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1];

// minds — веса каждого из десяти
function play({ minds, seed }) {
  let end = null; const W = M.match({ rand: M.random(seed), kinds: KINDS, brain: (p) => minds[p.id], after: (w) => { end = w.players.map((p) => ({ gain: M.reward(p), place: p.place, kills: p.kills, dealt: p.dealt, cubes: p.cubes, broke: p.broke })); end.time = w.clock; } });
  while (!end) W.step(); return { who: end, time: end.time };
}

if (!isMainThread) parentPort.on('message', (job) => parentPort.postMessage(play(job)));
else if (process.argv[2] === 'pick') {
  const shots = JSON.parse(readFileSync(file('work/shots.json'))), pick = process.argv.slice(3).map((g) => shots.find((s) => s.g === +g));
  if (pick.length !== 3 || pick.includes(undefined)) throw new Error(`Нужны три поколения из: ${shots.map((s) => s.g).join(', ')}`);
  writeFileSync(file('../../src/mine-data.js'), `// Веса бойцов «Штольни»: [Шелли, Булл], у каждого уровни 2–4 (поколения ${pick.map((s) => s.g).join(', ')}). Пишет tools/mine/train.mjs\nwindow.MINE_LEVELS = [\n${[0, 1].map((k) => `  [\n${pick.map((s) => `    [${s.w[k].map((v) => String(+v.toFixed(3)).replace(/^(-?)0\./, '$1.')).join(',')}],`).join('\n')}\n  ],`).join('\n')}\n];\n`);
} else {
  const GENS = +process.argv[2] || 200, CORES = Math.max(1, availableParallelism() - 2), pool = Array.from({ length: CORES }, () => new Worker(new URL(import.meta.url)));
  async function run(jobs) {
    const out = []; let next = 0;
    await Promise.all(pool.map(async (w) => { while (next < jobs.length) { const i = next++; w.postMessage(jobs[i]); out[i] = await new Promise((r) => w.once('message', r)); } }));
    return out;
  }
  // Неподвижная мерка: один проверяемый боец среди девяти соперников со старыми весами. Среднее место из десяти
  const exam = async (w, foes, n = 80) => {
    const all = await run([0, 1].flatMap((k) => Array.from({ length: n }, (_, i) => ({ seed: 5000 + i, minds: KINDS.map((kind, j) => (j === k ? w : foes)[kind]) }))));
    return [0, 1].map((k) => { const res = all.slice(k * n, k * n + n).map((r) => r.who[k]); return { place: res.reduce((s, p) => s + p.place, 0) / n, wins: res.filter((p) => p.place === 1).length / n, kills: res.reduce((s, p) => s + p.kills, 0) / n }; });
  };
  mkdirSync(file('work/'), { recursive: true });
  const rand = M.random(4242), L = [0, 1].map(() => M.student(M.newborn(rand))), PAIRS = 60, shots = [], t0 = Date.now();
  const show = (r) => r.map((e, k) => `${['Шелли', 'Булл'][k]} место ${e.place.toFixed(1)} побед ${(e.wins * 100).toFixed(0)}% убийств ${e.kills.toFixed(1)}`).join(', ');
  let first = null;
  for (let g = 0; g <= GENS; g++) {
    if (g < 40 ? g % 10 === 0 : g % 50 === 0) {
      const w = L.map((l) => [...l.w]); first = first || w; const back = shots.findLast((s) => s.g <= g / 2) || { w };
      const self = await run(Array.from({ length: 40 }, (_, i) => ({ seed: 9000 + i, minds: KINDS.map((k) => w[k]) }))), all = self.flatMap((r) => r.who), mean = (f) => all.reduce((s, p) => s + f(p), 0) / all.length;
      shots.push({ g, w }); writeFileSync(file('work/shots.json'), JSON.stringify(shots));
      console.log(g, `${((Date.now() - t0) / 1000).toFixed(0)}с | против новичков:`, show(await exam(w, first)), '| против себя вдвое моложе:', show(await exam(w, back.w)), `| между собой: ящиков ${mean((p) => p.broke).toFixed(1)}, убийств ${mean((p) => p.kills).toFixed(2)}, ящиков у Шелли ${(all.filter((_, i) => i % 2 === 0).reduce((s, p) => s + p.broke, 0) / all.length * 2).toFixed(1)}, матч ${(self.reduce((s, r) => s + r.time, 0) / 40).toFixed(0)}с, место Шелли ${(all.filter((_, i) => i % 2 === 0).reduce((s, p) => s + p.place, 0) / all.length * 2).toFixed(2)}`);
    }
    const eps = L.map(() => M.noises(rand, PAIRS)), minds = eps.map((list, k) => list.map((e) => [M.mutant(L[k].w, e, 1), M.mutant(L[k].w, e, -1)])), gain = [0, 1].map(() => new Float64Array(PAIRS * 2)), jobs = [], who = [];
    // Первый круг — все против всех нынешних. Второй — новая сеть одного бойца против прошлых версий другого, иначе учатся бить только сегодняшнего соперника
    const past = [0, 1].map(() => shots[Math.floor(rand() * shots.length)].w);
    for (let pass = 0; pass < 2; pass++) {
      const deck = [0, 1].map(() => { const o = Array.from({ length: PAIRS }, (_, i) => i); for (let i = PAIRS - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; });
      for (let m = 0; m < PAIRS / 5; m++) {
        const seed = Math.floor(rand() * 2 ** 31), seat = KINDS.map((k, i) => deck[k][m * 5 + (i >> 1)]);
        for (const side of [0, 1]) for (const old of pass ? [0, 1] : [-1]) { jobs.push({ seed, minds: KINDS.map((k, i) => (k === old ? past[old][k] : minds[k][seat[i]][side])) }); who.push(KINDS.map((k, i) => (k === old ? null : [k, seat[i] * 2 + side]))); }
      }
    }
    (await run(jobs)).forEach((r, j) => r.who.forEach((p, i) => { if (!who[j][i]) return; const [k, id] = who[j][i]; gain[k][id] += p.gain; }));
    for (const k of [0, 1]) M.improve(L[k], eps[k], gain[k], g < 100 ? 0.04 : g < 250 ? 0.025 : 0.015);
  }
  pool.forEach((w) => w.terminate());
}
