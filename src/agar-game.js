// Агарио для нейросетей: правила игры, сеть игрока и её обучение. Без рисования и без браузера:
// этот же файл запускает tools/agar/train.mjs, поэтому сети учатся ровно в той игре, которую видит зритель.
(function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const DT = 1 / 20; // игра считается 20 раз в секунду, плавность между тактами добавляет сцена
  const START = 10, EDIBLE = 1.25, PARTS = 8, SPLIT = 30, MERGE = 6; // масса новичка; во сколько раз надо быть тяжелее добычи; частей у игрока; масса для деления; секунд до слияния
  const TREAT = 3, TREATS = 40, SELDOM = 900; // большая еда: во сколько раз сытнее обычной, сколько её бывает сразу и как редко она появляется сама (тактов на единицу площади)
  const HUNGER = { time: 10, share: 0.3 }; // за сколько секунд кончается сытость и какую долю своей массы надо съесть, чтобы наесться досыта
  const radius = (m) => 0.0042 * Math.sqrt(m), speed = (m) => 0.18 * Math.pow(m / START, -0.26);

  // Свой генератор: у арены, обучения и сетей отдельные ряды чисел, и пауза в обучении не меняет арену
  function random(a) {
    return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(TAU * rand());

  // ---------- Сеть игрока ----------
  // Игрок видит мир как кольцо из 12 направлений, в каждом 7 чисел. Свёртка по кольцу одинакова для всех направлений:
  // научившись убегать влево, сеть сразу умеет убегать и вправо. Поэтому хватает 292 весов, и учится она быстро.
  const DIRS = 12, SEES = 7, HID = 8, NEAR = [0, 1, DIRS - 1, DIRS / 2]; // само направление, соседи и противоположное
  const IN = NEAR.length * SEES + 4, SIZE = HID * IN + HID * 3 + 1 + HID + 3;
  const COS = Array.from({ length: DIRS }, (_, i) => Math.cos(i / DIRS * TAU)), SIN = Array.from({ length: DIRS }, (_, i) => Math.sin(i / DIRS * TAU));
  const FOOD = 0, PREY = 1, SNACK = 2, THREAT = 3, GIANT = 4, WALL = 5, HEAD = 6; // еда, добыча, добыча для броска, угроза, угроза с броском, стена, куда плыл
  const eye = new Float64Array(DIRS * SEES), hid = new Float64Array(DIRS * HID), score = new Float64Array(DIRS);

  function think(w, p, size, parts, need) {
    let at = 0;
    for (let h = 0; h < HID; h++, at += IN) {
      const base = w[at + IN - 4] * size + w[at + IN - 3] * parts + w[at + IN - 2] * need + w[at + IN - 1];
      for (let d = 0; d < DIRS; d++) {
        let v = base, k = at;
        for (let n = 0; n < NEAR.length; n++) { const from = (d + NEAR[n]) % DIRS * SEES; for (let c = 0; c < SEES; c++) v += w[k++] * eye[from + c]; }
        hid[d * HID + h] = Math.tanh(v);
      }
    }
    let top = -1e9, best = 0;
    for (let d = 0; d < DIRS; d++) {
      const a = d * HID, b = (d + 1) % DIRS * HID, c = (d + DIRS - 1) % DIRS * HID; let v = 0;
      for (let h = 0; h < HID; h++) v += w[at + h] * hid[a + h] + w[at + HID + h] * hid[b + h] + w[at + 2 * HID + h] * hid[c + h];
      score[d] = v; if (v > top) { top = v; best = d; }
    }
    // Плывём в среднюю сторону лучших направлений: так путь не ломается на 12 углов
    let x = 0, y = 0;
    for (let d = 0; d < DIRS; d++) { const e = Math.exp((score[d] - top) * 4); x += e * COS[d]; y += e * SIN[d]; }
    const l = Math.hypot(x, y);
    if (l > 1e-6) { p.dx = x / l; p.dy = y / l; }
    at += 3 * HID + 1; let push = w[at + HID] + (w[at + HID + 1] * need + w[at + HID + 2] * p.chance) * 2; // голод и удобная добыча влияют на деление и напрямую
    for (let h = 0; h < HID; h++) push += w[at + h] * hid[best * HID + h];
    p.split = push > 0.5;
  }
  // Новорождённая сеть случайна, кроме двух инстинктов: сильно проголодался — делись, добыча рядом и хищника нет — бросайся. Сама она их не находит: копии учеников
  // слегка испорчены, со слабыми связями они дробятся без разбора, и обучение от деления отучает. Дальше сеть вольна их изменить
  function newborn(rand) {
    const w = Float64Array.from({ length: SIZE }, () => gauss(rand) * 0.3);
    w.fill(0, SIZE - HID - 3, SIZE - 3); w[SIZE - 3] = -3.5; w[SIZE - 2] = 3.4; w[SIZE - 1] = 4;
    return w;
  }

  // ---------- Арена: высота 1, ширина asp, центр в нуле ----------
  // brain(i) — веса игрока с номером i; их можно менять на ходу
  function arena({ asp, rand, players, meals, brain, hunger = HUNGER }) {
    const CELL = 0.06, cols = Math.ceil(asp / CELL), rows = Math.ceil(1 / CELL), box = Array.from({ length: cols * rows }, () => []);
    const R = (a, b) => a + rand() * (b - a), cx = (x) => clamp(Math.floor((x + asp / 2) / CELL), 0, cols - 1), cy = (y) => clamp(Math.floor((y + 0.5) / CELL), 0, rows - 1);
    const W = { asp, tick: 0, food: [], players: [], eaten: 0, treats: 0, starved: 0, hunts: 0, lost: [] };
    const place = (f) => { f.x = R(-0.495, 0.495) * asp; f.y = R(-0.495, 0.495); f.hue = rand(); f.born = W.tick; box[cy(f.y) * cols + cx(f.x)].push(f); };
    for (let i = 0; i < meals; i++) { const f = { m: 1 }; W.food.push(f); place(f); }
    // Большая еда лежит в том же списке после обычной. Съели — исчезает, а не вырастает в другом месте
    const drop = (f) => { const list = box[cy(f.y) * cols + cx(f.x)], i = list.indexOf(f); if (i >= 0) list.splice(i, 1); W.food.splice(W.food.indexOf(f), 1); };
    W.treat = (x, y, hue) => {
      if (W.food.length >= meals + TREATS) drop(W.food[meals]); // места нет — пропадает самая старая
      const f = { m: TREAT, x: clamp(x, -0.495 * asp, 0.495 * asp), y: clamp(y, -0.495, 0.495), hue, born: W.tick }; W.food.push(f); box[cy(f.y) * cols + cx(f.x)].push(f);
    };
    const blob = (x, y, m) => ({ x, y, m, px: x, py: y, vx: 0, vy: 0, wait: 0, full: 1, born: W.tick });
    function spawn(p) {
      // Новичок появляется там, где просторнее: иначе его съели бы, не дав подумать
      let bx = 0, by = 0, far = -1;
      for (let k = 0; k < 6; k++) {
        const x = R(-0.47, 0.47) * asp, y = R(-0.47, 0.47); let d = 9;
        for (const q of W.players) if (q !== p) for (const b of q.parts) d = Math.min(d, Math.hypot(b.x - x, b.y - y) - radius(b.m));
        if (d > far) { far = d; bx = x; by = y; }
      }
      p.parts = [blob(bx, by, START)]; p.mass = START; p.since = W.tick; const a = R(0, TAU); p.dx = Math.cos(a); p.dy = Math.sin(a); p.split = false;
    }
    for (let i = 0; i < players; i++) { const p = { id: i, parts: [], sum: 0, starved: 0, hunts: 0, kills: 0, deaths: 0, meals: 0 }; W.players.push(p); }
    W.players.forEach(spawn);

    function look(p) {
      let me = p.parts[0]; for (const b of p.parts) if (b.m > me.m) me = b;
      const r = radius(me.m), view = 0.26 + 1.6 * r; eye.fill(0);
      let prey = null, near = 9, danger = 9; // ближайшая добыча по силам половинке и ближайший, кто съел бы половинку
      // Предмет между двумя направлениями делим между ними; sum — складывать (еда) или брать ближайшее
      const mark = (dx, dy, what, v, sum) => {
        const a = (Math.atan2(dy, dx) / TAU + 1) % 1 * DIRS, i = Math.floor(a) % DIRS, f = a - Math.floor(a), k = i * SEES + what, n = (i + 1) % DIRS * SEES + what;
        if (sum) { eye[k] += v * (1 - f); eye[n] += v * f; } else { eye[k] = Math.max(eye[k], v * Math.min(1, 2 - 2 * f)); eye[n] = Math.max(eye[n], v * Math.min(1, 2 * f)); }
      };
      const x0 = cx(me.x - view), x1 = cx(me.x + view), y0 = cy(me.y - view), y1 = cy(me.y + view);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) for (const f of box[y * cols + x]) {
        const dx = f.x - me.x, dy = f.y - me.y, d = Math.sqrt(dx * dx + dy * dy); if (d < view) mark(dx, dy, FOOD, f.m * 0.012 / (Math.max(0, d - r) + 0.02), true);
      }
      for (let d = 0; d < DIRS; d++) eye[d * SEES + FOOD] = Math.tanh(eye[d * SEES + FOOD]);
      for (const q of W.players) if (q !== p) for (const b of q.parts) {
        // Угрозу ищем для каждой части, а не только для главной: иначе после броска мелкие гибли бы незамеченными
        for (const a of p.parts) if (a !== me && b.m > a.m * EDIBLE) {
          const ax = b.x - a.x, ay = b.y - a.y, v = 1 - Math.max(0, Math.hypot(ax, ay) - radius(a.m) - radius(b.m)) / view;
          if (v > 0) { mark(ax, ay, THREAT, v, false); if (b.m / 2 > a.m * EDIBLE) mark(ax, ay, GIANT, v, false); }
        }
        const dx = b.x - me.x, dy = b.y - me.y, d = Math.hypot(dx, dy) - r - radius(b.m); if (d > view) continue;
        const v = 1 - Math.max(0, d) / view;
        if (b.m > me.m / 2 * EDIBLE) danger = Math.min(danger, d); else if (me.m > SPLIT && me.m / 2 > b.m * EDIBLE * 1.1 && d < near) { near = d; prey = b; }
        if (me.m > b.m * EDIBLE) { mark(dx, dy, PREY, v * (0.4 + 0.6 * Math.min(1, b.m / me.m * 2)), false); if (me.m > SPLIT && me.m / 2 > b.m * EDIBLE) mark(dx, dy, SNACK, v, false); }
        else if (b.m > me.m * EDIBLE) { mark(dx, dy, THREAT, v, false); if (b.m / 2 > me.m * EDIBLE) mark(dx, dy, GIANT, v, false); }
      }
      for (let d = 0; d < DIRS; d++) {
        const wx = COS[d] > 1e-6 ? (asp / 2 - me.x) / COS[d] : COS[d] < -1e-6 ? (-asp / 2 - me.x) / COS[d] : 9, wy = SIN[d] > 1e-6 ? (0.5 - me.y) / SIN[d] : SIN[d] < -1e-6 ? (-0.5 - me.y) / SIN[d] : 9;
        eye[d * SEES + WALL] = 1 - clamp((Math.min(wx, wy) - r) / 0.2, 0, 1);
        eye[d * SEES + HEAD] = Math.max(0, COS[d] * p.dx + SIN[d] * p.dy);
      }
      // Удобный случай для броска: 1 — добыча вплотную, 0 — далеко, рядом хищник или клетка уже раздроблена
      p.chance = prey && p.parts.length < 3 ? Math.max(0, 1 - Math.max(0, near) / 0.2) * clamp(danger / 0.15, 0, 1) : 0; p.prey = p.chance > 0 ? prey : null;
      return me;
    }
    function divide(p, me) {
      // Делиться решает сеть, а игра только целится: половинка летит в добычу, если она рядом, иначе — куда клетка плыла
      let x = p.dx, y = p.dy;
      if (p.prey) { const l = Math.hypot(p.prey.x - me.x, p.prey.y - me.y) || 1; x = (p.prey.x - me.x) / l; y = (p.prey.y - me.y) / l; if (me.m >= SPLIT) { W.hunts++; p.hunts++; } }
      for (const b of [...p.parts]) {
        if (b.m < SPLIT || p.parts.length >= PARTS) continue;
        b.m /= 2; const n = blob(b.x, b.y, b.m); n.vx = x * 0.95; n.vy = y * 0.95; n.wait = b.wait = MERGE; n.full = b.full; p.parts.push(n);
      }
    }
    // Сытость у каждой части своя: чем часть тяжелее, тем больше ей надо
    const feed = (b, m) => { b.full = hunger.share > 0 ? Math.min(1, b.full + m / (b.m * hunger.share)) : 1; b.m += m; };
    W.step = () => {
      W.tick++;
      if (rand() < asp / SELDOM) W.treat(R(-0.47, 0.47) * asp, R(-0.47, 0.47), rand());
      for (const p of W.players) {
        if ((W.tick + p.id) % 2 === 0) {
          const me = look(p), wish = W.pilot ? W.pilot(p, me, eye) : false; // pilot — игрок по правилам, он нужен только для сравнения при обучении
          if (!wish) think(brain(p.id), p, Math.log(me.m / START) / 4, (p.parts.length - 1) / 4, 1 - me.full);
          if (p.split) { divide(p, me); p.split = false; }
        }
        let gx = 0, gy = 0, sum = 0; for (const b of p.parts) { gx += b.x * b.m; gy += b.y * b.m; sum += b.m; } gx /= sum; gy /= sum;
        for (const b of p.parts) {
          b.px = b.x; b.py = b.y; const v = speed(b.m), slow = 0.86; let x = p.dx, y = p.dy;
          if (p.parts.length > 1) { const k = b.wait > 0 ? 1.2 : 4; x += clamp((gx - b.x) * k, -0.6, 0.6); y += clamp((gy - b.y) * k, -0.6, 0.6); const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l; }
          b.x += (x * v + b.vx) * DT; b.y += (y * v + b.vy) * DT; b.vx *= slow; b.vy *= slow; b.wait -= DT;
          b.m = Math.max(START * 0.8, b.m * (1 - DT * 0.004 * (1 + b.m / 160))); // большие тают быстрее, поэтому никто не царствует вечно
        }
        // Свои части расталкиваются, а когда выйдет срок — сливаются
        for (let i = 0; i < p.parts.length; i++) for (let j = p.parts.length - 1; j > i; j--) {
          const a = p.parts[i], b = p.parts[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6, need = radius(a.m) + radius(b.m);
          if (d >= need) continue;
          if (a.wait <= 0 && b.wait <= 0) { if (d < need * 0.75) { const m = a.m + b.m; a.full = (a.full * a.m + b.full * b.m) / m; a.x += dx * b.m / m; a.y += dy * b.m / m; a.m = m; p.parts.splice(j, 1); } }
          else if (Math.hypot(a.vx, a.vy) + Math.hypot(b.vx, b.vy) < 0.25) { const k = (need - d) / d * 0.25; a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k; }
        }
        for (const b of p.parts) {
          b.x = clamp(b.x, -asp / 2, asp / 2); b.y = clamp(b.y, -0.5, 0.5); const r = radius(b.m), x0 = cx(b.x - r), x1 = cx(b.x + r), y0 = cy(b.y - r), y1 = cy(b.y + r);
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const list = box[y * cols + x]; for (let i = list.length - 1; i >= 0; i--) { const f = list[i], dx = f.x - b.x, dy = f.y - b.y; if (dx * dx + dy * dy < r * r) { feed(b, f.m); p.meals++; if (f.m > 1) { drop(f); W.treats++; } else { list[i] = list[list.length - 1]; list.pop(); place(f); } } } }
        }
      }
      for (const p of W.players) for (const q of W.players) if (p !== q) for (const a of p.parts) for (let j = q.parts.length - 1; j >= 0; j--) {
        const b = q.parts[j]; if (a.m <= b.m * EDIBLE) continue;
        const reach = radius(a.m) - 0.35 * radius(b.m), dx = b.x - a.x, dy = b.y - a.y; if (dx * dx + dy * dy > reach * reach) continue;
        feed(a, b.m); q.parts.splice(j, 1); p.kills++; W.eaten++;
      }
      // Голод. Погибшие ненадолго остаются в lost, чтобы сцена показала, как они тают
      while (W.lost.length && W.tick - W.lost[0].tick > 20) W.lost.shift();
      if (hunger.share > 0) for (const p of W.players) for (let i = p.parts.length - 1; i >= 0; i--) {
        const b = p.parts[i]; b.full -= DT / hunger.time;
        if (b.full <= 0) { p.parts.splice(i, 1); W.starved++; p.starved++; W.lost.push({ id: p.id, x: b.x, y: b.y, m: b.m, tick: W.tick }); }
      }
      for (const p of W.players) { if (!p.parts.length) { p.deaths++; spawn(p); } p.mass = 0; for (const b of p.parts) p.mass += b.m; p.sum += Math.sqrt(p.mass / START); }
    };
    return W;
  }

  // ---------- Обучение: эволюционная стратегия ----------
  // Каждый ученик играет слегка изменённой сетью, вторая половина — с изменениями наоборот. После партии общая сеть
  // сдвигается туда, где игралось лучше. Градиент по самой игре не нужен.
  const NOISE = 0.12, MEALS = 90, CROWD = 14; // разброс изменений; еды и игроков на единицу площади
  function noises(rand, pairs) { return Array.from({ length: pairs }, () => Float64Array.from({ length: SIZE }, () => gauss(rand))); }
  // Шаг по итогам партий: gain[2k] и gain[2k + 1] — успех k-й пары
  function improve(L, eps, gain, rate) {
    const order = [...gain.keys()].sort((a, b) => gain[a] - gain[b]), rank = new Float64Array(gain.length); order.forEach((id, i) => { rank[id] = i / (gain.length - 1) - 0.5; });
    L.age++;
    for (let i = 0; i < SIZE; i++) {
      let g = 0; for (let k = 0; k < eps.length; k++) g += (rank[2 * k] - rank[2 * k + 1]) * eps[k][i];
      g = g / (eps.length * NOISE) - 0.002 * L.w[i];
      L.m[i] = 0.9 * L.m[i] + 0.1 * g; L.v[i] = 0.99 * L.v[i] + 0.01 * g * g;
      L.w[i] += rate * (L.m[i] / (1 - 0.9 ** L.age)) / (Math.sqrt(L.v[i] / (1 - 0.99 ** L.age)) + 1e-8);
    }
  }
  const student = (w) => ({ w: Float64Array.from(w), m: new Float64Array(SIZE), v: new Float64Array(SIZE), age: 0 });
  const mutant = (w, eps, sign) => { const out = new Float64Array(SIZE); for (let i = 0; i < SIZE; i++) out[i] = w[i] + sign * NOISE * eps[i]; return out; };

  // Школа — невидимая арена рядом с видимой. work() считает один её такт; true — общая сеть только что стала новой
  function school({ w, rand, rate, hunger, pairs = 14, ticks = 400 }) {
    const L = student(w); let eps, minds, A;
    const begin = () => { eps = noises(rand, pairs); minds = eps.flatMap((e) => [mutant(L.w, e, 1), mutant(L.w, e, -1)]); A = arena({ asp: 1.6, rand, players: pairs * 2, meals: Math.round(1.6 * MEALS), brain: (i) => minds[i], hunger }); };
    begin();
    return { get w() { return L.w; }, get age() { return L.age; }, work() { A.step(); if (A.tick < ticks) return false; improve(L, eps, A.players.map((p) => p.sum), rate); begin(); return true; } };
  }

  window.AGAR = { TREATS, HUNGER, DT, SIZE, START, MEALS, CROWD, SPLIT, random, radius, newborn, arena, noises, mutant, student, improve, school };
})();
