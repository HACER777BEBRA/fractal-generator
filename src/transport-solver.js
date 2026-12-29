// «Оптимальная перевозка»: фигуры, песчинки в них и самый дешёвый план — какой песчинке куда лететь.
// Без браузера: tools/transport/check.mjs запускает это в Node.
(function () {
  'use strict';
  const LOOSE = 0.01; // план считается готовым, когда он заведомо не дороже лучшего больше чем на 1 %
  function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------- Фигуры: меньше нуля — внутри. Размер примерно от −1 до 1, wide — вытянута вбок, turn — насколько можно повернуть ----------
  const TAU = Math.PI * 2, len = Math.hypot, disc = (x, y, a, b, r) => len(x - a, y - b) - r;
  const EIGHT = Array.from({ length: 56 }, (_, i) => { const a = i / 56 * TAU, k = 1.45 / (1 + Math.sin(a) ** 2); return [Math.cos(a) * k, Math.sin(a) * Math.cos(a) * k * 1.25]; });
  const ISLES = [[-1.35, 0.3, 0.36], [-0.62, -0.42, 0.42], [0.02, 0.42, 0.3], [0.62, -0.3, 0.36], [1.32, 0.22, 0.45]];
  const SHAPES = {
    ring: { turn: 0, f: (x, y) => Math.abs(len(x, y) - 0.76) - 0.24 },
    star: { turn: 0.3, f(x, y) { const a = TAU / 5, q = Math.abs(((Math.atan2(x, y) + a * 5.5) % a) - a / 2), r = len(x, y), u = r * Math.cos(q), v = r * Math.sin(q); return (u - 1) * 0.324 + v * 0.63; } }, // луч звезды: прямая от вершины к впадине
    spiral: { turn: 3, f(x, y) { const r = len(x, y), w = (Math.atan2(y, x) / TAU * 2 + r * 2.1 + 4) % 1; return Math.max(Math.abs(w - 0.5) - 0.27, r - 1, 0.1 - r); } },
    moon: { turn: 0.5, f: (x, y) => Math.max(len(x, y) - 1, 0.8 - len(x - 0.48, y - 0.12)) },
    heart: { turn: 0.15, f(x, y) { x *= 1.2; y = y * 1.2 + 0.1; const q = x * x + y * y - 1; return q * q * q - x * x * y * y * y; } },
    wave: { wide: true, turn: 0, f: (x, y) => Math.max(Math.abs(y - 0.42 * Math.sin(x * 3.6)) - 0.24, Math.abs(x) - 1.72) },
    isles: { wide: true, turn: 0, f: (x, y) => Math.min(...ISLES.map(([a, b, r]) => disc(x, y, a, b, r))) },
    knot: { turn: 3, f: (x, y) => Math.min(...[0, 1, 2].map((i) => Math.abs(disc(x, y, Math.sin(i * TAU / 3) * 0.46, Math.cos(i * TAU / 3) * 0.46, 0.44)) - 0.115)) },
    eight: { wide: true, turn: 0, f(x, y) { let d = 9; for (let i = 0; i < EIGHT.length; i++) { const u = x - EIGHT[i][0], v = y - EIGHT[i][1], q = u * u + v * v; if (q < d) d = q; } return d - 0.04; } },
    flower: { turn: 1, f(x, y) { const r = len(x, y); return Math.max(r - 0.72 - 0.28 * Math.cos(6 * Math.atan2(y, x)), 0.26 - r); } },
    sun: { turn: 1, f(x, y) { const r = len(x, y), a = TAU / 10, q = Math.abs(((Math.atan2(y, x) + TAU) % a) - a / 2); return Math.min(r - 0.48, Math.max(r * Math.sin(q) - 0.075, r - 1, 0.6 - r)); } },
  };

  // Порядок фигур: перемешанный круг, поэтому соседние всегда разные
  function order(rand) { const list = Object.keys(SHAPES); for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; }

  // Песчинки фигуры: дрожащая сетка, лишние убраны наугад. Возвращает xy = [x, y, x, y, …] и шаг между песчинками
  function points(rand, name, n) {
    const { f, turn, wide } = SHAPES[name], a = (rand() * 2 - 1) * turn, c = Math.cos(a), s = Math.sin(a), W = wide ? 1.95 : 1.1, H = wide ? 0.85 : 1.1, inside = (x, y) => f(x * c + y * s, y * c - x * s) < 0;
    let area = 0; const G = 0.03; for (let y = -H; y < H; y += G) for (let x = -W; x < W; x += G) if (inside(x, y)) area += G * G;
    for (let gap = Math.sqrt(area / n); ; gap *= 0.995) {
      const list = [], ox = rand() * gap, oy = rand() * gap; let row = 0;
      for (let y = oy - H; y < H; y += gap * 0.866, row++) for (let x = ox - W + (row % 2) * gap / 2; x < W; x += gap * 1.1547) { const u = x + (rand() - 0.5) * gap * 0.35, v = y + (rand() - 0.5) * gap * 0.35; if (inside(u, v)) list.push(u, v); }
      let m = list.length / 2; if (m < n) continue;
      for (; m > n; m--) { const k = Math.floor(rand() * m) * 2; list[k] = list[m * 2 - 2]; list[k + 1] = list[m * 2 - 1]; }
      return { xy: Float64Array.from(list.slice(0, n * 2)), gap, area };
    }
  }

  // Аукцион: песчинки торгуются за места. Каждая перебивает цену самого выгодного места настолько, чтобы оно
  // осталось лучшим с запасом eps. Когда все пристроены, план дороже лучшего не больше чем на n·eps.
  // Сначала eps большой, чтобы цены быстро сложились, потом всё меньше. Общий сдвиг фигуры на выбор не влияет, поэтому он вычтен.
  function auction(A, B, loose = LOOSE) {
    const n = A.length / 2, P = centred(A), Q = centred(B), to = new Int32Array(n).fill(-1), from = new Int32Array(n).fill(-1), price = new Float64Array(n), queue = new Int32Array(n);
    // Места разложены по клеткам. У клетки известна самая низкая цена, поэтому далёкие и дорогие клетки можно не смотреть
    const side = Math.max(1, Math.round(Math.sqrt(n / 9))), low = [1e9, 1e9], high = [-1e9, -1e9]; for (let i = 0; i < n * 2; i++) { low[i & 1] = Math.min(low[i & 1], Q[i]); high[i & 1] = Math.max(high[i & 1], Q[i]); }
    const wx = (high[0] - low[0]) / side + 1e-9, wy = (high[1] - low[1]) / side + 1e-9, cellOf = new Int32Array(n), first = new Int32Array(side * side + 1), items = new Int32Array(n), cheap = new Float64Array(side * side);
    for (let j = 0; j < n; j++) { cellOf[j] = Math.floor((Q[j * 2 + 1] - low[1]) / wy) * side + Math.floor((Q[j * 2] - low[0]) / wx); first[cellOf[j] + 1]++; }
    for (let k = 0; k < side * side; k++) first[k + 1] += first[k];
    { const at = first.slice(); for (let j = 0; j < n; j++) items[at[cellOf[j]]++] = j; }
    let best = 0, top = 0, next = 0, x = 0, y = 0;
    function look(k) { for (let i = first[k]; i < first[k + 1]; i++) { const j = items[i], dx = x - Q[j * 2], dy = y - Q[j * 2 + 1], v = dx * dx + dy * dy + price[j]; if (v < top) { next = top; top = v; best = j; } else if (v < next) next = v; } }
    function bid(i) {
      x = P[i * 2]; y = P[i * 2 + 1]; best = -1; top = next = 1e18;
      const cx = Math.min(side - 1, Math.max(0, Math.floor((x - low[0]) / wx))), cy = Math.min(side - 1, Math.max(0, Math.floor((y - low[1]) / wy))), home = cy * side + cx; if (to0[i] >= 0) look(cellOf[to0[i]]); const seen = to0[i] >= 0 ? cellOf[to0[i]] : -1; if (home !== seen) look(home);
      for (let r = 0, k = 0; r < side; r++) {
        const y0 = low[1] + r * wy, dy = y < y0 ? y0 - y : y > y0 + wy ? y - y0 - wy : 0;
        for (let c = 0; c < side; c++, k++) { if (k === home || k === seen || first[k] === first[k + 1]) continue; const x0 = low[0] + c * wx, dx = x < x0 ? x0 - x : x > x0 + wx ? x - x0 - wx : 0; if (dx * dx + dy * dy + cheap[k] < next) look(k); }
      }
      price[best] += (n > 1 ? next - top : 0) + eps;
      const k = cellOf[best]; let m = 1e18; for (let q = first[k]; q < first[k + 1]; q++) m = Math.min(m, price[items[q]]); cheap[k] = m;
      const old = from[best]; from[best] = i; to[i] = best; to0[i] = best; if (old >= 0) { to[old] = -1; queue[(head + left) % n] = old; left++; }
    }
    const to0 = new Int32Array(n).fill(-1); // где песчинка стояла в прошлый раз: оттуда начинаем искать
    let eps = 0.1, head = 0, left = 0, done = false, bids = 0;
    const cost = () => { let c = 0; for (let i = 0; i < n; i++) c += (P[i * 2] - Q[to[i] * 2]) ** 2 + (P[i * 2 + 1] - Q[to[i] * 2 + 1]) ** 2; return c; };
    function round() { to.fill(-1); from.fill(-1); head = 0; left = n; for (let i = 0; i < n; i++) queue[i] = i; }
    round();
    return {
      to, get done() { return done; }, get bids() { return bids; }, get eps() { return eps; }, cost,
      // Сделать не больше tries ставок. true — план готов
      work(tries) {
        for (; tries > 0 && !done; tries--) {
          const i = queue[head]; head = (head + 1) % n; left--; bid(i); bids++;
          if (!left) { const c = cost(); if (n * eps <= loose * Math.max(c - n * eps, 1e-9) || eps < 1e-9) done = true; else { eps = Math.max(eps / 5, Math.min(eps / 1.5, loose * 0.8 * c / n)); round(); } }
        }
        return done;
      },
    };
  }
  function centred(A) { const n = A.length / 2; let x = 0, y = 0; for (let i = 0; i < n; i++) { x += A[i * 2] / n; y += A[i * 2 + 1] / n; } return A.map((v, i) => v - (i & 1 ? y : x)); }

  window.TRANSPORT = { random, SHAPES, order, points, auction, LOOSE };
})();
