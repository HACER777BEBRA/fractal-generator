// Сеть, которая учится узнавать цифры, и художник, который рисует ей примеры. Без браузера: tools/digits/check.mjs запускает это в Node.
// Рисунок — список штрихов, штрих — список точек [x, y], y растёт вверх. Цифры из программы и рисунок человека
// проходят через один и тот же raster(), поэтому сеть не видит разницы в толщине, размере и месте.
(function () {
  'use strict';
  const SIDE = 14, IN = SIDE * SIDE, HIDDEN = 24, OUT = 10, NOT = 9; // ответы: 0–8 — цифры 1–9, NOT — не цифра

  // ---------- Как пишут цифры. '~' — плавная линия через точки, '-' — ломаная; общие точки штрихов сдвигаются вместе ----------
  const SHAPES = [
    [[['-', .5, 1, .5, 0]], [['-', .2, .72, .55, 1, .55, 0]], [['-', .2, .72, .55, 1, .55, 0], ['-', .2, 0, .9, 0]]],
    [[['~', .1, .75, .28, .97, .62, 1, .85, .75, .6, .4, .1, 0], ['-', .1, 0, .95, 0]], [['~', .1, .78, .4, 1, .8, .8, .65, .4, .2, .05, .1, .15, .3, .2, .6, .03, .95, .08]]],
    [[['~', .1, .85, .45, 1, .8, .8, .65, .57, .35, .52], ['~', .35, .52, .7, .48, .88, .25, .5, 0, .08, .13]], [['~', .1, .82, .45, 1, .82, .78, .4, .53], ['~', .4, .53, .88, .28, .5, 0, .06, .18]], [['-', .1, 1, .8, 1, .4, .6], ['~', .4, .6, .8, .5, .85, .2, .5, 0, .08, .12]]],
    [[['-', .2, 1, .1, .45, .9, .45], ['-', .7, .95, .7, 0]], [['-', .65, 1, .05, .35, .95, .35], ['-', .65, 1, .65, 0]]],
    [[['-', .85, 1, .25, 1, .18, .55], ['~', .18, .55, .5, .65, .88, .4, .7, .05, .35, 0, .08, .12]]],
    [[['~', .75, .97, .35, .75, .12, .35, .35, .02, .75, .1, .82, .35, .5, .52, .17, .3]], [['~', .6, 1, .2, .5, .15, .2, .5, 0, .85, .25, .5, .48, .2, .28]], [['~', .82, .88, .5, 1, .16, .7, .12, .3, .5, 0, .88, .3, .5, .58, .14, .32]]],
    [[['-', .08, 1, .9, 1, .4, 0]], [['-', .08, 1, .9, 1, .4, 0], ['-', .3, .5, .8, .5]], [['-', .08, .95, .9, 1], ['~', .9, 1, .6, .5, .45, 0]]],
    [[['~', .5, .53, .2, .75, .5, 1, .8, .77, .5, .53, .15, .25, .5, 0, .85, .25, .5, .53]], [['~', .5, .53, .22, .78, .5, 1, .78, .78, .5, .53], ['~', .5, .53, .15, .25, .5, 0, .85, .25, .5, .53]]],
    [[['~', .82, .7, .55, .5, .2, .65, .3, .95, .65, 1, .84, .72], ['~', .84, .72, .8, .35, .65, 0]], [['~', .82, .7, .55, .5, .2, .65, .3, .95, .65, 1, .84, .72], ['~', .84, .72, .82, .25, .5, 0, .15, .1]], [['~', .18, .12, .5, 0, .84, .3, .88, .7, .5, 1, .12, .7, .5, .42, .86, .68]]],
  ];
  // Похоже на знак, но не цифра: ноль, крест, плюс, треугольник, квадрат, буквы
  const OTHERS = [
    [['~', .5, 1, .1, .5, .5, 0, .9, .5, .5, 1]], [['~', .5, 1, .1, .5, .5, 0, .9, .5, .5, 1]], [['-', 0, 0, 1, 1], ['-', 0, 1, 1, 0]], [['-', .5, 0, .5, 1], ['-', 0, .5, 1, .5]],
    [['-', 0, 0, .5, 1, 1, 0, 0, 0]], [['-', 0, 0, 0, 1, 1, 1, 1, 0, 0, 0]], [['-', 0, 1, .5, 0, 1, 1]], [['-', 0, 0, 0, 1, .5, .4, 1, 1, 1, 0]], [['-', 0, 0, 0, 1], ['-', 1, 0, 1, 1], ['-', 0, .5, 1, .5]],
    [['-', 0, 1, 1, 1], ['-', .5, 1, .5, 0]], [['-', 0, 0, .5, 1, 1, 0], ['-', .25, .4, .75, .4]], [['-', 1, 1, 0, 1, 0, 0, 1, 0], ['-', 0, .5, .8, .5]], [['-', 0, .3, 1, .3], ['-', 0, .7, 1, .7]], [['-', 0, .5, 1, .5]],
  ];
  const MARK = [['~', .15, .75, .45, 1, .8, .78, .55, .5, .5, .28], ['-', .5, 0, .5, .02]]; // знак вопроса — подпись ответа «не цифра»

  // Плавная линия через точки (сплайн Катмулла — Рома)
  function smooth(p) {
    const out = [p[0]];
    for (let i = 0; i + 1 < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
      for (let k = 1; k <= 4; k++) { const t = k / 4; out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t))); }
    }
    return out;
  }
  function draw(shape, move = (x, y) => [x, y]) {
    const seen = new Map(), at = (x, y) => { const k = `${x},${y}`; if (!seen.has(k)) seen.set(k, move(x, y)); return seen.get(k); };
    return shape.map(([kind, ...n]) => { const p = []; for (let i = 0; i < n.length; i += 2) p.push(at(n[i], n[i + 1])); return kind === '~' ? smooth(p) : p; });
  }
  // Наклон, поворот, ширина, дрожание руки
  function hand(shape, rand) {
    const r = (k) => (rand() * 2 - 1) * k, wide = 0.55 + rand() * 0.6, lean = r(0.3), turn = r(0.2), c = Math.cos(turn), s = Math.sin(turn);
    return draw(shape, (x, y) => { x = (x - 0.5 + r(0.07)) * wide + (y - 0.5) * lean; y = y - 0.5 + r(0.07); return [x * c - y * s, x * s + y * c]; });
  }
  function scrawl(rand) {
    const kind = rand(), dot = () => [rand(), rand()];
    if (kind < 0.25) return Array.from({ length: 4 + Math.floor(rand() * 12) }, () => { const [x, y] = dot(); return [[x, y], [x + 0.01, y]]; });
    if (kind < 0.6) return [smooth(Array.from({ length: 5 + Math.floor(rand() * 7) }, dot))];
    return Array.from({ length: 2 + Math.floor(rand() * 4) }, () => [dot(), dot()]);
  }

  // Рисунок -> 14 × 14 чисел от 0 до 1. Размер и место выравниваются по краям рисунка; thick — половина толщины в клетках
  function raster(strokes, out, thick = 0.75, size = 11, dx = 0, dy = 0) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const s of strokes) for (const [x, y] of s) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const k = (size - 2 * thick) / Math.max(x1 - x0, y1 - y0, 1e-3), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, far = thick + 0.5;
    out.fill(0);
    for (const s of strokes) for (let i = 0; i < Math.max(1, s.length - 1); i++) {
      const a = s[i], b = s[i + 1] || a, ax = (a[0] - mx) * k + SIDE / 2 + dx, ay = (my - a[1]) * k + SIDE / 2 + dy, bx = (b[0] - mx) * k + SIDE / 2 + dx, by = (my - b[1]) * k + SIDE / 2 + dy;
      const ux = bx - ax, uy = by - ay, len = ux * ux + uy * uy || 1;
      const l = Math.max(0, Math.floor(Math.min(ax, bx) - far)), r = Math.min(SIDE - 1, Math.floor(Math.max(ax, bx) + far)), t = Math.max(0, Math.floor(Math.min(ay, by) - far)), d = Math.min(SIDE - 1, Math.floor(Math.max(ay, by) + far));
      for (let y = t; y <= d; y++) for (let x = l; x <= r; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay, q = Math.min(1, Math.max(0, (px * ux + py * uy) / len)), v = Math.min(1, far - Math.hypot(px - ux * q, py - uy * q));
        if (v > out[y * SIDE + x]) out[y * SIDE + x] = v;
      }
    }
    return out;
  }
  const blur = (rand) => [0.55 + rand() * 0.55, 10 + rand() * 2, rand() - 0.5, rand() - 0.5]; // толщина, размер и сдвиг, которые меняются от примера к примеру

  // Новый пример: { strokes, pix, label }
  function example(rand, label = rand() < 0.2 ? NOT : Math.floor(rand() * 9)) {
    const pick = (list) => list[Math.floor(rand() * list.length)], pix = new Float32Array(IN);
    const strokes = label < NOT ? hand(pick(SHAPES[label]), rand) : rand() < 0.45 ? hand(pick(OTHERS), rand) : scrawl(rand);
    return { strokes, label, pix: raster(strokes, pix, ...blur(rand)) };
  }
  // Рисунок человека, чуть изменённый: иначе сеть запомнит точки, а не форму
  function again(strokes, label, rand) {
    const r = (k) => (rand() * 2 - 1) * k, a = 1 + r(0.12), b = r(0.15), c = r(0.12);
    return { strokes, label, pix: raster(strokes.map((s) => s.map(([x, y]) => [x * a + y * b, y + x * c])), new Float32Array(IN), ...blur(rand)) };
  }

  // ---------- Сеть: 196 клеток → 24 нейрона (tanh) → 10 ответов (softmax). Веса лежат подряд, последний у каждого нейрона — сдвиг ----------
  function network(rand) {
    const n1 = (IN + 1) * HIDDEN, n = n1 + (HIDDEN + 1) * OUT, w = new Float32Array(n), g = new Float32Array(n), m = new Float32Array(n), v = new Float32Array(n);
    const h = new Float32Array(HIDDEN), p = new Float32Array(OUT), back = new Float32Array(HIDDEN);
    const bell = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    for (let i = 0; i < n; i++) w[i] = bell() * (i < n1 ? 0.1 : 0.2);
    let t = 0;
    const net = {
      w, h, p, back, n1, size: n,
      // Ответ сети: вероятности в p, отклик нейронов в h
      ask(x) {
        for (let j = 0, i = 0; j < HIDDEN; j++, i++) { let s = 0; for (let k = 0; k < IN; k++, i++) s += w[i] * x[k]; h[j] = Math.tanh(s + w[i]); }
        let top = -1e9, sum = 0;
        for (let o = 0, i = n1; o < OUT; o++, i++) { let s = 0; for (let j = 0; j < HIDDEN; j++, i++) s += w[i] * h[j]; p[o] = s + w[i]; top = Math.max(top, p[o]); }
        for (let o = 0; o < OUT; o++) sum += p[o] = Math.exp(p[o] - top);
        let best = 0; for (let o = 0; o < OUT; o++) { p[o] /= sum; if (p[o] > p[best]) best = o; }
        return best;
      },
      // Обратное распространение: ошибка ответа расходится назад по тем же связям и копится в g
      blame(x, label) {
        back.fill(0);
        for (let o = 0, i = n1; o < OUT; o++, i++) { const e = p[o] - (o === label ? 1 : 0); for (let j = 0; j < HIDDEN; j++, i++) { back[j] += e * w[i]; g[i] += e * h[j]; } g[i] += e; }
        for (let j = 0, i = 0; j < HIDDEN; j++, i++) { const e = back[j] *= 1 - h[j] * h[j]; for (let k = 0; k < IN; k++, i++) g[i] += e * x[k]; g[i] += e; }
      },
      // Шаг Adam. fade — веса понемногу тают: ненужный шум исчезает, остаются штрихи
      move(count, rate, fade) {
        t++;
        const a = 1 / (1 - 0.9 ** t), b = 1 / (1 - 0.999 ** t), keep = 1 - rate * fade;
        for (let i = 0; i < n; i++) { const e = g[i] / count; m[i] += 0.1 * (e - m[i]); v[i] += 0.001 * (e * e - v[i]); w[i] = w[i] * keep - rate * a * m[i] / (Math.sqrt(b * v[i]) + 1e-8); g[i] = 0; }
      },
      learn(batch, rate, fade = 1) { for (const e of batch) { net.ask(e.pix); net.blame(e.pix, e.label); } net.move(batch.length, rate, fade); },
      // Сбить настройку: к каждому весу прибавить случайное число. Добавляем долями, чтобы это было видно
      shake(noise) { for (let i = 0; i < n; i++) w[i] += bell() * noise * (i < n1 ? 1 : 2); },
    };
    return net;
  }

  // ---------- Урок: немного умеет → сбили настройку → форсированная учёба → экзамен. Работа на каждый шаг постоянная ----------
  const TIMES = { shake: 3, learn: 4.6, exam: 30 }, WARM = 45, TESTS = 200; // секунды сцены; шагов предварительной учёбы; на скольких примерах меряем точность
  function course(rand, { shake = 1, rate = () => 1 } = {}) {
    const net = network(rand), tests = Array.from({ length: TESTS }, () => example(rand)), right = new Uint8Array(TESTS), log = [], lessons = [];
    let tick = 0, at = 0, seen = 0, sum = 0;
    const some = (n) => Array.from({ length: n }, () => example(rand));
    // Точность — по кольцу из контрольных примеров, на которых сеть не учится: каждый шаг проверяем несколько
    function test(n) { for (; n > 0; n--) { const e = tests[at], ok = net.ask(e.pix) === e.label ? 1 : 0; sum += ok - right[at]; right[at] = ok; at = (at + 1) % TESTS; } }
    return {
      net, log, lessons, WARM,
      warm(i) { net.learn(some(8), 0.004); if (i === WARM - 1) test(TESTS); },
      get stage() { const t = tick / 60; return t < TIMES.shake ? 'before' : t < TIMES.learn ? 'shake' : t < TIMES.exam ? 'learn' : 'exam'; },
      get part() { return Math.min(1, Math.max(0, (tick / 60 - TIMES.learn) / (TIMES.exam - TIMES.learn))); },
      get score() { return sum / TESTS; }, get seen() { return seen; },
      // Показанный человеком пример остаётся в каждой следующей порции
      teach(strokes, label) { lessons.unshift({ strokes, label, fresh: 90 }); lessons.length = Math.min(lessons.length, 12); },
      step(mine) { // mine — случайные числа для примеров человека: чужой ряд, чтобы не сбить общий
        const { stage, part } = this;
        tick++;
        if (stage === 'shake') net.shake(shake * 0.24 / Math.sqrt((TIMES.learn - TIMES.shake) * 60));
        const extra = lessons.length ? [lessons[0], lessons[Math.floor(mine() * lessons.length)]].map((l) => again(l.strokes, l.label, mine)) : [];
        if (stage === 'learn') { // сначала по одному примеру и осторожно, потом всё больше
          const batch = some(1 + Math.round(21 * Math.min(1, part * 1.6))); seen += batch.length; this.last = batch[0];
          net.learn([...batch, ...extra], 0.014 * Math.min(1, 0.02 + part * part * 9) * (1 - 0.85 * part) * rate(), 0.2);
        } else if (stage === 'exam' && lessons.length && lessons[0].fresh > 0) { // на экзамене доучиваемся, только когда человек подсказал ответ
          lessons[0].fresh--; const batch = some(6); seen += batch.length; net.learn([...batch, ...extra], 0.002, 0.2);
        }
        test(5);
        if (tick % 12 === 0) log.push(this.score);
      },
    };
  }

  // Своя последовательность случайных чисел из одного числа
  function random(a) {
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  window.DIGITS = { SIDE, IN, HIDDEN, OUT, NOT, TIMES, random, raster, example, again, network, course, glyphs: [...SHAPES.map((v, i) => draw(v[[1, 0, 0, 1, 0, 0, 0, 0, 0][i]])), draw(MARK)] };
})();
