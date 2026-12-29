// Ткач для сцены weaver: маленький трансформер ткёт орнамент клетка за клеткой. Работает и в Node: tools/weaver/check.mjs.
// Устройство должно совпадать с tools/weaver/train.py, веса — в weaver-data.js.
(function () {
  'use strict';
  const SIDE = 20, CELLS = SIDE * SIDE, COLORS = 6, DIM = 64, HEADS = 4, LAYERS = 3, WIDE = 128, PART = DIM / HEADS, TURNS = PART / 2;
  // Челнок идёт туда и обратно: чётные ряды слева направо, нечётные — справа налево
  const ROW = Array.from({ length: CELLS }, (_, i) => Math.floor(i / SIDE)), COL = ROW.map((r, i) => (r % 2 ? SIDE - 1 - i % SIDE : i % SIDE));
  // Жребий у мастера осторожнее: уверен больше чем на firm — берёт лучшую нитку, а те, что хуже лучшей в 1/rare раз, не берёт никогда. Иначе одна случайная нитка сбивает шаг узора
  const MASTER = { firm: 0.6, rare: 0.05 };
  const order = (row, col) => row * SIDE + (row % 2 ? SIDE - 1 - col : col);

  // Все веса подряд: [имя, сколько чисел, разброс у новорождённой сети; 0 — нули, −1 — единицы]
  const PLAN = [['color', (COLORS + 1) * DIM, 0.5], ['rows', SIDE * DIM, 0.3], ['cols', SIDE * DIM, 0.3]];
  for (let i = 0; i < LAYERS; i++) for (const [n, size, k] of [['q', DIM * DIM, DIM ** -0.5], ['k', DIM * DIM, DIM ** -0.5], ['v', DIM * DIM, DIM ** -0.5], ['o', DIM * DIM, DIM ** -0.5 * 0.4], ['a', DIM * WIDE, DIM ** -0.5], ['b', WIDE * DIM, WIDE ** -0.5 * 0.4], ['c', WIDE, 0], ['n', DIM, -1], ['m', DIM, -1]]) PLAN.push([n + i, size, k]);
  PLAN.push(['last', DIM, -1], ['out', DIM * COLORS, 0.02]);
  const WEIGHTS = PLAN.reduce((sum, p) => sum + p[1], 0);

  function random(seed) { // mulberry32
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // Сеть, которую ещё не учили
  function newborn(rand) {
    const net = {}, normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    for (const [name, size, k] of PLAN) net[name] = Float32Array.from({ length: size }, () => (k > 0 ? normal() * k : -k));
    return net;
  }
  // Снимок обученной: у каждого куска свой масштаб, сами числа — по байту
  function unpack(shot) {
    const raw = atob(shot.w), net = {}; let at = 0;
    PLAN.forEach(([name, size], i) => { const w = new Float32Array(size), k = shot.scale[i]; for (let j = 0; j < size; j++) w[j] = (raw.charCodeAt(at++) << 24 >> 24) * k; net[name] = w; });
    return net;
  }

  // Поворот вопроса и ключа на угол по месту клетки (RoPE): так голове видно, насколько одна клетка дальше другой
  const COS = new Float32Array(CELLS * TURNS), SIN = new Float32Array(CELLS * TURNS);
  for (let i = 0; i < CELLS; i++) for (let j = 0; j < TURNS; j++) { const f = j % (TURNS / 2), a = (j < TURNS / 2 ? COL[i] : ROW[i]) * Math.PI / 2 ** (0.5 + 3.5 * f / (TURNS / 2 - 1)); COS[i * TURNS + j] = Math.cos(a); SIN[i * TURNS + j] = Math.sin(a); }
  function rotate(x, cell) {
    for (let h = 0; h < DIM; h += PART) for (let j = 0; j < TURNS; j++) { const c = COS[cell * TURNS + j], s = SIN[cell * TURNS + j], a = x[h + j], b = x[h + j + TURNS]; x[h + j] = a * c - b * s; x[h + j + TURNS] = a * s + b * c; }
  }
  function mul(x, w, y) {
    y.fill(0); const n = x.length, m = y.length;
    for (let i = 0; i < n; i++) { const v = x[i]; if (v !== 0) for (let j = 0, k = i * m; j < m; j++, k++) y[j] += v * w[k]; }
  }
  function norm(x, k, y) { let sum = 0; for (let i = 0; i < DIM; i++) sum += x[i] * x[i]; sum = 1 / Math.sqrt(sum / DIM + 1e-5); for (let i = 0; i < DIM; i++) y[i] = x[i] * k[i] * sum; }

  // Станок: ткань и память сети о ней. Ключи и значения прошлых клеток не пересчитываются
  function loom(net) {
    const keys = Array.from({ length: LAYERS }, () => new Float32Array(CELLS * DIM)), values = keys.map(() => new Float32Array(CELLS * DIM));
    const x = new Float32Array(DIM), h = new Float32Array(DIM), q = new Float32Array(DIM), k = new Float32Array(DIM), v = new Float32Array(DIM), y = new Float32Array(DIM), wide = new Float32Array(WIDE), out = new Float32Array(COLORS);
    const L = {
      net, n: 0, cloth: new Int8Array(CELLS).fill(-1), sure: new Float32Array(CELLS), chance: new Float32Array(COLORS),
      look: new Float32Array(LAYERS * HEADS * CELLS), // куда смотрела каждая голова: доля внимания на клетку
      // Думает о клетке n: chance — вероятности цветов
      think() {
        const { n, look } = L, before = n ? L.cloth[n - 1] : COLORS, was = Math.max(0, n - 1);
        look.fill(0);
        for (let i = 0; i < DIM; i++) x[i] = net.color[before * DIM + i] + net.rows[ROW[n] * DIM + i] + net.cols[COL[n] * DIM + i];
        for (let l = 0; l < LAYERS; l++) {
          norm(x, net['n' + l], h); mul(h, net['q' + l], q); mul(h, net['k' + l], k); mul(h, net['v' + l], v);
          rotate(q, n); rotate(k, was); // спрашивает новая клетка, а рассказывает уже сотканная
          const K = keys[l], V = values[l]; K.set(k, n * DIM); V.set(v, n * DIM); y.fill(0);
          for (let head = 0; head < HEADS; head++) {
            const from = head * PART, row = (l * HEADS + head) * CELLS; let top = -1e9, sum = 0;
            const score = L.score;
            for (let j = 0; j <= n; j++) { let d = 0; for (let i = from, p = j * DIM + from; i < from + PART; i++, p++) d += q[i] * K[p]; d /= Math.sqrt(PART); score[j] = d; if (d > top) top = d; }
            for (let j = 0; j <= n; j++) sum += score[j] = Math.exp(score[j] - top);
            for (let j = 0; j <= n; j++) { const a = score[j] / sum; if (j) look[row + j - 1] = a; for (let i = from, p = j * DIM + from; i < from + PART; i++, p++) y[i] += a * V[p]; }
          }
          mul(y, net['o' + l], h); for (let i = 0; i < DIM; i++) x[i] += h[i];
          norm(x, net['m' + l], h); mul(h, net['a' + l], wide); const c = net['c' + l]; for (let i = 0; i < WIDE; i++) wide[i] = Math.max(0, wide[i] + c[i]);
          mul(wide, net['b' + l], h); for (let i = 0; i < DIM; i++) x[i] += h[i];
        }
        norm(x, net.last, h); mul(h, net.out, out);
        const top = Math.max(...out); let sum = 0;
        for (let i = 0; i < COLORS; i++) sum += L.chance[i] = Math.exp(out[i] - top);
        for (let i = 0; i < COLORS; i++) L.chance[i] /= sum;
        return L.chance;
      },
      score: new Float64Array(CELLS),
      firm: 1, rare: 0, // обычный жребий; осторожный — MASTER
      // Ткёт клетку: цвет — жребий по вероятностям. bold — смелость: 0 — всегда самый вероятный
      weave(dice, bold = 1) {
        const p = L.think(); let pick = 0, sum = 0; const top = Math.max(...p), w = Array.from(p, (v) => (bold > 0.02 && v >= top * (top > L.firm ? 1 : L.rare) ? (v / top) ** (1 / bold) : 0));
        if (bold <= 0.02) pick = p.indexOf(top);
        else { for (const v of w) sum += v; let r = dice * sum; pick = w.findIndex((v) => (r -= v) < 0); if (pick < 0) pick = p.indexOf(top); }
        L.cloth[L.n] = pick; L.sure[L.n] = p[pick]; L.n++;
        return pick;
      },
    };
    return L;
  }

  // Что вышло: через сколько клеток узор повторяется и есть ли зеркало. Считает программа, а не сеть
  function judge(cloth) {
    const at = (r, c) => cloth[order(r, c)];
    const shift = (dr, dc) => { let ok = 0, all = 0; for (let r = 0; r + dr < SIDE; r++) for (let c = 0; c + dc < SIDE; c++) { all++; if (at(r, c) === at(r + dr, c + dc)) ok++; } return ok / all; };
    const best = (f, from, to) => { let step = from, top = -1; for (let i = from; i <= to; i++) { const v = f(i); if (v > top + 0.015) { top = v; step = i; } } return { step, ok: top }; }; // из равных — самый короткий
    const mirror = (flip) => { let axis = 0, top = -1; for (let a = 11; a <= 27; a++) { let ok = 0, all = 0; for (let r = 0; r < SIDE; r++) for (let c = 0; c < a - c; c++) if (a - c < SIDE) { all++; if ((flip ? at(c, r) === at(a - c, r) : at(r, c) === at(r, a - c))) ok++; } if (ok / all > top) { top = ok / all; axis = a; } } return { axis, ok: top }; };
    const side = best((i) => shift(0, i), 2, 12), down = best((i) => shift(i, 0), 2, 14);
    return { side, down, repeat: (side.ok + down.ok) / 2, upright: mirror(false), flat: mirror(true) };
  }

  window.WEAVER = { MASTER, SIDE, CELLS, COLORS, HEADS, LAYERS, WEIGHTS, ROW, COL, order, random, newborn, unpack, loom, judge };
})();
