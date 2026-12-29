// Обучение сцены «Прятки»: node tools/hide/train.mjs [поколений]
// Игра и метод — в src/hide-game.js. Команды учатся по очереди друг против друга, в том числе против прошлых версий соперника,
// иначе они ходят по кругу и забывают, как бороться со старыми уловками. Снимки складываются в tools/hide/work,
// в src/hide-data.js попадают уровни 2–4 каждой команды: первый, «с нуля», каждый раз случайный.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import vm from 'node:vm';

const file = (p) => new URL(p, import.meta.url);
globalThis.window = globalThis;
vm.runInThisContext(readFileSync(file('../../src/hide-game.js'), 'utf8'));
const H = window.HIDE;

// Игроки по правилам — неподвижная мерка для обеих команд
const WEIGHTS = [[-0.5, -2, -1, 2, -0.4, -0.3, 0.3, 1.2], [-0.4, 4, 2.5, 1.5, 0, -0.4, 0.4, 0]];
function rules(p, eye, own) {
  let x = 0, y = 0;
  for (let d = 0; d < H.DIRS; d++) { let v = 0; for (let c = 0; c < H.SEES; c++) v += WEIGHTS[p.role][c] * eye[d * H.SEES + c]; v = Math.exp(v * 2); x += v * Math.cos(d / H.DIRS * 2 * Math.PI); y += v * Math.sin(d / H.DIRS * 2 * Math.PI); }
  p.want = Math.atan2(y, x); p.go = 1; p.puff = own[1] > 0.3; return true;
}
const SHAPES = [0.6, 1, 1.4, 1.78, 2.1];
// teams[роль] — веса для каждого игрока команды, один набор на всех или 'rules'
function play({ teams, seed, crew, rounds = 1 }) {
  const n = crew[0] + crew[1], gain = new Array(n).fill(0), pick = (p) => { const t = teams[p.role]; return t.length === 1 ? t[0] : t[p.role ? p.id - crew[0] : p.id] || t[0]; };
  let caught = 0, done = 0, loot = 0; const size = Math.max(0.6, Math.min(2.2, n / 6)) * (0.75 + 0.5 * (seed % 7) / 6);
  const W = H.room({ asp: teams.some((t) => t.length > 1) ? Math.max(0.6, size) : SHAPES[seed % SHAPES.length], rand: H.random(seed), crew, brain: (p) => pick(p),
    after(W) { W.players.forEach((p, i) => { gain[i] += p.gain / rounds; }); caught += W.caught; loot += W.loot; done++; } });
  if (teams.includes('rules')) W.pilot = (p, eye, own) => teams[p.role] === 'rules' && rules(p, eye, own);
  while (done < rounds) W.step();
  return { gain, caught: caught / rounds / crew[0], loot: loot / rounds / crew[0], points: gain.slice(0, crew[0]).reduce((a, b) => a + b, 0) / crew[0] / 160 };
}

if (!isMainThread) parentPort.on('message', (job) => parentPort.postMessage(play(job)));
else {
  const GENS = +process.argv[2] || 300, CORES = Math.max(1, availableParallelism() - 4), pool = Array.from({ length: CORES }, () => new Worker(new URL(import.meta.url)));
  async function run(jobs) {
    const out = []; let next = 0;
    await Promise.all(pool.map(async (w) => { while (next < jobs.length) { const i = next++; w.postMessage(jobs[i]); out[i] = await new Promise((r) => w.once('message', r)); } }));
    return out;
  }
  // Среднее за раунд: caught — доля пойманных, loot — огоньков на прячущегося, points — его очки, где единица — просидеть в тени весь поиск. Комнаты у всех проверок одни и те же
  const duel = async (a, b, key = 'caught', n = 64) => { const res = await run(Array.from({ length: n }, (_, i) => ({ teams: [a, b], seed: 9000 + i, crew: [6, 2], rounds: 1 }))); return res.reduce((s, r) => s + r[key], 0) / n; };
  mkdirSync(file('work/'), { recursive: true });
  const rand = H.random(777), L = [0, 1].map(() => H.student(H.newborn(rand))), shots = [], SEATS = [8, 4], PAIRS = [88, 60];
  console.log('по правилам друг с другом: поймано', (await duel('rules', 'rules')).toFixed(2));
  for (let g = 0; g <= GENS; g++) {
    if (g < 40 ? g % 10 === 0 : g % 20 === 0) {
      // Искателей меряем и на новичках: сильные, бывает, разучиваются их ловить
      const w = L.map((l) => [...l.w]), s = { g, w, hide: await duel([w[0]], 'rules', 'points'), seek: (await duel('rules', [w[1]]) + await duel([shots[0]?.w[0] || w[0]], [w[1]])) / 2 }; shots.push(s);
      console.log(g, `прячутся: очки ${s.hide.toFixed(3)}, огоньков ${(await duel([w[0]], [w[1]], 'loot')).toFixed(2)}  ищут: поймано ${s.seek.toFixed(3)}  между собой: поймано ${(await duel([w[0]], [w[1]])).toFixed(3)}`);
      writeFileSync(file('work/shots.json'), JSON.stringify(shots));
    }
    for (const r of [0, 1]) {
      const eps = H.noises(rand, PAIRS[r]), minds = eps.flatMap((e) => [H.mutant(L[r].w, e, 1), H.mutant(L[r].w, e, -1)]), gain = new Float64Array(minds.length);
      // Каждый проходит две комнаты в разных компаниях. Соперник — нынешний, прошлый или игрок по правилам
      const jobs = [], who = [];
      for (let pass = 0; pass < 2; pass++) {
        const order = minds.map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
        for (let i = 0; i < order.length; i += SEATS[r]) {
          const ids = order.slice(i, i + SEATS[r]), foe = rand() < 0.5 ? [L[1 - r].w] : rand() < 0.6 ? [shots[Math.floor(rand() * shots.length)].w[1 - r]] : 'rules', teams = [];
          teams[r] = ids.map((k) => minds[k]); teams[1 - r] = foe; who.push(ids);
          jobs.push({ teams, seed: 1e5 + g * 1000 + r * 500 + jobs.length, crew: r ? [8, 4] : [8, 3], rounds: 1 });
        }
      }
      const res = await run(jobs);
      who.forEach((ids, j) => { const mine = ids.map((_, i) => res[j].gain[r ? 8 + i : i]), mean = mine.reduce((a, b) => a + b, 0) / mine.length, wide = Math.sqrt(mine.reduce((a, b) => a + (b - mean) ** 2, 0) / mine.length) + 5; ids.forEach((k, i) => { gain[k] += (mine[i] - mean) / wide; }); });
      H.improve(L[r], eps, gain, 0.03 * (1 - 0.7 * g / GENS));
    }
  }
  // Уровни: лучший снимок и первые, что прошли треть и две трети пути к нему
  const levels = ['hide', 'seek'].map((key, r) => {
    const top = shots.reduce((a, b) => (b[key] > a[key] ? b : a)), low = shots[0][key], way = (k) => shots.find((s) => s[key] >= low + (top[key] - low) * k), list = [way(0.33), way(0.67), top];
    console.log(key, list.map((s) => `${s.g}: ${s[key].toFixed(3)}`).join(', ')); return list.map((s) => s.w[r].map((v) => +v.toFixed(4)));
  });
  writeFileSync(file('../../src/hide-data.js'), `// Веса обученных команд для сцены «Прятки»: [прячущиеся, искатели], в каждой уровни 2–4. Файл пишет tools/hide/train.mjs, руками не править.\nwindow.HIDE_LEVELS = ${JSON.stringify(levels)};\n`);
  process.exit(0);
}
