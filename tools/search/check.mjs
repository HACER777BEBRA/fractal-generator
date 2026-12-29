// Честен ли поиск корабля и помогает ли карта вероятностей: node tools/search/check.mjs [поисков] [самолётов] [зоркость] [ширина карты]
// Сиды считаются в нескольких потоках сразу, время шага — в самом конце, когда процессор свободен.
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../src/search-solver.js', import.meta.url), 'utf8'));
const S = window.SEARCH, SHOWN = S.SET.limit, EACH = 5; // EACH — поисков подряд на один сид
const open = ({ planes, sharp, asp }, seed, blind) => S.hunt(seed, { asp, planes, blind, sharp: () => sharp, swift: () => 1 });

function series(set, seed, blind) {
  const G = open(set, seed, blind), took = [], shares = []; let worst = 0, off = 0;
  for (let i = 0; G.finds + G.lost < EACH; i++) {
    const before = G.left, gone = G.lost, seen = G.step();
    if (G.lost > gone) { took.push(S.SET.limit / 60); shares.push(1); }
    if (seen) { took.push(G.last / 60); shares.push(1 - before + (before - G.left) / 2); }
    if (G.phase !== 'search') continue;
    if (i % 97 === 0) worst = Math.max(worst, Math.abs(G.total - G.left));
    for (const m of G.planes) off = Math.max(off, Math.abs(m.x) - set.asp / 2, Math.abs(m.y) - 0.5);
  }
  return { blind, took, shares, worst, off };
}

if (!isMainThread) {
  S.SET.rest = 1; S.SET.limit = 18000; // отдых не нужен; пять минут вместо обычного предела, иначе трудные поиски выпали бы из калибровки
  parentPort.on('message', ([seed, blind]) => parentPort.postMessage(series(workerData, seed, blind)));
} else {
  const [n, planes, sharp, asp] = [300, 3, 0.65, 16 / 9].map((v, i) => +(process.argv[2 + i] ?? v)), set = { planes, sharp, asp };
  const jobs = [...Array(Math.ceil(Math.max(40, n / 8) / EACH)).keys()].map((i) => [i + 1, true]).concat([...Array(Math.ceil(n / EACH)).keys()].map((i) => [i + 1, false])), done = [];
  await Promise.all(Array.from({ length: Math.min(6, Math.max(1, availableParallelism() - 1), jobs.length) }, () => new Promise((ok, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: set }), next = () => { const job = jobs.shift(); if (job) w.postMessage(job); else w.terminate().then(ok); };
    w.on('message', (r) => { done.push(r); next(); }); w.on('error', fail); next();
  })));
  const f = (v, k = 1) => v.toFixed(k), gather = (blind) => { const l = done.filter((r) => r.blind === blind); return { took: l.flatMap((r) => r.took).sort((a, b) => a - b), shares: l.flatMap((r) => r.shares), worst: Math.max(...l.map((r) => r.worst)), off: Math.max(...l.map((r) => r.off)) }; };
  const at = (a, q) => f(a[Math.floor(q * (a.length - 1))]), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, A = gather(false), B = gather(true);
  console.log(`сумма вероятностей: расхождение не больше ${A.worst.toExponential(1)}`);
  console.log(`калибровка (поисков ${A.shares.length}): проверено p карты → найдено`);
  let gap = 0; for (let k = 1; k < 10; k++) { const q = k / 10, got = A.shares.filter((v) => v <= q).length / A.shares.length; gap = Math.max(gap, Math.abs(got - q)); console.log(`  ${f(q)} → ${f(got, 2)}`); }
  console.log(`  наибольшая разница ${f(gap, 3)}, случайный разброс до ${f(1.36 / Math.sqrt(A.shares.length), 3)}`);
  console.log(`поиск по карте: среднее ${f(mean(A.took))} с, половина до ${at(A.took, 0.5)} с, 10–90 %: ${at(A.took, 0.1)}–${at(A.took, 0.9)} с`);
  console.log(`полёт наугад (поисков ${B.took.length}): среднее ${f(mean(B.took))} с, половина до ${at(B.took, 0.5)} с`);
  console.log(`не успели бы за ${SHOWN / 60} с: ${f(100 * A.took.filter((v) => v * 60 > SHOWN).length / A.took.length)} %; за край карты: ${f(Math.max(0, A.off), 3)} высоты`);
  // Время шага: как в показе, со всеми остановками
  const G = open(set, 1, false), ms = []; for (let i = 0; i < 9000; i++) { const t = performance.now(); G.step(); G.blend(0.1); ms.push(performance.now() - t); }
  ms.sort((a, b) => a - b); console.log(`шаг: среднее ${f(mean(ms), 2)} мс, 99 % до ${f(ms[8910], 1)} мс, самый долгий ${f(ms[8999], 1)} мс`);
}
