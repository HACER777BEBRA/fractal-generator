// «Учатся ходить»: физика фигур, их сеть и обучение. Без рисования и без браузера: этот же файл
// запускает tools/walkers/check.mjs, поэтому проверяется ровно то, что видит зритель.
(function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const DT = 1 / 60, SUBS = 8, H = DT / SUBS, GRAVITY = 9.8, GRIP = 1; // такт; на сколько мелких шагов он делится, чтобы связи не растягивались; трение
  const THINK = 2, FASTEST = 14; // сеть решает раз в столько тактов; предел скорости точки, м/с

  // Свой генератор: у рельефа, обучения и забегов отдельные ряды чисел
  function random(a) {
    return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(Math.PI * 2 * rand());

  // ---------- Рельеф ----------
  // Высоты через каждые 10 см. Нарисованное вырастает не сразу: иначе холм подбросил бы тех, кто на нём стоит
  const CELL = 0.1, LEFT = -12, CELLS = 1500, TALL = 1.6, STEEP = 1.1, RISE = 1.4;
  function ground(rand, hills = 0.3) {
    const h = new Float64Array(CELLS), want = new Float64Array(CELLS), waves = Array.from({ length: 5 }, (_, i) => [0.5 + i * 0.45 + rand() * 0.4, rand() * 6.283, (0.5 + rand() * 0.5) / (1 + i * 0.7)]);
    let calm = true;
    for (let i = 0; i < CELLS; i++) {
      const x = LEFT + i * CELL, ease = clamp((Math.abs(x) - 1.5) / 8, 0, 1); let v = 0; for (const [f, p, a] of waves) v += a * Math.sin(x * f + p);
      h[i] = want[i] = v * 0.35 * hills * ease;
    }
    const G = {
      h, CELL, LEFT, CELLS, drawn: null, edits: 0,
      at(x) { const p = clamp((x - LEFT) / CELL, 0, CELLS - 2), i = p | 0; return h[i] + (h[i + 1] - h[i]) * (p - i); },
      // Провести поверхность через отрезок. Края сглаживаются, круче STEEP склон не бывает
      draw(x0, y0, x1, y1) {
        if (x0 > x1) [x0, y0, x1, y1] = [x1, y1, x0, y0];
        const a = clamp(Math.ceil((x0 - LEFT) / CELL - 0.5), 1, CELLS - 2), b = clamp(Math.floor((x1 - LEFT) / CELL + 0.5), 1, CELLS - 2);
        for (let i = a; i <= b; i++) { const t = x1 - x0 > 1e-6 ? clamp((LEFT + i * CELL - x0) / (x1 - x0), 0, 1) : 0.5; want[i] = clamp(y0 + (y1 - y0) * t, -TALL, TALL); }
        const d = STEEP * CELL;
        for (let i = b + 1; i < CELLS && Math.abs(want[i] - want[i - 1]) > d; i++) want[i] = want[i - 1] + Math.sign(want[i] - want[i - 1]) * d;
        for (let i = a - 1; i >= 0 && Math.abs(want[i] - want[i + 1]) > d; i--) want[i] = want[i + 1] + Math.sign(want[i] - want[i + 1]) * d;
        for (let i = a + 1; i <= b; i++) want[i] = clamp(want[i], want[i - 1] - d, want[i - 1] + d);
        for (let i = b - 1; i >= a; i--) want[i] = clamp(want[i], want[i + 1] - d, want[i + 1] + d);
        G.drawn = (x0 + x1) / 2; calm = false;
      },
      step() { if (calm) return; calm = true; for (let i = 0; i < CELLS; i++) { const d = want[i] - h[i]; if (d) { calm = false; h[i] = Math.abs(d) < RISE * DT ? want[i] : h[i] + Math.sign(d) * RISE * DT; } } if (calm) G.edits++; }, // выросло: прежние результаты больше не в счёт
    };
    return G;
  }

  // ---------- Фигуры ----------
  // points: x, y, масса, радиус. bones: связи, четвёртое поле false — невидимая распорка.
  // joints: сустав, кость-опора, подвижная кость, размах, предельный момент. falls — чем нельзя касаться земли, far — дальняя сторона, её рисуют бледнее.
  const LIMB = 0.3;
  const BODIES = [
    { name: 'четыре опоры', beat: 2.1, points: [[-0.36, 0.64, 1.7, 0.1], [0.36, 0.66, 1.7, 0.11], [0.64, 0.93, 0.7, 0.1],
      [-0.24, 0.36, LIMB, 0.045], [-0.4, 0.07, LIMB, 0.045], [-0.24, 0.36, LIMB, 0.045], [-0.4, 0.07, LIMB, 0.045], [0.28, 0.36, LIMB, 0.045], [0.38, 0.07, LIMB, 0.045], [0.28, 0.36, LIMB, 0.045], [0.38, 0.07, LIMB, 0.045]],
    bones: [[0, 1], [1, 2], [0, 2, false], [0, 3], [3, 4], [0, 5], [5, 6], [1, 7], [7, 8], [1, 9], [9, 10]],
    joints: [[0, 1, 3, 0.8, 32], [3, 0, 4, 0.7, 22], [0, 1, 5, 0.8, 32], [5, 0, 6, 0.7, 22], [1, 0, 7, 0.8, 32], [7, 1, 8, 0.7, 22], [1, 0, 9, 0.8, 32], [9, 1, 10, 0.7, 22]], feet: [4, 6, 8, 10], falls: [0, 1, 2], far: [5, 6, 9, 10] },
    { name: 'две опоры', beat: 1.9, points: [[0, 0.8, 2, 0.1], [0.06, 1.18, 1.3, 0.11], [0.22, 1.42, 0.5, 0.1], [0.1, 0.44, LIMB, 0.05], [-0.04, 0.07, LIMB, 0.05], [0.1, 0.44, LIMB, 0.05], [-0.04, 0.07, LIMB, 0.05]],
      bones: [[0, 1], [1, 2], [0, 2, false], [0, 3], [3, 4], [0, 5], [5, 6]],
      joints: [[0, 1, 3, 1, 42], [3, 0, 4, 0.8, 30], [0, 1, 5, 1, 42], [5, 0, 6, 0.8, 30]], feet: [4, 6], falls: [0, 1, 2], far: [5, 6] },
    { name: 'цепочка', beat: 1.5, points: [0, 1, 2, 3, 4, 5].map((i) => [-0.75 + i * 0.3, 0.09 + 0.06 * Math.sin(i / 5 * Math.PI), 0.7, i === 5 ? 0.11 : 0.085]),
      bones: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]], joints: [[1, 0, 2, 1.1, 22], [2, 1, 3, 1.1, 22], [3, 2, 4, 1.1, 22], [4, 3, 5, 1.1, 22]], feet: [0, 2, 4, 5], falls: [], far: [] },
  ];
  const turnOf = (p, o, a, b) => { const ax = p[a][0] - p[o][0], ay = p[a][1] - p[o][1], bx = p[b][0] - p[o][0], by = p[b][1] - p[o][1]; return Math.atan2(ax * by - ay * bx, ax * bx + ay * by); };
  for (const B of BODIES) {
    B.mass = B.points.reduce((s, p) => s + p[2], 0);
    B.long = B.bones.map(([a, b]) => Math.hypot(B.points[a][0] - B.points[b][0], B.points[a][1] - B.points[b][1]));
    B.rest = B.joints.map(([o, a, b]) => turnOf(B.points, o, a, b));
    // Плоские списки: физика перебирает их тысячи раз за кадр
    B.link = Int32Array.from(B.bones.flatMap(([a, b]) => [a, b])); B.hinge = Int32Array.from(B.joints.flatMap((j) => j.slice(0, 3))); B.span = Float64Array.from(B.joints, (j) => j[3]); B.top = Float64Array.from(B.joints, (j) => j[4]);
    B.long = Float64Array.from(B.long); B.rest = Float64Array.from(B.rest);
    B.trunk = B.falls.length ? [0, 1] : [0, 5];
    // Входы: угол и скорость каждого сустава, касания, наклон и вращение тела, скорость, рельеф впереди, часы и постоянная единица
    B.IN = B.joints.length * 2 + B.feet.length + 5 + 3 + 2 + 1; B.HID = 10; B.OUT = B.joints.length; B.SIZE = B.IN * B.HID + (B.HID + 1) * B.OUT;
  }

  // Новорождённая сеть: случайные связи, поэтому первые шаги — судороги
  function newborn(B, rand) { return Float64Array.from({ length: B.SIZE }, (_, i) => gauss(rand) * (i < B.IN * B.HID ? 0.35 : 0.5)); }

  // Одна фигура. start — где стоит, w — веса его сети
  function creature(B, w, G, start = 0) {
    const n = B.points.length, x = new Float64Array(n), y = new Float64Array(n), vx = new Float64Array(n), vy = new Float64Array(n), px = new Float64Array(n), py = new Float64Array(n), fx = new Float64Array(n), fy = new Float64Array(n);
    const m = Float64Array.from(B.points, (p) => p[2]), inv = m.map((v) => 1 / v), R = Float64Array.from(B.points, (p) => p[3]), J = B.joints, { link, hinge, span: spans, top: tops, long: longs, rest } = B, links = longs.length, joints = rest.length, land = G.h, eye = new Float64Array(B.IN), hid = new Float64Array(B.HID);
    let lift = -9; B.points.forEach((p) => { lift = Math.max(lift, G.at(start + p[0]) + p[3] - p[1]); });
    B.points.forEach((p, i) => { x[i] = start + p[0]; y[i] = p[1] + lift + 0.01; });
    const C = { B, w, x, y, vx, vy, start, tick: 0, touch: new Uint8Array(n), want: new Float64Array(J.length), force: new Float64Array(J.length), bend: new Float64Array(J.length), spin: new Float64Array(J.length), fell: false, limp: 1,
      get way() { return C.mid() - start; },
      mid() { let s = 0; for (let i = 0; i < n; i++) s += x[i] * m[i]; return s / B.mass; } };
    const [ta, tb] = B.trunk, tilt0 = Math.atan2(B.points[tb][1] - B.points[ta][1], B.points[tb][0] - B.points[ta][0]);

    function think() {
      let k = 0; const dx = x[tb] - x[ta], dy = y[tb] - y[ta], long = Math.hypot(dx, dy) || 1;
      for (let j = 0; j < J.length; j++) { eye[k++] = C.bend[j] * 1.2; eye[k++] = clamp(C.spin[j] * 0.08, -1.5, 1.5); }
      for (const f of B.feet) eye[k++] = C.touch[f] ? 0.7 : -0.3;
      let sx = 0, sy = 0; for (let i = 0; i < n; i++) { sx += vx[i] * m[i]; sy += vy[i] * m[i]; }
      let tilt = Math.atan2(dy, dx) - tilt0; if (tilt > Math.PI) tilt -= 2 * Math.PI; if (tilt < -Math.PI) tilt += 2 * Math.PI;
      eye[k++] = clamp(tilt * 1.5, -2, 2); eye[k++] = clamp((dx * (vy[tb] - vy[ta]) - dy * (vx[tb] - vx[ta])) / long / long * 0.2, -1.5, 1.5);
      eye[k++] = sx / B.mass * 0.35; eye[k++] = sy / B.mass * 0.35; const hx = x[tb], base = G.at(hx); eye[k++] = (y[ta] - G.at(x[ta])) - 0.6;
      for (const a of [0.35, 0.8, 1.4]) eye[k++] = clamp((G.at(hx + a) - base) * 1.5, -1.5, 1.5);
      const beat = C.tick * DT * B.beat * 2 * Math.PI; eye[k++] = Math.sin(beat); eye[k++] = Math.cos(beat); eye[k++] = 1;
      let q = 0;
      for (let i = 0; i < B.HID; i++) { let v = 0; for (let e = 0; e < B.IN; e++) v += w[q++] * eye[e]; hid[i] = Math.tanh(v); }
      for (let j = 0; j < B.OUT; j++) { let v = w[q++]; for (let i = 0; i < B.HID; i++) v += w[q++] * hid[i]; C.want[j] = Math.tanh(v) * J[j][3]; }
    }

    // Мышцы: пружина с трением тянет сустав к нужному углу, но не сильнее предела. Силы на концах костей в сумме дают ноль
    // и не вращают фигуру целиком: оттолкнуться можно только от земли
    function muscles() {
      const { want, force, bend: bends, spin: spins } = C;
      for (let j = 0; j < joints; j++) {
        const o = hinge[j * 3], a = hinge[j * 3 + 1], b = hinge[j * 3 + 2], span = spans[j], top = tops[j] * C.limp;
        const ax = x[a] - x[o], ay = y[a] - y[o], bx = x[b] - x[o], by = y[b] - y[o], la = 1 / (ax * ax + ay * ay), lb = 1 / (bx * bx + by * by);
        let bend = Math.atan2(ax * by - ay * bx, ax * bx + ay * by) - rest[j]; if (bend > Math.PI) bend -= 2 * Math.PI; if (bend < -Math.PI) bend += 2 * Math.PI;
        const spin = (bx * (vy[b] - vy[o]) - by * (vx[b] - vx[o])) * lb - (ax * (vy[a] - vy[o]) - ay * (vx[a] - vx[o])) * la;
        let t = clamp((want[j] - bend) * top * 3.5 - spin * top * 0.05, -top, top); force[j] = t / top;
        const over = bend - clamp(bend, -span * 1.15, span * 1.15); if (over) t = clamp(-over * top * 12 - spin * top * 0.05, -top * 3, top * 3); // упор сустава
        bends[j] = bend; spins[j] = spin;
        const qx = -by * lb * t, qy = bx * lb * t, rx = ay * la * t, ry = -ax * la * t;
        fx[b] += qx; fy[b] += qy; fx[a] += rx; fy[a] += ry; fx[o] -= qx + rx; fy[o] -= qy + ry;
      }
    }

    C.step = (g = GRAVITY) => {
      if (C.tick % THINK === 0) think();
      C.tick++; C.touch.fill(0);
      for (let s = 0; s < SUBS; s++) {
        fx.fill(0); fy.fill(0); muscles();
        for (let i = 0; i < n; i++) {
          vx[i] += fx[i] * inv[i] * H; vy[i] += (fy[i] * inv[i] - g) * H; px[i] = x[i]; py[i] = y[i]; x[i] += vx[i] * H; y[i] += vy[i] * H;
        }
        for (let pass = 0; pass < 2; pass++) for (let k = 0; k < links; k++) {
          const a = link[k * 2], b = link[k * 2 + 1], dx = x[b] - x[a], dy = y[b] - y[a], d = Math.sqrt(dx * dx + dy * dy) || 1e-9, e = (d - longs[k]) / d / (inv[a] + inv[b]);
          x[a] += dx * e * inv[a]; y[a] += dy * e * inv[a]; x[b] -= dx * e * inv[b]; y[b] -= dy * e * inv[b];
        }
        for (let i = 0; i < n; i++) {
          const q = clamp((x[i] - LEFT) / CELL, 0, CELLS - 2), c = q | 0, slope = (land[c + 1] - land[c]) / CELL, deep = land[c] + slope * (q - c) * CELL + R[i] - y[i];
          if (deep > 0) { // выталкиваем по нормали, трение гасит сдвиг вдоль земли не больше, чем позволяет нажим
            const l = 1 / Math.sqrt(1 + slope * slope), nx = -slope * l, ny = l, push = Math.min(deep * l, 0.03); x[i] += nx * push; y[i] += ny * push;
            const slide = (x[i] - px[i]) * ny - (y[i] - py[i]) * nx, stop = clamp(slide, -push * GRIP, push * GRIP); x[i] -= ny * stop; y[i] += nx * stop; C.touch[i] = 1;
          }
        }
        for (let i = 0; i < n; i++) {
          vx[i] = (x[i] - px[i]) / H; vy[i] = (y[i] - py[i]) / H; const v = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]); if (v > FASTEST) { vx[i] *= FASTEST / v; vy[i] *= FASTEST / v; }
        }
      }
      for (const f of B.falls) if (C.touch[f]) C.fell = true;
    };
    return C;
  }

  // ---------- Обучение: эволюционная стратегия ----------
  // Ученики бегут со слегка изменёнными сетями, каждый второй — с изменениями наоборот. Общая сеть сдвигается туда, где
  // убежали дальше. Как надо ходить, никто не подсказывает.
  const PAIRS = 14, NOISE = 0.15, RATE = 0.06, SHORT = 150, LONG = 360, HEAT = 600; // пар; разброс изменений; шаг; тактов в первых и в поздних попытках, в забеге
  // work(n) считает ровно n тактов фигур — не по часам, поэтому один сид даёт одно и то же на любом компьютере
  function school({ B, w, G, rand, rate = RATE, gravity = () => GRAVITY }) {
    const S = { w: Float64Array.from(w), age: 0, log: [], marks: [], best: 0, top: { w: Float64Array.from(w), way: 0, age: 0 } }, m = new Float64Array(B.SIZE), v = new Float64Array(B.SIZE); let eps, runs, now, ticks, from, exam = null, edits = G.edits, pull = gravity();
    function begin() {
      eps = Array.from({ length: PAIRS }, () => Float64Array.from({ length: B.SIZE }, () => gauss(rand)));
      // Каждый третий раз начинаем не со старта, а где-то на трассе: чтобы выучить и дальние горки, в первую очередь нарисованные
      const spot = rand(), third = S.age % 3 === 2; from = third && S.best > 4 ? (G.drawn !== null && spot < 0.6 ? Math.max(0, G.drawn - 2) : spot * S.best) : 0;
      ticks = Math.min(LONG, SHORT + S.age * 5); runs = []; now = 0;
      for (const e of eps) for (const sign of [1, -1]) { const mind = new Float64Array(B.SIZE); for (let i = 0; i < B.SIZE; i++) mind[i] = S.w[i] + sign * NOISE * e[i]; runs.push(creature(B, mind, G, from)); }
    }
    function improve() {
      const gain = runs.map((c) => c.gain), order = [...gain.keys()].sort((a, b) => gain[a] - gain[b]), rank = new Float64Array(gain.length); order.forEach((id, i) => { rank[id] = i / (gain.length - 1) - 0.5; });
      S.age++; const last = order[order.length - 1]; S.champion = runs[last].w; S.best = Math.max(S.best, runs[last].dist);
      S.log.push([runs.reduce((s, c) => s + c.dist / c.tick * 60, 0) / runs.length, runs[last].dist]);
      for (let i = 0; i < B.SIZE; i++) {
        let g = 0; for (let k = 0; k < PAIRS; k++) g += (rank[2 * k] - rank[2 * k + 1]) * eps[k][i];
        g = g / (PAIRS * NOISE) - 0.002 * S.w[i]; m[i] = 0.9 * m[i] + 0.1 * g; v[i] = 0.99 * v[i] + 0.01 * g * g;
        S.w[i] += rate * (m[i] / (1 - 0.9 ** S.age)) / (Math.sqrt(v[i] / (1 - 0.99 ** S.age)) + 1e-8);
      }
    }
    begin();
    // После каждого поколения общая сеть сдаёт экзамен: бежит с самого старта столько же, сколько в забеге. Лучшую и показывают.
    // Изменилась земля или тяжесть — прежний результат не в счёт, и лучшая сдаёт заново
    S.work = (n) => {
      let fresh = false; const g = gravity();
      if (edits !== G.edits || pull !== g) { edits = G.edits; pull = g; S.top.way = -99; exam = creature(B, S.top.w, G); exam.age = S.top.age; }
      while (n-- > 0) {
        if (exam) {
          exam.step(g);
          if (exam.fell || exam.tick >= HEAT) { if (exam.way > S.top.way) S.top = { w: exam.w, way: exam.way, age: exam.age }; S.marks.push(exam.way); exam = null; }
          continue;
        }
        const c = runs[now]; c.step(g);
        if (c.fell || c.tick >= ticks) { c.dist = c.way; c.gain = c.dist + 0.4 * c.tick / 60; if (++now === runs.length) { improve(); begin(); fresh = true; exam = creature(B, Float64Array.from(S.w), G); exam.age = S.age; } } // немного ценится и просто устоять
      }
      return fresh;
    };
    return S;
  }

  window.WALKERS = { DT, GRAVITY, TALL, NOISE, PAIRS, HEAT, BODIES, random, gauss, ground, creature, newborn, school };
})();
