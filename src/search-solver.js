// «Поиск корабля»: карта вероятностей, дрейф и самолёты. Без браузера: tools/search/check.mjs запускает это в Node.
// Координаты: центр карты в нуле, высота 1, y вверх.
(function () {
  'use strict';
  const SET = { fates: 4000, drift: 160, floor: 0.015, wide: 0.023, speed: 0.0017, bend: 21, ahead: 0.55, every: 4, rest: 300, limit: 2700 };
  // fates — сколько возможных судеб корабля, drift — шагов дрейфа, floor — доля «может быть где угодно», wide — полуширина полосы обзора (это и скорость — для квадратной карты, дальше растут вместе с ней),
  // speed — путь за шаг, bend — самый крутой поворот (1/радиус), ahead — на сколько вперёд смотрит лётчик, every — как часто он передумывает, rest — шагов отдыха после находки,
  // limit — через сколько шагов поиск прекращают
  const TAU = 6.283185307, far = (x, y) => Math.sqrt(x * x + y * y);
  function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // Течения: сумма нескольких волн, вода нигде не сжимается. Ветер у каждой судьбы свой: отсюда веер шлейфов
  function currents(rand, size) {
    const waves = Array.from({ length: 5 }, (_, i) => { const a = rand() * TAU, k = (4 + rand() * 7) / size; return [Math.cos(a) * k, Math.sin(a) * k, rand() * TAU, (0.55 + rand() * 0.6) / Math.sqrt(1 + i * 0.4) / k]; });
    const a = rand() * TAU, fork = (rand() < 0.5 ? -1 : 1) * (0.7 + rand() * 0.8), wind = [[Math.cos(a), Math.sin(a)], [Math.cos(a + fork), Math.sin(a + fork)]];
    const born = (rand) => { const r = 0.042 * size * Math.sqrt(-Math.log(1 - rand())), q = rand() * TAU, w = wind[rand() < 0.62 ? 0 : 1], sail = 0.25 + rand() * 0.95; return [Math.cos(q) * r, Math.sin(q) * r, w[0] * sail, w[1] * sail]; };
    const flow = (p) => { let u = p[2], v = p[3]; for (const [kx, ky, f, amp] of waves) { const c = Math.cos(p[0] * kx + p[1] * ky + f) * amp; u += c * ky; v -= c * kx; } const h = 0.48 * size / SET.drift; p[0] += u * h; p[1] += v * h; };
    return { born, flow };
  }

  // o: asp — ширина карты, planes — сколько самолётов, sharp() — вероятность заметить корабль, пролетев прямо над ним, swift() — скорость; blind — летать наугад (для сравнения)
  function hunt(seed, o) {
    const rand = random(seed), asp = o.asp, size = Math.sqrt(asp), rows = Math.round(Math.sqrt(20736 / asp)), cols = Math.round(rows * asp), N = cols * rows, cw = asp / cols, ch = 1 / rows, r = SET.wide * size;
    const p = new Float64Array(N), tmp = new Float64Array(N), show = new Float32Array(N), BX = Math.max(4, Math.round(cols / 12)), BY = Math.max(4, Math.round(rows / 12)), block = new Float64Array(BX * BY);
    const X = (i) => (i + 0.5) * cw - asp / 2, Y = (j) => (j + 0.5) * ch - 0.5, cell = (x, y) => { const i = Math.floor((x + asp / 2) / cw), j = Math.floor((y + 0.5) * rows); return i < 0 || j < 0 || i >= cols || j >= rows ? -1 : j * cols + i; };
    const G = { asp, cols, rows, wide: r, show, planes: [], phase: 'drift', at: 0, home: [0, 0], ship: null, left: 1, finds: 0, lost: 0, spent: 0, last: 0, get total() { let s = 0; for (let i = 0; i < N; i++) s += p[i]; return s; }, map: p };
    let sea, fates, spot, hide, shipCell = -1, tick = 0;

    for (let i = 0; i < o.planes; i++) { // влетают с одного края
      const t = (i + 0.5) / o.planes - 0.5, side = asp >= 1; G.planes.push({ x: side ? -asp / 2 - 0.03 - 0.05 * i : t * asp * 0.8, y: side ? t * 0.8 : -0.53 - 0.05 * i, a: side ? 0 : TAU / 4, k: 0, goal: 0, path: [], in: false });
    }

    // Куда поставить облако: так, чтобы оно поместилось на карту, либо чтобы одна из судеб кончилась ровно в указанной точке.
    // Из нескольких случайных морей берём то, где облако влезает лучше
    function begin(target) {
      const own = random(Math.floor(rand() * 2 ** 32)); let tight = 1e9; hide = target || null;
      for (let k = 0; k < (target ? 1 : 5) && tight > 0.8; k++) {
        const now = currents(own, size), probe = Array.from({ length: target ? 1 : 60 }, () => now.born(own)), first = probe[0].slice(); for (let i = 0; i < SET.drift; i++) for (const f of probe) now.flow(f);
        const span = (c) => { const l = probe.map((f) => f[c]).sort((a, b) => a - b), cut = Math.floor(l.length * 0.05); return [l[cut], l[l.length - 1 - cut]]; }, [x0, x1] = span(0), [y0, y1] = span(1), need = Math.max((x1 - x0) / asp, y1 - y0);
        if (need < tight) { tight = need; sea = now; fates = [first]; const free = (from, to, w) => (own() - 0.5) * Math.max(0, w * 0.86 - (to - from)) - (from + to) / 2; spot = target ? [target[0] - probe[0][0], target[1] - probe[0][1]] : [free(x0, x1, asp), free(y0, y1, 1)]; }
      }
      while (fates.length < SET.fates) fates.push(sea.born(own));
      G.home = spot; G.phase = 'drift'; G.at = 0; G.ship = null; G.left = 1; shipCell = -1;
    }
    // Плотность судеб, чуть размытая, и ровный фон
    function spread() {
      p.fill(0); let inside = 0; for (const f of fates) { const c = cell(f[0] + spot[0], f[1] + spot[1]); if (c >= 0) { p[c]++; inside++; } }
      for (let k = 0; k < 3; k++) {
        for (let j = 0; j < rows; j++) for (let i = 0, q = j * cols; i < cols; i++, q++) tmp[q] = 0.5 * p[q] + 0.25 * (p[i ? q - 1 : q] + p[i < cols - 1 ? q + 1 : q]);
        for (let j = 0; j < rows; j++) for (let i = 0, q = j * cols; i < cols; i++, q++) p[q] = 0.5 * tmp[q] + 0.25 * (tmp[j ? q - cols : q] + tmp[j < rows - 1 ? q + cols : q]);
      }
      const floor = inside ? SET.floor : 1; for (let q = 0; q < N; q++) p[q] = p[q] * (inside ? (1 - floor) / inside : 0) + floor / N;
    }
    function launch() { // дрейф окончен: корабль прячется по той же карте, что видят лётчики
      if (hide) shipCell = cell(hide[0], hide[1]); else { let u = rand(), q = 0; while (q < N - 1 && (u -= p[q]) > 0) q++; shipCell = q; }
      G.phase = 'search'; G.at = 0;
    }

    function survey() { block.fill(0); for (let j = 0; j < rows; j++) { const b = Math.floor(j * BY / rows) * BX; for (let i = 0, q = j * cols; i < cols; i++, q++) block[b + Math.floor(i * BX / cols)] += p[q]; } }
    // Пробуем повернуть на разный угол и лететь прямо; выбираем путь, где полоса обзора накроет больше вероятности
    function choose(m) {
      let best = -1e9; m.plan = m.plan || []; const ds = r * 0.8, count = Math.ceil(SET.ahead / ds);
      for (let t = -9; t <= 9; t++) {
        const turn = t / 9 * 3, bend = t === 0 ? 0 : Math.sign(t) * SET.bend * (Math.abs(t) < 3 ? 0.5 : 1); let x = m.x, y = m.y, a = m.a, done = 0, gain = 0; const way = [];
        for (let i = 0; i < count; i++) {
          if (done < Math.abs(turn)) { a += bend * ds; done += Math.abs(bend) * ds; } x += Math.cos(a) * ds; y += Math.sin(a) * ds; way.push([x, y]);
          const out = Math.max(Math.abs(x) - asp / 2, Math.abs(y) - 0.5) - r; if (out > 0) { gain -= (0.02 + out * 3) * Math.exp(-i * 0.12); continue; } // за край можно высунуться на полосу, иначе углы не осмотреть
          let sum = 0; for (let w = -1; w <= 1; w++) { const c = cell(x - Math.sin(a) * w * r * 0.6, y + Math.cos(a) * w * r * 0.6); if (c >= 0) sum += p[c]; }
          let near = 1; for (const other of G.planes) if (other !== m) { if (far(other.x - x, other.y - y) < r * 2.5) near *= 0.3; if (other.plan) for (let k = 0; k < other.plan.length; k += 2) if (far(other.plan[k][0] - x, other.plan[k][1] - y) < r * 1.3) { near *= 0.35; break; } }
          gain += sum / 3 * (ds * 2 * r / (cw * ch)) / G.left * near * Math.exp(-i * ds / 0.4);
        }
        // Дальние скопления тянут к себе, тем сильнее, чем они ближе к концу пути
        for (let j = 0; j < BY; j++) for (let i = 0; i < BX; i++) { const v = block[j * BX + i] / G.left; if (v > 0.002) { const bx = (i + 0.5) / BX * asp - asp / 2, by = (j + 0.5) / BY - 0.5; let near = 1; for (const other of G.planes) if (other !== m && far(other.x - bx, other.y - by) < far(m.x - bx, m.y - by)) near *= 0.5; gain += 0.12 * v * near / (0.15 + far(bx - x, by - y)) * 0.3; } }
        gain -= Math.abs(t) * 0.0004; if (gain > best) { best = gain; m.goal = bend; m.plan = way; }
      }
    }
    // Лететь по кругу около найденного корабля
    function circle(m, i) { const dx = G.ship[0] - m.x, dy = G.ship[1] - m.y, d = far(dx, dy), round = 0.09 + 0.03 * i; let want = Math.atan2(dy, dx) - Math.min(1.5, Math.max(0, 1.5 - (d - round) * 14)) - m.a; want = Math.atan2(Math.sin(want), Math.cos(want)); m.goal = Math.max(-SET.bend, Math.min(SET.bend, want * 25)); }
    function wander(m) { if (Math.abs(m.x) > asp / 2 - 0.09 || Math.abs(m.y) > 0.41) { const w = Math.atan2(-m.y, -m.x) - m.a, q = Math.atan2(Math.sin(w), Math.cos(w)); m.goal = Math.max(-SET.bend, Math.min(SET.bend, q * 30)); } else if (rand() < 0.1) m.goal = (rand() - 0.5) * SET.bend * 0.8; }

    // Осмотр: клетки под самолётом теряют вероятность. Корабль замечают с той же вероятностью, с какой её вычёркивают
    function look(m, v) {
      const rate = -Math.log(1 - Math.min(0.99, o.sharp())) * v / (r * 1.6), i0 = Math.max(0, Math.floor((m.x - r + asp / 2) / cw)), i1 = Math.min(cols - 1, Math.floor((m.x + r + asp / 2) / cw)), j0 = Math.max(0, Math.floor((m.y - r + 0.5) * rows)), j1 = Math.min(rows - 1, Math.floor((m.y + r + 0.5) * rows)); let seen = false;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const d = far(X(i) - m.x, Y(j) - m.y) / r; if (d >= 1) continue;
        const miss = Math.exp(-rate * Math.min(1, (1 - d) * 5)), q = j * cols + i; G.left -= p[q] * (1 - miss); p[q] *= miss; if (q === shipCell && rand() >= miss) seen = true;
      }
      return seen;
    }

    function step() {
      const v = SET.speed * size * o.swift(); G.at++; tick++;
      if (G.phase === 'drift') { for (const f of fates) sea.flow(f); spread(); if (G.at >= SET.drift) launch(); }
      else if (G.phase === 'found' && G.at > SET.rest) begin();
      else if (G.phase === 'search' && G.at > SET.limit) { G.lost++; begin(); }
      if (!o.blind && tick % SET.every === 0 && G.phase !== 'found') survey();
      let seen = false;
      G.planes.forEach((m, i) => {
        if (G.phase === 'found') circle(m, i); else if (o.blind) wander(m); else if ((tick + i) % SET.every === 0) choose(m);
        m.k += (m.goal - m.k) * 0.16; m.a += m.k * v; m.x += Math.cos(m.a) * v; m.y += Math.sin(m.a) * v;
        if (G.phase === 'search' && !seen && look(m, v)) seen = true;
      });
      if (G.left < 0.02 && G.phase === 'search') { let s = 0; for (let q = 0; q < N; q++) s += p[q]; G.left = s; } // вычитание копит ошибку, у самого конца считаем точно
      if (seen) { G.phase = 'found'; G.ship = [X(shipCell % cols), Y(Math.floor(shipCell / cols))]; G.finds++; G.last = G.at; G.spent += G.at; G.at = 0; }
      return seen;
    }
    // Что показать: во сколько раз место вероятнее среднего. Сменяется плавно
    function blend(speed) { const k = G.phase === 'found' ? 0 : N / G.left; for (let q = 0; q < N; q++) show[q] += (p[q] * k - show[q]) * speed; }
    begin(); return Object.assign(G, { step, blend, begin, cell });
  }
  window.SEARCH = { SET, random, hunt };
})();
