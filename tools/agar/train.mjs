// Обучение игроков сцены «Агарио»: node tools/agar/train.mjs [поколений]
// Игра и метод — в src/agar-game.js. Партии идут на всех ядрах, снимки сети складываются в tools/agar/work,
// а в src/agar-data.js попадают три уровня из четырёх: первый, «с нуля», каждый раз случайный.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import vm from 'node:vm';

const file = (p) => new URL(p, import.meta.url);
globalThis.window = globalThis;
vm.runInThisContext(readFileSync(file('../../src/agar-game.js'), 'utf8'));
const A = window.AGAR;

// Игрок по правилам — неподвижная мерка: убегает от угрозы, гонится за добычей, иначе ест
function rules(p, me, eye) {
  let x = 0, y = 0;
  for (let d = 0; d < 12; d++) {
    const e = (c) => eye[d * 7 + c], v = e(0) * 0.6 + e(1) * 1.5 - e(3) * 4 - e(5) * 0.5;
    x += v * Math.cos(d / 12 * 2 * Math.PI); y += v * Math.sin(d / 12 * 2 * Math.PI);
  }
  const l = Math.hypot(x, y); if (l > 1e-6) { p.dx = x / l; p.dy = y / l; }
  p.split = false; return true;
}
const SHAPES = [0.55, 1, 1.6, 1.78, 2.2];
function play({ minds, seed, ticks, ruled }) { // ruled — сколько последних игроков играют по правилам
  const rand = A.random(seed), asp = SHAPES[seed % SHAPES.length], n = minds.length + ruled;
  const W = A.arena({ asp: n / A.CROWD * (asp / 1.6), rand, players: n, meals: Math.round(n / A.CROWD * (asp / 1.6) * A.MEALS), brain: (i) => minds[i] });
  if (ruled) W.pilot = (p, me, eye) => p.id >= minds.length && rules(p, me, eye);
  let cut = 0; for (let i = 0; i < ticks; i++) { W.step(); for (let k = 0; k < minds.length; k++) cut += W.players[k].parts.length > 1; }
  return W.players.map((p) => [p.sum / ticks, p.kills, p.deaths, p.meals, p.starved, 100 * cut / ticks / minds.length, p.hunts]);
}

if (!isMainThread) parentPort.on('message', (job) => parentPort.postMessage(play(job)));
else {
  const GENS = +process.argv[2] || 150, CROWD = 28, CORES = Math.max(1, availableParallelism() - 1), pool = Array.from({ length: CORES }, () => new Worker(new URL(import.meta.url)));
  const PAIRS = CROWD / 2 * CORES * Math.ceil(10 / CORES); // партий кратно числу потоков, чтобы ни один не простаивал
  async function run(jobs) {
    const out = []; let next = 0;
    await Promise.all(pool.map(async (w) => { while (next < jobs.length) { const i = next++; w.postMessage(jobs[i]); out[i] = await new Promise((r) => w.once('message', r)); } }));
    return out;
  }
  // Мерка: четверть игроков — проверяемая сеть, остальные играют по правилам. Партии у всех сетей одни и те же
  async function exam(w) {
    const res = await run(Array.from({ length: 22 }, (_, i) => ({ minds: Array(7).fill(w), seed: 9000 + i, ticks: 2400, ruled: 21 })));
    const mean = (list, k) => list.reduce((s, r) => s + r[k], 0) / list.length, me = res.flatMap((r) => r.slice(0, 7)), them = res.flatMap((r) => r.slice(7));
    return { score: mean(me, 0) - mean(them, 0), mass: mean(me, 0), kills: mean(me, 1), deaths: mean(me, 2), meals: mean(me, 3), starved: mean(me, 4), split: mean(me, 5), hunts: mean(me, 6) };
  }
  mkdirSync(file('work/'), { recursive: true });
  const rand = A.random(20261229), L = A.student(A.newborn(rand)), shots = [];
  for (let g = 0; g <= GENS; g++) {
    if (g < 40 ? g % 5 === 0 : g % (g < 100 ? 25 : 50) === 0) {
      const e = await exam(L.w); shots.push({ g, ...e, w: [...L.w] });
      console.log(g, Object.entries(e).map(([k, v]) => `${k} ${v.toFixed(2)}`).join('  '));
      writeFileSync(file('work/shots.json'), JSON.stringify(shots));
    }
    const eps = A.noises(rand, PAIRS), minds = eps.flatMap((e) => [A.mutant(L.w, e, 1), A.mutant(L.w, e, -1)]);
    const order = minds.map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const jobs = []; for (let i = 0; i < order.length; i += CROWD) jobs.push(order.slice(i, i + CROWD));
    const res = await run(jobs.map((ids, i) => ({ minds: ids.map((k) => minds[k]), seed: 1e5 + g * 100 + i, ticks: 1200, ruled: 0 })));
    // Успех считаем относительно своей партии: арены бывают щедрее и беднее
    const gain = new Float64Array(minds.length);
    jobs.forEach((ids, j) => { const mean = res[j].reduce((s, r) => s + r[0], 0) / ids.length; ids.forEach((k, i) => { gain[k] = res[j][i][0] - mean; }); });
    A.improve(L, eps, gain, 0.03 * (1 - 0.7 * g / GENS));
  }
  // Отлично — лучший снимок, а среди равных (0,03 — погрешность мерки) тот, что чаще охотится броском: смотреть интереснее; остальные уровни — первые, что прошли четверть и две трети пути к нему
  const best = Math.max(...shots.map((s) => s.score)), top = shots.filter((s) => s.score > best - 0.03).reduce((a, b) => (b.hunts > a.hunts ? b : a)), low = shots[0].score, way = (k) => shots.find((s) => s.score >= low + (top.score - low) * k);
  const levels = [way(0.25), way(0.65), top];
  console.log('уровни:', levels.map((s) => `${s.g}: ${s.score.toFixed(2)}`).join(', '));
  writeFileSync(file('../../src/agar-data.js'), `// Веса обученных игроков для сцены «Агарио», по порядку уровней 2–4. Файл пишет tools/agar/train.mjs, руками не править.\nwindow.AGAR_LEVELS = ${JSON.stringify(levels.map((s) => s.w.map((v) => +v.toFixed(4))))};\n`);
  process.exit(0);
}
