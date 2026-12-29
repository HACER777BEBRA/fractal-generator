// «Разборчивая невеста»: очередь женихов, правило выбора и точная теория. Без браузера: tools/secretary/check.mjs запускает это в Node.
// Порог r — скольких первых пропустить, от 0 до n − 1. Места считаются с нуля, рост 0 … n − 1, лучший — n − 1.
(function () {
  'use strict';
  function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // Случайная очередь
  function queue(rand, n, out = new Uint8Array(n)) { for (let i = 0; i < n; i++) { const j = Math.floor(rand() * (i + 1)); out[i] = out[j]; out[j] = i; } return out; }

  // Кого возьмут при пороге r: первого, кто выше всех пропущенных, а если такого нет — последнего
  function pick(line, r) { const n = line.length; let bar = -1; for (let i = 0; i < r; i++) bar = Math.max(bar, line[i]); for (let i = r; i < n; i++) if (line[i] > bar) return i; return n - 1; }

  // Все пороги [от, до], при которых эта очередь выиграна. Лучшего (место b) дождутся, только если самого высокого
  // из стоящих до него (место m) пропустили: m < r ≤ b. Если лучший стоит первым, выигрывает лишь r = 0
  function wins(line) { const b = line.indexOf(line.length - 1); let m = -1; for (let i = 0; i < b; i++) if (m < 0 || line[i] > line[m]) m = i; return [m + 1, b]; }

  // Точная вероятность взять лучшего для каждого порога: r/n · Σ 1/(i − 1), i от r + 1 до n; без пропуска — 1/n
  function theory(n) { const p = new Float64Array(n); let sum = 0; for (let r = n - 1; r > 0; r--) { sum += 1 / r; p[r] = r / n * sum; } p[0] = 1 / n; return p; }
  const best = (p) => p.reduce((k, v, i) => (v > p[k] ? i : k), 0);

  window.SECRETARY = { random, queue, pick, wins, theory, best };
})();
