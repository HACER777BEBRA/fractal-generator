// «Полёт в космосе»: правила полёта, сеть героя и её обучение. Без рисования и без браузера:
// этот же файл запускает tools/hero/train.mjs, поэтому сеть учится ровно в том космосе, который видит зритель.
(function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // Единица длины — один крупный пиксель. Центр поля в нуле, y вверх. Герой летит вверх, поэтому весь мусор падает на него
  const DT = 1 / 30, TALL = 180, NARROW = 150; // такт; высота поля; ширина, меньше которой поле не бывает: на телефоне оно вместо этого выше
  const FAST = 95, AGILE = 7, SAFE = 1.2; // скорость героя, пикселей в секунду; как быстро он её набирает; секунд неуязвимости после удара
  const BODY = [[0, 7, 6], [-6, -5, 6], [6, -5, 6]], REACH = 14, FLOOR = 42; // герой для столкновений — три круга [x, y, радиус]: голова и два бока; его полуширина у края поля; ниже этого он не спускается, чтобы была видна струя пыли

  function random(a) {
    return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(TAU * rand());
  const even = (v) => 2 * Math.round(v / 2), field = (asp) => { const h = even(Math.max(TALL, Math.min(400, NARROW / asp))); return { w: even(h * asp), h }; }; // чётные размеры: рисунки ложатся точно на пиксели

  // ---------- Что летит навстречу: радиус, скорость от и до, снос вбок, как часто ----------
  const KINDS = {
    pebble: { r: 4, v: [55, 105], side: 22, often: 5 }, rock: { r: 7, v: [45, 90], side: 16, often: 5 }, boulder: { r: 11, v: [35, 60], side: 9, often: 2.2 },
    star: { r: 5, v: [50, 85], side: 0, often: 4 }, comet: { r: 4, v: [135, 175], side: 45, often: 1.2 },
    can: { r: 5, v: [50, 85], side: 18, often: 1.3 }, boot: { r: 6, v: [50, 80], side: 14, often: 1.1 }, wrench: { r: 6, v: [55, 95], side: 20, often: 1.1 }, satellite: { r: 9, v: [35, 55], side: 12, often: 1.1 },
  };
  // Что ставит зритель: радиус. В обычном мусоре этого нет, и сеть на таком не училась, но ей важны только место, размер и скорость
  const GIFTS = { dog: 10, cola: 8, duck: 7, donut: 8 }, GIFTS_MAX = 12, WAIT = 0.6; // сколько их бывает сразу; секунд предмет появляется и ещё безвреден
  const NAMES = Object.keys(KINDS), ALL = NAMES.reduce((s, k) => s + KINDS[k].often, 0);

  // ---------- Сеть ----------
  // Предметов бывает и три, и тридцать, поэтому одна и та же маленькая сеть смотрит на каждый по отдельности: говорит, что о нём
  // думает (HID чисел) и насколько он важен. Важное складывается, и вторая сеть по этой сумме решает, куда лететь.
  // Каждое решение считается дважды, прямо и в зеркале: научилась уходить влево — умеет и вправо
  const SEES = 10, HID = 10, SELF = 7, DEEP = 10;
  const SIZE = HID * (SEES + 1) + HID + 1 + DEEP * (HID + SELF) + DEEP * 2;
  const AHEAD = 2.2, SIGHT = 130; // на сколько секунд вперёд продолжается полёт предмета; как далеко герой видит
  const see = new Float64Array(SEES), self = new Float64Array(SELF), hid = new Float64Array(HID), sum = new Float64Array(HID);

  const gap = (me, b, x = me.x, y = me.y) => { let g = 1e9; for (const [cx, cy, r] of BODY) g = Math.min(g, Math.hypot(b.x - x - cx, b.y - y - cy) - r - b.r); return g; };
  function decide(w, me, items, W, flip, out) {
    sum.fill(0);
    for (const b of items) {
      const dx = (b.x - me.x) * flip, dy = b.y - me.y, d = Math.hypot(dx, dy); if (d > SIGHT + b.r) continue;
      // Скорость предмета, а не сближения: сама сеть решит, стоит ли герою двигаться
      const vx = b.vx * flip, vy = b.vy, t = clamp(-(dx * vx + dy * vy) / (vx * vx + vy * vy + 1), 0, AHEAD), mx = dx + vx * t, my = dy + vy * t;
      const miss = Math.hypot(mx, my) - b.r - 11, near = d - b.r - 11;
      see[0] = dx / 40; see[1] = dy / 40; see[2] = vx / 60; see[3] = vy / 100; see[4] = b.r / 10; see[5] = t / AHEAD * 2;
      see[6] = mx / 25; see[7] = my / 25; see[8] = 2 * Math.exp(-Math.max(0, near) / 25); see[9] = 2 * Math.exp(-Math.max(0, miss) / 12) * (1 - t / AHEAD);
      let at = 0, g = 0;
      for (let h = 0; h < HID; h++) { let v = w[at + SEES]; for (let i = 0; i < SEES; i++) v += w[at + i] * see[i]; at += SEES + 1; hid[h] = Math.tanh(v); }
      for (let h = 0; h < HID; h++) g += w[at + h] * hid[h]; g = 1 / (1 + Math.exp(-2 * (g + w[at + HID])));
      g *= clamp((SIGHT + b.r - d) / 30, 0, 1); // у границы зрения предмет появляется плавно
      for (let h = 0; h < HID; h++) sum[h] += g * hid[h];
    }
    self[0] = 1.5 * Math.exp(-(W.w / 2 - me.x * flip) / 25); self[1] = 1.5 * Math.exp(-(W.w / 2 + me.x * flip) / 25); // правый и левый край
    self[2] = me.x * flip / W.w * 2; self[3] = me.y / W.h * 2; self[4] = me.vx * flip / FAST; self[5] = me.vy / FAST; self[6] = 1;
    let at = HID * (SEES + 1) + HID + 1, x = 0, y = 0; const last = at + DEEP * (HID + SELF);
    for (let k = 0; k < DEEP; k++) {
      let v = 0; for (let h = 0; h < HID; h++) v += w[at++] * sum[h]; for (let i = 0; i < SELF; i++) v += w[at++] * self[i];
      v = Math.tanh(v); x += w[last + k] * v; y += w[last + DEEP + k] * v;
    }
    out.x += flip * x; out.y += y;
  }
  const wish = { x: 0, y: 0 };
  function think(w, me, items, W) {
    wish.x = wish.y = 0; decide(w, me, items, W, 1, wish); decide(w, me, items, W, -1, wish);
    const l = Math.max(1, Math.hypot(wish.x, wish.y)); me.gx = wish.x / l; me.gy = wish.y / l;
  }
  // Насколько важен каждый предмет: на сколько изменился бы курс, если бы его не было. Нужно только для показа
  function weigh(w, me, items, W) {
    const { gx, gy } = me; think(w, me, items, W); const x = me.gx, y = me.gy;
    for (const b of items) { think(w, me, items.filter((q) => q !== b), W); b.care += (Math.min(1, Math.hypot(me.gx - x, me.gy - y)) - b.care) * 0.3; }
    me.gx = gx; me.gy = gy;
  }
  const newborn = (rand) => Float64Array.from({ length: SIZE }, () => gauss(rand) * 0.3);

  // ---------- Космос ----------
  // rules.dense и rules.swift — густота и скорость мусора, их меняют на ходу
  function space({ asp, rand, rules }) {
    const W = { ...field(asp), items: [], hits: 0, graze: 0, sway: 0, tick: 0, last: null }, R = (a, b) => a + rand() * (b - a);
    const me = W.me = { x: 0, y: -W.h * 0.22, px: 0, py: -W.h * 0.22, vx: 0, vy: 0, gx: 0, gy: 0, safe: 0 };
    let wait = 0;
    const add = (kind, x, y, vx, vy) => { const b = { kind, r: KINDS[kind].r, x, y, px: x, py: y, vx, vy, turn: R(0, TAU), spin: R(-2.5, 2.5), look: rand(), hue: rand(), care: 0 }; W.items.push(b); return b; };
    const drop = () => {
      let k = rand() * ALL, kind = NAMES[0]; for (const n of NAMES) { k -= KINDS[n].often; if (k <= 0) { kind = n; break; } }
      const o = KINDS[kind], v = R(...o.v) * rules.swift, vx = R(-o.side, o.side) * rules.swift;
      add(kind, clamp(R(-0.55, 0.55) * W.w - vx * 0.8, -W.w * 0.6, W.w * 0.6), W.h / 2 + o.r + 8, vx, -v);
    };
    // Предмет от зрителя появляется на месте нажатия и дальше падает, как всё вокруг. Случайные числа — от сцены, чтобы нажатие не меняло остальной мусор
    W.place = (kind, x, y, chance) => {
      const mine = W.items.filter((b) => b.gift); if (mine.length >= GIFTS_MAX) W.items.splice(W.items.indexOf(mine[0]), 1);
      const b = { kind, gift: true, wait: WAIT, r: GIFTS[kind], x, y, px: x, py: y, vx: (chance() - 0.5) * 16 * rules.swift, vy: -45 * rules.swift, turn: 0, spin: (chance() - 0.5) * 1.6, look: 0, hue: chance(), care: 0 };
      W.items.push(b); return b;
    };
    // w — веса, fly = false — герой не управляет собой, busy = false — нового мусора нет
    W.step = (w, fly = true, busy = true) => {
      W.tick++;
      if (busy) for (wait -= DT * rules.dense * (W.w / 320) * 2.6; wait <= 0; wait += R(0.5, 1.5)) drop();
      me.px = me.x; me.py = me.y;
      if (fly) {
        if (W.tick % 2) { const x = me.gx, y = me.gy; if (W.pilot) W.pilot(me, W); else think(w, me, W.items, W); W.sway += Math.hypot(me.gx - x, me.gy - y); } // решение — 15 раз в секунду
        me.vx += (me.gx * FAST - me.vx) * AGILE * DT; me.vy += (me.gy * FAST * 0.8 - me.vy) * AGILE * DT;
        const x = clamp(me.x + me.vx * DT, REACH - W.w / 2, W.w / 2 - REACH); let y = me.y + me.vy * DT;
        y = y < FLOOR - W.h / 2 ? Math.min(FLOOR - W.h / 2, Math.max(y, me.y + 40 * DT)) : Math.min(y, W.h * 0.3); // в начале попытки герой плавно влетает снизу
        me.vx = (x - me.x) / DT; me.vy = (y - me.y) / DT; me.x = x; me.y = y;
      }
      me.safe -= DT; W.last = null; let live = 0;
      for (const b of W.items) {
        b.px = b.x; b.py = b.y; if (b.wait > 0) { b.wait -= DT; W.items[live++] = b; continue; } b.x += b.vx * DT; b.y += b.vy * DT; b.turn += b.spin * DT;
        const g = gap(me, b);
        if (g < 5) W.graze += DT * (1 - Math.max(0, g) / 5);
        if (g < 0 && me.safe <= 0 && fly) { W.hits++; me.safe = SAFE; W.last = b; b.dead = true; }
        if (!b.dead && b.y > -W.h / 2 - 30 && Math.abs(b.x) < W.w / 2 + 40) W.items[live++] = b;
      }
      W.items.length = live;
      return W.last;
    };
    return W;
  }

  // Правила полёта и учёбы на этот шаг. pace — ускорение от успехов сети, flown — шагов с начала попытки (60 в секунду): со временем мусор ещё и гуще
  function tune(rules, lesson, pace, flown, dense = 1, swift = 1) {
    rules.dense = dense * pace * Math.min(1.3, 0.8 + flown / 10800); rules.swift = lesson.swift = swift * pace; lesson.dense = dense * pace * 1.1; // мусор быстрее и чаще: иначе при большой скорости экран опустел бы
  }

  // ---------- Обучение: эволюционная стратегия ----------
  // Копии сети летают со слегка изменёнными весами, вторая половина — с изменениями наоборот. Общая сеть сдвигается туда, где ударов меньше
  const NOISE = 0.1, LONG = 450, RATES = [0.07, 0.03, 0.02, 0.01]; // чем лучше уровень, тем осторожнее его меняем
  const mutant = (w, e, sign) => { const m = new Float64Array(SIZE); for (let i = 0; i < SIZE; i++) m[i] = w[i] + sign * NOISE * e[i]; return m; };
  const noises = (rand, pairs) => Array.from({ length: pairs }, () => Float64Array.from({ length: SIZE }, () => gauss(rand)));
  // Успех полёта: не врезаться, не пролетать впритирку и не дёргаться без нужды
  const gain = (W) => -W.hits - W.graze * 0.7 - W.sway * 0.004;
  const student = (w) => ({ w: Float64Array.from(w), age: 0, m: new Float64Array(SIZE), v: new Float64Array(SIZE) });
  function improve(L, eps, gains, rate) { // gains: пары «плюс, минус» подряд
    const order = [...gains.keys()].sort((a, b) => gains[a] - gains[b]), rank = new Float64Array(gains.length); order.forEach((k, i) => { rank[k] = i / (gains.length - 1) - 0.5; });
    L.age++;
    for (let i = 0; i < SIZE; i++) {
      let g = 0; for (let k = 0; k < eps.length; k++) g += (rank[2 * k] - rank[2 * k + 1]) * eps[k][i];
      g = g / (eps.length * NOISE) - 0.002 * L.w[i]; L.m[i] = 0.9 * L.m[i] + 0.1 * g; L.v[i] = 0.99 * L.v[i] + 0.01 * g * g;
      L.w[i] += rate * (L.m[i] / (1 - 0.9 ** L.age)) / (Math.sqrt(L.v[i] / (1 - 0.99 ** L.age)) + 1e-8);
    }
  }
  const PAIRS = 20, EASY = 5, TOP = 2.5; // ударов в минуту у копий, при которых пора ускоряться; предел ускорения
  // Та же учёба понемногу, прямо во время показа. work() считает один такт одной копии; true — общая сеть только что стала новой
  function school({ w, asp, rand, rules, rate }) {
    const L = student(w), gains = new Float64Array(PAIRS * 2); L.marks = []; L.pace = 1; let eps, seed, id, tick, W, mind, hits;
    const enter = () => { mind = mutant(L.w, eps[id >> 1], id % 2 ? -1 : 1); W = space({ asp, rand: random(seed + (id >> 1)), rules }); tick = 0; }; // у обеих копий пары мусор одинаковый: иначе удача заслоняла бы умение
    const begin = () => { eps = noises(rand, PAIRS); seed = Math.floor(rand() * 2 ** 32); id = hits = 0; enter(); };
    begin();
    L.work = () => {
      W.step(mind); if (++tick < LONG) return false;
      gains[id] = gain(W); hits += W.hits;
      if (++id < PAIRS * 2) { enter(); return false; }
      improve(L, eps, gains, rate); L.marks.push(hits / (PAIRS * 2) / (LONG * DT) * 60);
      // Чем лучше сеть справляется, тем быстрее космос. Копии играют уже на новой скорости, поэтому разгон сам ждёт, пока сеть не привыкнет
      const last = L.marks.slice(-3), mean = last.reduce((a, b) => a + b, 0) / last.length;
      if (mean < EASY) L.pace = Math.min(TOP, L.pace + 0.025); else if (mean > EASY * 2) L.pace = Math.max(1, L.pace - 0.01);
      begin();
      return true;
    };
    return L;
  }

  window.HERO = { DT, FAST, BODY, REACH, FLOOR, WAIT, GIFTS, KINDS, SIZE, LONG, random, newborn, field, gap, think, weigh, space, mutant, noises, gain, RATES, tune, student, improve, school };
})();
