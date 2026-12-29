// Neurotale: правила боя, сеть сердечка и её обучение. Без рисования и без браузера: этот же файл запускает
// tools/neurotale/check.mjs, поэтому проверка идёт ровно в той игре, которую видит зритель.
(function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // Рамка — квадрат от −1 до 1. Скорости — в половинах рамки за секунду
  const DT = 1 / 30, HEART = 0.055, FAST = 1.5, SAFE = 0.7; // такт; радиус сердечка для попаданий; его скорость; секунд неуязвимости после удара
  const TURN = 5.5, OUT = 2.3; // секунд в одном ходе врага; дальше этого снаряд исчезает

  // Свой генератор: у боя и обучения отдельные ряды чисел, и пауза в обучении не меняет снаряды
  function random(a) {
    return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(TAU * rand());

  // Снаряд — круг радиуса r, а с длиной hl — прямоугольник: полудлина hl, полутолщина r, наклон ang.
  // arm — сколько секунд он только проявляется: стоит и не ранит. blink — мигает, погасший не ранит
  const lit = (b) => !b.blink || (b.age + b.blink) % 0.9 < 0.55, harms = (b) => b.age >= b.arm && lit(b);
  function gap(b, x, y) { // от края снаряда до края сердечка
    const dx = x - b.x, dy = y - b.y; if (!b.hl) return Math.hypot(dx, dy) - b.r - HEART;
    const c = Math.cos(b.ang), s = Math.sin(b.ang); return Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - b.hl), Math.max(0, Math.abs(dy * c - dx * s) - b.r)) - HEART;
  }
  // Удар зрителя: линия от точки к точке. Длина — не больше 35 % стороны рамки, короткая линия — это просто нажатие
  const STROKE = 0.7, SLAB = 0.06, HANDS = 12, WARN = 0.5;
  function slab(ax, ay, bx, by) {
    const l = Math.hypot(bx - ax, by - ay); if (l < 0.12) return { x: ax, y: ay, hl: 0, ang: 0 };
    const k = Math.min(l, STROKE) / l / 2; return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, hl: l * k, ang: Math.atan2(by - ay, bx - ax) };
  }

  // ---------- Сеть ----------
  // Сердечко видит мир как кольцо из 12 направлений, в каждом 5 чисел. Веса общие для всех направлений:
  // научилось отскакивать влево — умеет и вправо, и вверх. Поэтому хватает минуты обучения
  const DIRS = 12, SEES = 5, HID = 8, NEAR = [0, 1, DIRS - 1, DIRS / 2]; // само направление, соседи и противоположное
  const IN = NEAR.length * SEES + 1, SIZE = HID * IN + HID * 3 + NEAR.length * SEES;
  const COS = Array.from({ length: DIRS }, (_, i) => Math.cos(i / DIRS * TAU)), SIN = Array.from({ length: DIRS }, (_, i) => Math.sin(i / DIRS * TAU));
  const CLOSE = 0, COMES = 1, MISS = 2, WALL = 3, HEAD = 4; // снаряд рядом; летит сюда; с какой стороны пройдёт; стена; куда двигалось
  const AHEAD = 1.4, SIGHT = 0.8; // на сколько секунд вперёд сеть продолжает полёт снаряда; как далеко чувствует соседние

  function look(eye, me, shots) {
    eye.fill(0);
    // Предмет между двумя направлениями делим между ними, в каждом остаётся самое сильное
    const mark = (dx, dy, what, v) => {
      const a = (Math.atan2(dy, dx) / TAU + 1) % 1 * DIRS, i = Math.floor(a) % DIRS, f = a - Math.floor(a), k = i * SEES + what, n = (i + 1) % DIRS * SEES + what;
      eye[k] = Math.max(eye[k], v * Math.min(1, 2 - 2 * f)); eye[n] = Math.max(eye[n], v * Math.min(1, 2 * f));
    };
    // x, y — где кусок снаряда относительно сердечка, wait — сколько он ещё простоит
    const feel = (b, dx, dy, wait) => {
      const near = Math.hypot(dx, dy) - b.r - HEART, vv = b.vx * b.vx + b.vy * b.vy;
      if (near < SIGHT && harms(b)) mark(dx, dy, CLOSE, (1 - Math.max(0, near) / SIGHT) ** 2);
      const fly = vv > 0 ? -(dx * b.vx + dy * b.vy) / vv : 0, t = wait + fly; if (fly < 0 || vv > 0 && t <= 0 || t > AHEAD) return;
      const mx = dx + b.vx * fly, my = dy + b.vy * fly, miss = Math.max(0, Math.hypot(mx, my) - b.r - HEART) / 0.2, v = Math.exp(-miss * miss) * (1 - t / AHEAD);
      if (v > 0.02) { mark(dx, dy, COMES, v); mark(mx, my, MISS, v); }
    };
    for (const b of shots) {
      const dx = b.x - me.x, dy = b.y - me.y, wait = Math.max(0, b.arm - b.age); if (!b.hl) { feel(b, dx, dy, wait); continue; }
      const c = Math.cos(b.ang), s = Math.sin(b.ang);
      if (!b.vx && !b.vy) { const k = clamp(-(dx * c + dy * s), -b.hl, b.hl); feel(b, dx + c * k, dy + s * k, wait); continue; } // луч стоит: хватит ближайшей точки
      for (let n = Math.max(2, Math.ceil(b.hl / b.r)), i = 0; i < n; i++) { const k = (b.hl - b.r) * (2 * i / (n - 1) - 1); feel(b, dx + c * k, dy + s * k, wait); } // летящий прямоугольник сеть видит как ряд кругов
    }
    for (let d = 0; d < DIRS; d++) {
      const wx = COS[d] > 1e-6 ? (1 - me.x) / COS[d] : COS[d] < -1e-6 ? (-1 - me.x) / COS[d] : 9, wy = SIN[d] > 1e-6 ? (1 - me.y) / SIN[d] : SIN[d] < -1e-6 ? (-1 - me.y) / SIN[d] : 9;
      eye[d * SEES + WALL] = 1 - clamp(Math.min(wx, wy), 0, 1);
      eye[d * SEES + HEAD] = Math.max(0, COS[d] * me.dx + SIN[d] * me.dy);
    }
  }
  const hid = new Float64Array(DIRS * HID);
  // Ответ — оценка каждого направления. Сердечко идёт в их среднюю сторону; если все оценки равны, оно стоит
  function think(w, me, eye, score) {
    let at = 0;
    for (let h = 0; h < HID; h++, at += IN) for (let d = 0; d < DIRS; d++) {
      let v = w[at + IN - 1], k = at;
      for (let n = 0; n < NEAR.length; n++) { const from = (d + NEAR[n]) % DIRS * SEES; for (let c = 0; c < SEES; c++) v += w[k++] * eye[from + c]; }
      hid[d * HID + h] = Math.tanh(v);
    }
    let top = -1e9;
    for (let d = 0; d < DIRS; d++) {
      const a = d * HID, b = (d + 1) % DIRS * HID, c = (d + DIRS - 1) % DIRS * HID; let v = 0, k = at + 3 * HID;
      for (let h = 0; h < HID; h++) v += w[at + h] * hid[a + h] + w[at + HID + h] * hid[b + h] + w[at + 2 * HID + h] * hid[c + h];
      for (let n = 0; n < NEAR.length; n++) { const from = (d + NEAR[n]) % DIRS * SEES; for (let q = 0; q < SEES; q++) v += w[k++] * eye[from + q]; }
      score[d] = v; if (v > top) top = v;
    }
    let x = 0, y = 0, all = 0;
    for (let d = 0; d < DIRS; d++) { const e = score[d] = Math.exp((score[d] - top) * 3); all += e; x += e * COS[d]; y += e * SIN[d]; }
    x /= all; y /= all; const l = Math.hypot(x, y), go = Math.min(1, l * 1.6) / (l || 1); me.dx = x * go; me.dy = y * go;
  }
  const newborn = (rand) => Float64Array.from({ length: SIZE }, () => gauss(rand) * 0.3);

  // ---------- Атаки ----------
  // every — секунд между залпами. fire(add, R, aim, n) выпускает залп номер n; aim — где сейчас сердечко.
  // add(x, y, угол, скорость, радиус, { turn — с какой скоростью доворачивает на сердечко, life — сколько секунд живёт,
  // arm, blink, hl, ang — см. выше; dash — бросается туда, где сердечко в конце arm; split — через сколько секунд делится и сколько раз; back — как быстро разворачивает обратно })
  const side = (R) => Math.floor(R(0, 4)) * TAU / 4;
  const from = (a, along, far) => [-Math.cos(a) * far - Math.sin(a) * along, -Math.sin(a) * far + Math.cos(a) * along]; // точка за рамкой, откуда летят в сторону a
  const ATTACKS = {
    rain: { name: 'дождь', every: 0.17, fire(add, R) { add(R(-1, 1), 1.35, -TAU / 4 + R(-0.12, 0.12), R(0.75, 1.25), R(0.05, 0.085)); } },
    cross: { name: 'перекрёстный огонь', every: 0.24, fire(add, R, aim, n) { const a = n % 2 * TAU / 4 + (n % 4 > 1 ? TAU / 2 : 0); add(...from(a, R(-1, 1), 1.35), a, R(0.8, 1.1), 0.065); } },
    walls: { name: 'стена с проёмом', every: 1.35, fire(add, R, aim, n, own) {
      if (n % 3 === 0) own.a = side(R); const hole = R(-0.65, 0.65); for (let i = 0; i <= 14; i++) { const y = -1 + i / 7; if (Math.abs(y - hole) > 0.33) add(...from(own.a, y, 1.35), own.a, 0.85, 0.06); }
    } },
    aimed: { name: 'прицельный залп', every: 0.55, fire(add, R, aim) {
      const [x, y] = from(side(R), R(-1, 1), 1.35), a = Math.atan2(aim.y - y, aim.x - x); for (let i = -1; i <= 1; i++) add(x, y, a + i * 0.24, 1.15, 0.06);
    } },
    ring: { name: 'сжимающееся кольцо', every: 1.5, fire(add, R, aim) {
      const hole = R(0, TAU); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, d = Math.abs(((a - hole) % TAU + TAU * 1.5) % TAU - TAU / 2); if (d > 0.62) add(aim.x + Math.cos(a) * 1.5, aim.y + Math.sin(a) * 1.5, a + TAU / 2, 0.8, 0.06); }
    } },
    hunt: { name: 'самонаведение', every: 0.7, fire(add, R, aim) { const [x, y] = from(side(R), R(-1, 1), 1.35); add(x, y, Math.atan2(aim.y - y, aim.x - x), 0.85, 0.075, { turn: 1.1, life: 3.4 }); } },
    fan: { name: 'веер', every: 0.2, fire(add, R, aim, n) { for (let i = -2; i <= 2; i++) add(0, 1.3, -TAU / 4 + i * 0.42 + Math.sin(n * 0.33) * 0.4, 0.95, 0.055); } },
    giant: { name: 'громадины', every: 1.25, fire(add, R, aim) { const a = side(R), [x, y] = from(a, R(-0.8, 0.8), 1.4); add(x, y, Math.atan2(aim.y - y, aim.x - x), 0.75, 0.3); } },
    spike: { name: 'один из многих', every: 0.32, fire(add, R, aim, n) {
      const [x, y] = from(side(R), R(-1, 1), 1.15), out = n % 5 === 4; add(x, y, Math.atan2((out ? aim.y : R(-0.7, 0.7)) - y, (out ? aim.x : R(-0.7, 0.7)) - x), out ? 2.6 : 0.6, out ? 0.085 : 0.055, { arm: out ? 0.6 : 0 });
    } },
    blink: { name: 'мигающие снаряды', every: 0.17, fire(add, R) { const a = side(R); add(...from(a, R(-1, 1), 1.35), a, R(0.65, 0.95), 0.075, { blink: R(0.01, 0.9) }); } },
    holes: { name: 'дырявая стена', every: 1.3, fire(add, R, aim, n) { // выпадают пары соседей: в одиночную дыру сердечко не пролезет
      const a = n % 2 ? side(R) : -TAU / 4, off = [Math.floor(R(0, 4)), 4 + Math.floor(R(0, 4))]; for (let i = 0; i < 16; i++) if (!off.includes(i >> 1)) add(...from(a, -1 + i / 7.5, 1.35), a, 0.85, 0.06);
    } },
    beams: { name: 'лучи', every: 0.7, fire(add, R, aim, n) { const flat = n % 2, k = clamp((flat ? aim.y : aim.x) + (n % 3 ? 0 : R(-0.6, 0.6)), -0.9, 0.9); add(flat ? 0 : k, flat ? k : 0, 0, 0, 0.11, { hl: 1, ang: flat ? 0 : TAU / 4, arm: 0.85, life: 1.2 }); } },
    stare: { name: 'взгляд и бросок', every: 0.42, fire(add, R) { add(...from(side(R), R(-1, 1), 1.12), 0, 1.7, 0.065, { arm: 1, dash: true }); } },
    split: { name: 'деление на части', every: 1.05, fire(add, R, aim) { const [x, y] = from(side(R), R(-0.9, 0.9), 1.35); add(x, y, Math.atan2(aim.y - y, aim.x - x) + R(-0.3, 0.3), 0.8, 0.13, { split: [0.95, 2] }); } },
    back: { name: 'бумеранги', every: 0.27, fire(add, R) { const a = side(R); add(...from(a, R(-1, 1), 1.3), a, R(1.7, 2.3), 0.065, { back: 1.3 }); } },
    // Удары зрителя: бьют сгустками и прямоугольниками откуда попало. В бою так не ходит никто, это упражнение для учёбы
    hand: { name: 'удары зрителя', every: 0.6, fire(add, R, aim, n, own, B) { const x = R(-1.4, 1.4), y = R(-1.4, 1.4), a = R(0, TAU), l = R(0, 1) < 0.4 ? 0 : R(0.2, 1); B.strike(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l); } },
    storm: { name: 'всё сразу', every: 0.3, fire(add, R, aim, n, own) { ATTACKS.rain.fire(add, R); if (n % 3 === 0) ATTACKS.hunt.fire(add, R, aim); if (n % 5 === 0) ATTACKS.aimed.fire(add, R, aim, n, own); } },
  };
  const KINDS = Object.keys(ATTACKS);

  // Рамка с сердечком и снарядами. rules.dense и rules.swift — густота и скорость снарядов, их меняют на ходу
  function box({ rand, rules }) {
    const R = (a, b) => a + rand() * (b - a), me = { x: 0, y: -0.2, px: 0, py: -0.2, dx: 0, dy: 0, safe: 0 };
    const B = { me, shots: [], hits: 0, graze: 0, tick: 0, eye: new Float64Array(DIRS * SEES), score: new Float64Array(DIRS), kind: null };
    let wait = 0, volley = 0, own = {}, force = 1;
    const add = (x, y, a, v, r, o = {}) => { v *= rules.swift * force; B.shots.push({ x, y, px: x, py: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r, turn: o.turn || 0, life: o.life || 9, age: 0, kind: B.kind, arm: o.arm || 0, blink: o.blink || 0, dash: !!o.dash, split: o.split || null, hl: o.hl || 0, ang: o.ang || 0, ax: -Math.cos(a) * (o.back || 0) * (rules.swift * force) ** 2, ay: -Math.sin(a) * (o.back || 0) * (rules.swift * force) ** 2 }); };
    B.begin = (kind, level = 1) => { B.kind = kind; volley = 0; own = {}; wait = 0.2; force = level; }; // kind = null — новых снарядов нет
    // Удар зрителя появляется там, где нажали или провели, и летит туда, где сердечко сейчас. Наклон не меняется
    B.strike = (ax, ay, bx, by) => {
      const q = slab(ax, ay, bx, by), v = 1.1 * rules.swift, l = Math.hypot(me.x - q.x, me.y - q.y), a = l > 0.01 ? Math.atan2(me.y - q.y, me.x - q.x) : -TAU / 4;
      const old = B.shots.filter((b) => b.kind === 'hand'); if (old.length >= HANDS) B.shots.splice(B.shots.indexOf(old[0]), 1); // места нет — пропадает самый старый
      B.shots.push({ ...q, px: q.x, py: q.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: q.hl ? SLAB : 0.09, turn: 0, life: 12, age: 0, kind: 'hand', arm: WARN, blink: 0, dash: false, split: null, ax: 0, ay: 0 });
    };
    // w — веса; move = false — сердечко замерло. Ответ: true — попали
    B.step = (w, move = true) => {
      B.tick++;
      if (B.kind) for (wait -= DT * rules.dense; wait <= 0; wait += ATTACKS[B.kind].every) ATTACKS[B.kind].fire(add, R, me, volley++, own, B);
      me.px = me.x; me.py = me.y;
      if (move) {
        if (B.tick % 2) { look(B.eye, me, B.shots); if (B.pilot) B.pilot(me, B.eye, B.shots); else think(w, me, B.eye, B.score); } // решение — 15 раз в секунду
        me.x = clamp(me.x + me.dx * FAST * DT, HEART - 1, 1 - HEART); me.y = clamp(me.y + me.dy * FAST * DT, HEART - 1, 1 - HEART);
      }
      me.safe -= DT; let hit = false, live = 0;
      for (const b of B.shots) {
        if (b.turn) { const v = Math.hypot(b.vx, b.vy), a = Math.atan2(b.vy, b.vx), d = ((Math.atan2(me.y - b.y, me.x - b.x) - a) % TAU + TAU * 1.5) % TAU - TAU / 2, n = a + clamp(d, -b.turn * DT, b.turn * DT); b.vx = Math.cos(n) * v; b.vy = Math.sin(n) * v; }
        b.px = b.x; b.py = b.y; b.age += DT;
        if (b.age >= b.arm) { b.vx += b.ax * DT; b.vy += b.ay * DT; b.x += b.vx * DT; b.y += b.vy * DT; }
        else if (b.dash) { const v = Math.hypot(b.vx, b.vy), a = Math.atan2(me.y - b.y, me.x - b.x); b.vx = Math.cos(a) * v; b.vy = Math.sin(a) * v; }
        if (harms(b)) {
          const near = gap(b, me.x, me.y); if (near < 0.05) B.graze += DT * (1 - Math.max(0, near) / 0.05);
          if (near < 0 && me.safe <= 0) { hit = true; me.safe = SAFE; }
        }
        if (b.split && b.age > b.split[0]) { // вместо снаряда — три поменьше
          const v = Math.hypot(b.vx, b.vy), a = Math.atan2(b.vy, b.vx), next = b.split[1] > 1 ? [b.split[0] * 0.7, b.split[1] - 1] : null;
          for (let i = -1; i <= 1; i++) B.shots.push({ ...b, px: b.x, py: b.y, vx: Math.cos(a + i * 0.6) * v, vy: Math.sin(a + i * 0.6) * v, r: b.r * 0.62, age: 0, split: next }); continue;
        }
        if (b.age < b.life && (b.kind === 'hand' || Math.abs(b.x) < OUT && Math.abs(b.y) < OUT) && !(b.age > 0.5 && b.x * b.vx + b.y * b.vy > 0 && Math.max(Math.abs(b.x), Math.abs(b.y)) > 1.4)) B.shots[live++] = b;
      }
      B.shots.length = live; if (hit) B.hits++;
      return hit;
    };
    return B;
  }

  // ---------- Обучение: эволюционная стратегия ----------
  // Каждая копия играет слегка изменённой сетью, вторая половина — с изменениями наоборот. Общая сеть сдвигается туда,
  // где пропустили меньше. Снаряды у всех копий поколения одинаковые, иначе удача заслоняла бы умение
  const NOISE = 0.15, PAIRS = 10, LONG = 300, RATE = 0.07;
  // work() считает один такт одной копии; true — общая сеть только что стала новой
  function school({ w, rand, rules }) {
    const L = { w: Float64Array.from(w), age: 0, marks: [] }, m = new Float64Array(SIZE), v = new Float64Array(SIZE), gain = new Float64Array(PAIRS * 2), mind = new Float64Array(SIZE);
    let eps, seed, kinds, level, id, tick, B, sum;
    const enter = () => {
      const e = eps[id >> 1], sign = id % 2 ? -NOISE : NOISE; for (let i = 0; i < SIZE; i++) mind[i] = L.w[i] + sign * e[i];
      B = box({ rand: random(seed), rules }); tick = 0;
    };
    const begin = () => {
      eps = Array.from({ length: PAIRS }, () => Float64Array.from({ length: SIZE }, () => gauss(rand))); seed = Math.floor(rand() * 2 ** 32); level = 0.9 + rand() * 0.25;
      kinds = [0, 1, 2].map(() => KINDS[Math.floor(rand() * KINDS.length)]); id = 0; sum = 0; enter();
    };
    begin();
    L.work = () => {
      if (tick % (LONG / 3) === 0) B.begin(kinds[tick / (LONG / 3)], level);
      B.step(mind);
      if (++tick < LONG) return false;
      gain[id] = -B.hits - B.graze * 2; sum += B.hits;
      if (++id < PAIRS * 2) { enter(); return false; }
      const order = [...gain.keys()].sort((a, b) => gain[a] - gain[b]), rank = new Float64Array(gain.length); order.forEach((k, i) => { rank[k] = i / (gain.length - 1) - 0.5; });
      L.age++;
      for (let i = 0; i < SIZE; i++) {
        let g = 0; for (let k = 0; k < PAIRS; k++) g += (rank[2 * k] - rank[2 * k + 1]) * eps[k][i];
        g = g / (PAIRS * NOISE) - 0.002 * L.w[i]; m[i] = 0.9 * m[i] + 0.1 * g; v[i] = 0.99 * v[i] + 0.01 * g * g;
        L.w[i] += RATE * (m[i] / (1 - 0.9 ** L.age)) / (Math.sqrt(v[i] / (1 - 0.99 ** L.age)) + 1e-8);
      }
      L.marks.push(sum / (PAIRS * 2) / (LONG * DT) * 10); // ударов за 10 секунд в среднем у копий
      begin();
      return true;
    };
    return L;
  }

  window.NEUROTALE = { gap, lit, harms, slab, SLAB, DT, HEART, FAST, TURN, DIRS, SEES, HID, SIZE, COS, SIN, CLOSE, COMES, MISS, WALL, HEAD, ATTACKS, KINDS, PAIRS, LONG, random, newborn, look, think, box, school };
})();
