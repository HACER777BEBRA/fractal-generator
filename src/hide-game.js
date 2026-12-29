// Прятки для нейросетей: правила, две сети и их обучение. Без рисования и без браузера:
// этот же файл запускает tools/hide/train.mjs, поэтому сети учатся ровно в той игре, которую видит зритель.
(function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const DT = 1 / 20, ROWS = 18, CELL = 1 / ROWS, BODY = 0.017; // игра считается 20 раз в секунду; стены стоят по клеткам
  const RULES = { fore: 4, search: 16, angle: 0.6, range: 0.5, hold: 0.9, smoke: 1 }; // секунды форы и поиска, половина угла луча, его длина, сколько секунд в луче до поимки, есть ли дым
  const HIDER = 0, SEEKER = 1, SPEED = [0.17, 0.165], TURN = [9, 4.2], STUN = 1; // пойманный секунду приходит в себя и идёт искать
  const NEAR = 0.07, HEAR = 0.2, MEMORY = 4; // вплотную видно и вне луча; шаги искателя слышно сквозь стену; сколько секунд помнится увиденное

  const GEAR = 0.026, ROLL = 0.075, TRACK = 4; // шестерня: радиус, скорость и самый короткий проход, где ей есть куда ехать
  const FOG = { size: 0.085, time: 2, wait: 8, thin: 0.02 }; // дым: радиус, сколько секунд висит, через сколько можно снова и какую его толщу луч ещё пробивает

  const SPARK = { reach: 0.034, wait: 2.5, worth: 45 }; // огонёк: с какого расстояния его берут, через сколько секунд появится новый и сколько он приносит очков

  // Свой генератор: у комнаты, обучения и сетей отдельные ряды чисел, и пауза в обучении не меняет игру
  function random(a) {
    return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(TAU * rand());

  // ---------- Сеть ----------
  // Как в агарио: мир — кольцо из 12 направлений, веса общие для всех. У команд сети одинаковые по устройству, но видят они разное.
  const DIRS = 12, SEES = 8, HID = 8, AROUND = [0, 1, DIRS - 1, DIRS / 2], OWN = 5, IN = AROUND.length * SEES + OWN, PUFF = HID * IN + 4 * HID + 1, SKIP = PUFF + HID + 3, SIZE = SKIP + SEES;
  const FROM = Int32Array.from({ length: DIRS * 4 }, (_, i) => (Math.floor(i / 4) + AROUND[i % 4]) % DIRS * SEES);
  const COS = Array.from({ length: DIRS }, (_, i) => Math.cos(i / DIRS * TAU)), SIN = Array.from({ length: DIRS }, (_, i) => Math.sin(i / DIRS * TAU));
  // Прячущийся: стена, угроза, угроза смотрит на меня, укрытие, открытое место, свой, куда шёл, дорога к огоньку
  // Искатель:   стена, вижу, помню, давно не осматривали, открытое место, свой, куда шёл, дорога к огоньку
  const WALL = 0, SEE = 1, KNOW = 2, WAY = 3, OPEN = 4, MATE = 5, HEAD = 6, LURE = 7;
  const eye = new Float64Array(DIRS * SEES), own = new Float64Array(OWN), hid = new Float64Array(DIRS * HID), score = new Float64Array(DIRS);

  function think(w, p) {
    let at = 0;
    for (let h = 0; h < HID; h++, at += IN) {
      const k0 = at + IN - OWN, base = w[k0] * own[0] + w[k0 + 1] * own[1] + w[k0 + 2] * own[2] + w[k0 + 3] * own[3] + w[k0 + 4] * own[4];
      for (let d = 0; d < DIRS; d++) {
        let v = base, k = at;
        for (let n = 0; n < 4; n++, k += SEES) { const e = FROM[d * 4 + n]; v += w[k] * eye[e] + w[k + 1] * eye[e + 1] + w[k + 2] * eye[e + 2] + w[k + 3] * eye[e + 3] + w[k + 4] * eye[e + 4] + w[k + 5] * eye[e + 5] + w[k + 6] * eye[e + 6] + w[k + 7] * eye[e + 7]; } // без внутреннего цикла: это самое частое место всей игры
        hid[d * HID + h] = Math.tanh(v);
      }
    }
    let top = -1e9, best = 0;
    for (let d = 0; d < DIRS; d++) {
      const a = d * HID, b = (d + 1) % DIRS * HID, c = (d + DIRS - 1) % DIRS * HID; let v = 0;
      for (let h = 0; h < HID; h++) v += w[at + h] * hid[a + h] + w[at + HID + h] * hid[b + h] + w[at + 2 * HID + h] * hid[c + h];
      for (let k = 0; k < SEES; k++) v += w[SKIP + k] * eye[d * SEES + k]; // подсказки влияют на выбор и напрямую: так сеть учится быстрее
      score[d] = v; if (v > top) { top = v; best = d; }
    }
    let x = 0, y = 0; // средняя сторона лучших направлений: так путь не ломается на 12 углов
    for (let d = 0; d < DIRS; d++) { const e = Math.exp((score[d] - top) * 4); x += e * COS[d]; y += e * SIN[d]; }
    if (Math.hypot(x, y) > 1e-6) p.want = Math.atan2(y, x);
    at += 3 * HID; let go = w[at + HID] + 1; for (let h = 0; h < HID; h++) go += w[at + h] * hid[best * HID + h];
    p.go = clamp(go, 0, 1); // ноль — замереть на месте
    at += HID + 1; let puff = w[at + HID] * own[0] + w[at + HID + 1] * own[1] + w[at + HID + 2] - 0.5; for (let h = 0; h < HID; h++) puff += w[at + h] * hid[best * HID + h];
    p.puff = puff > 0.5; // прячущийся: бросить дым
  }
  // Новорождённая сеть случайна, кроме двух инстинктов: попал под луч — бросай дым, увидел огонёк — иди к нему.
  // Сама она их не находит: пока никто дым не бросил, учиться не на чем, а замереть на месте проще, чем дойти до огонька. Дальше сеть вольна их изменить
  function newborn(rand) {
    const w = Float64Array.from({ length: SIZE }, () => gauss(rand) * 0.3);
    w.fill(0, PUFF, SKIP); w[SKIP - 2] = 5; w[SKIP - 1] = -0.5; w[SKIP + LURE] += 1.5; return w;
  }

  // ---------- Комната: высота 1, ширина asp, центр в нуле ----------
  // brain(p) — веса игрока p; after(W) — раунд окончен; crew — [прячущихся, искателей]
  function room({ asp, rand, crew, brain, rules = RULES, after }) {
    const cols = Math.max(6, Math.round(asp * ROWS)), CX = asp / cols, N = cols * ROWS, R = (a, b) => a + rand() * (b - a);
    const wall = new Uint8Array(N), open = new Float64Array(N), seen = new Float64Array(N), field = new Float64Array(N), lure = new Float64Array(N), bait = new Uint8Array(N);
    const col = (x) => clamp(Math.floor((x + asp / 2) / CX), 0, cols - 1), row = (y) => clamp(Math.floor((y + 0.5) / CELL), 0, ROWS - 1), cell = (x, y) => row(y) * cols + col(x);
    const midX = (c) => (c % cols + 0.5) * CX - asp / 2, midY = (c) => (Math.floor(c / cols) + 0.5) * CELL - 0.5;
    const W = { asp, cols, rows: ROWS, wall, tick: 0, clock: 0, round: 0, players: [], caught: 0, total: 0, last: null, gears: [], fog: [], puffs: 0, sparks: [], loot: 0, taken: [], mine: false, version: 0 };

    // Где луч входит в круг и насколько глубоко; −1 — мимо
    let into = 0; const enter = (x, y, dx, dy, c, r) => { const ox = c.x - x, oy = c.y - y, b = ox * dx + oy * dy, q = r * r - ox * ox - oy * oy + b * b; if (q <= 0) return -1; const h = Math.sqrt(q); if (b + h <= 0) return -1; const t = Math.max(0, b - h); into = b + h - t; return t; };
    // Луч: расстояние до преграды, но не больше max. visit получает пройденные клетки.
    // what: 0 — мешают только стены, 1 — ещё и шестерни, 2 — ещё и дым
    function ray(x, y, dx, dy, max, visit, what = 0) {
      if (what) for (const g of W.gears) { const t = enter(x, y, dx, dy, g, GEAR); if (t >= 0 && t < max) max = t; }
      if (what > 1) for (const f of W.fog) { const t = enter(x, y, dx, dy, f, f.r); if (t >= 0 && into > FOG.thin && t + FOG.thin < max) max = t + FOG.thin; }
      let c = Math.floor((x + asp / 2) / CX), r = Math.floor((y + 0.5) / CELL), t = 0;
      const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, ax = Math.abs(dx) > 1e-9 ? CX / Math.abs(dx) : 1e9, ay = Math.abs(dy) > 1e-9 ? CELL / Math.abs(dy) : 1e9;
      let tx = Math.abs(dx) > 1e-9 ? ((c + (dx > 0 ? 1 : 0)) * CX - asp / 2 - x) / dx : 1e9, ty = Math.abs(dy) > 1e-9 ? ((r + (dy > 0 ? 1 : 0)) * CELL - 0.5 - y) / dy : 1e9;
      while (t < max) {
        if (c < 0 || r < 0 || c >= cols || r >= ROWS || wall[r * cols + c]) return t;
        if (visit) visit(r * cols + c);
        if (tx < ty) { t = tx; tx += ax; c += sx; } else { t = ty; ty += ay; r += sy; }
      }
      return max;
    }
    const clear = (x, y, u, v, what = 2) => { const d = Math.hypot(u - x, v - y); return d < 1e-6 || ray(x, y, (u - x) / d, (v - y) / d, d, null, what) >= d; };
    W.clear = clear;

    // Насколько открыто каждое место: средняя длина взгляда по кругу. Считаем заново только после правки стен
    function survey() {
      for (let c = 0; c < N; c++) { let s = 0; if (!wall[c]) for (let d = 0; d < DIRS; d++) s += ray(midX(c), midY(c), COS[d], SIN[d], 0.5); open[c] = s / DIRS / 0.5; }
      W.version++;
    }
    function build() {
      wall.fill(0);
      const need = Math.round(N * R(0.13, 0.2)); let filled = 0;
      for (let tries = 0; tries < 400 && filled < need; tries++) {
        const flat = rand() < 0.5, l = 2 + Math.floor(rand() * 4), c0 = Math.floor(rand() * cols), r0 = Math.floor(rand() * ROWS), put = [];
        for (let i = 0; i < l; i++) { const c = c0 + (flat ? i : 0), r = r0 + (flat ? 0 : i); if (c < cols && r < ROWS && !wall[r * cols + c]) { put.push(r * cols + c); wall[r * cols + c] = 1; } }
        if (whole()) filled += put.length; else for (const c of put) wall[c] = 0; // стена отрезала кусок комнаты — убираем
      }
    }
    const stack = new Int32Array(N * 4), mark = new Uint8Array(N);
    function whole() {
      mark.fill(0); let free = 0, start = -1, top = 0, got = 0; for (let c = 0; c < N; c++) if (!wall[c]) { free++; start = c; }
      if (start < 0) return false;
      stack[top++] = start; mark[start] = 1;
      while (top) {
        const c = stack[--top], x = c % cols; got++;
        for (const n of [x > 0 ? c - 1 : -1, x < cols - 1 ? c + 1 : -1, c - cols, c + cols]) if (n >= 0 && n < N && !wall[n] && !mark[n]) { mark[n] = 1; stack[top++] = n; }
      }
      return got === free;
    }
    // Стена от зрителя. На игрока её не ставим, а нарисованная комната остаётся и на следующие раунды
    W.paint = (x, y, on) => {
      const c = cell(x, y); if (Math.abs(x) > asp / 2 || Math.abs(y) > 0.5 || !!wall[c] === on) return false;
      if (on) { for (const g of W.gears) if (Math.abs(g.x - midX(c)) < CX / 2 + GEAR && Math.abs(g.y - midY(c)) < CELL / 2 + GEAR) return false;
        for (const p of W.players) if (Math.abs(p.x - midX(c)) < CX / 2 + BODY && Math.abs(p.y - midY(c)) < CELL / 2 + BODY) return false; if (wall.reduce((a, b) => a + b, 0) > N * 0.6) return false; }
      wall[c] = on ? 1 : 0; W.mine = true; W.stale = true; return true;
    };
    W.solid = (x, y) => !!wall[cell(x, y)];

    // Шестерни ставим в проходы, где есть разгон, и подальше друг от друга
    function lay() {
      const want = Math.round(asp * 2.8); W.gears.length = 0;
      for (let tries = 0; tries < 200 && W.gears.length < want; tries++) {
        const c = Math.floor(rand() * N), flat = rand() < 0.5, x = c % cols, r = Math.floor(c / cols); if (wall[c]) continue;
        let a = 0, b = 0; if (flat) { while (x - a - 1 >= 0 && !wall[c - a - 1]) a++; while (x + b + 1 < cols && !wall[c + b + 1]) b++; } else { while (r - a - 1 >= 0 && !wall[c - (a + 1) * cols]) a++; while (r + b + 1 < ROWS && !wall[c + (b + 1) * cols]) b++; }
        if (a + b + 1 < TRACK || W.gears.some((g) => Math.hypot(g.x - midX(c), g.y - midY(c)) < 0.2)) continue;
        const way = rand() < 0.5 ? 1 : -1; W.gears.push({ x: midX(c), y: midY(c), px: midX(c), py: midY(c), dx: flat ? way : 0, dy: flat ? 0 : way, turn: 0, was: 0, stuck: 0 });
      }
    }
    // Доехала до стены или другой шестерни — поворачивает назад. Игрока не давит: ждёт, а потом тоже уезжает
    function roll() {
      for (const g of W.gears) {
        g.px = g.x; g.py = g.y; g.was = g.turn; const x = g.x + g.dx * ROLL * DT, y = g.y + g.dy * ROLL * DT, ex = x + g.dx * GEAR, ey = y + g.dy * GEAR;
        if (Math.abs(ex) > asp / 2 || Math.abs(ey) > 0.5 || wall[cell(ex, ey)] || W.gears.some((o) => o !== g && Math.hypot(o.x - x, o.y - y) < GEAR * 2.2 && (o.x - g.x) * g.dx + (o.y - g.y) * g.dy > 0)) { g.dx = -g.dx; g.dy = -g.dy; continue; }
        if (W.players.some((p) => Math.hypot(p.x - x, p.y - y) < GEAR + BODY)) { if ((g.stuck += DT) > 0.8) { g.stuck = 0; g.dx = -g.dx; g.dy = -g.dy; } continue; }
        g.stuck = 0; g.x = x; g.y = y; g.turn -= (g.dx + g.dy) * ROLL * DT / GEAR;
      }
    }
    function begin() {
      if (!W.mine) build();
      survey(); W.clock = 0; W.round++; W.caught = 0; W.total = crew[0]; seen.fill(-1e6); field.fill(1); W.players.length = 0;
      lay(); W.fog.length = 0; W.puffs = 0; W.loot = 0; W.taken.length = 0; lure.fill(0); W.sparks = Array.from({ length: Math.max(2, Math.round(asp * 3.4)) }, () => ({ x: 0, y: 0, on: false, wait: rules.fore * rand(), born: 0 }));
      const free = []; for (let c = 0; c < N; c++) if (!wall[c] && !W.gears.some((g) => Math.hypot(g.x - midX(c), g.y - midY(c)) < CELL)) free.push(c);
      const n = crew[0] + crew[1], home = free[Math.floor(rand() * free.length)], hx = midX(home), hy = midY(home);
      const near = [...free].sort((a, b) => Math.hypot(midX(a) - hx, midY(a) - hy) - Math.hypot(midX(b) - hx, midY(b) - hy)); // искатели выходят из одного места
      for (let i = 0; i < n; i++) {
        const role = i < crew[0] ? HIDER : SEEKER, c = role ? near[i - crew[0]] : free[Math.floor(rand() * free.length)], a = R(0, TAU);
        const x = midX(c), y = midY(c); W.players.push({ id: i, role, was: role, x, y, px: x, py: y, a, pa: a, want: a, go: 1, lit: 0, held: 0, wait: 0, puff: false, stun: 0, gain: 0, at: 0, mem: Array.from({ length: n }, () => ({ x: 0, y: 0, a: 0, t: -1e6 })) });
      }
    }
    const team = Array.from({ length: crew[0] + crew[1] }, () => ({ x: 0, y: 0, t: -1e6 })); // искатели перекликаются: увиденное одним знают все

    const inBeam = (s, x, y) => {
      const dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy); if (d > rules.range) return false;
      if (d > NEAR && Math.cos(s.a) * dx + Math.sin(s.a) * dy < Math.cos(rules.angle) * d) return false;
      return clear(s.x, s.y, x, y, d > NEAR ? 2 : 1); // вплотную видно и в дыму
    };
    const put = (dx, dy, what, v) => { // предмет между двумя направлениями делим между ними
      const a = (Math.atan2(dy, dx) / TAU + 1) % 1 * DIRS, i = Math.floor(a) % DIRS, f = a - Math.floor(a), k = i * SEES + what, n = (i + 1) % DIRS * SEES + what;
      eye[k] = Math.max(eye[k], v * Math.min(1, 2 - 2 * f)); eye[n] = Math.max(eye[n], v * Math.min(1, 2 * f));
    };
    const known = [];
    function look(p) {
      eye.fill(0); known.length = 0; const here = cell(p.x, p.y), fresh = (t) => Math.max(0, 1 - (W.tick - t) * DT / MEMORY); let alarm = 0;
      for (const q of W.players) {
        if (q === p) continue;
        const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
        if (q.role === p.role) { if (d < 0.3) put(dx, dy, MATE, 1 - d / 0.3); continue; }
        if (p.role === HIDER) {
          const m = p.mem[q.id]; if (d < HEAR || (d < 0.9 && clear(p.x, p.y, q.x, q.y))) { m.x = q.x; m.y = q.y; m.a = q.a; m.t = W.tick; }
          const f = fresh(m.t); if (f <= 0) continue;
          const mx = m.x - p.x, my = m.y - p.y, l = Math.hypot(mx, my), v = f * Math.max(0, 1 - l / 0.9); known.push(m); alarm = Math.max(alarm, v);
          put(mx, my, SEE, v); put(mx, my, KNOW, v * Math.max(0, -(Math.cos(m.a) * mx + Math.sin(m.a) * my) / (l + 1e-6)));
        } else {
          const m = team[q.id], f = fresh(m.t); if (f <= 0) continue;
          const mx = m.x - p.x, my = m.y - p.y, v = f * (1 - 0.6 * Math.min(1, Math.hypot(mx, my))); put(mx, my, m.t >= W.tick - 2 ? SEE : KNOW, v); alarm = Math.max(alarm, v);
        }
      }
      for (let d = 0; d < DIRS; d++) {
        const k = d * SEES, far = ray(p.x, p.y, COS[d], SIN[d], 0.25, null, 1), s = Math.min(far * 0.9, 2 * CELL), x = p.x + COS[d] * s, y = p.y + SIN[d] * s, c = cell(x, y);
        eye[k + WALL] = 1 - clamp((far - BODY) / 0.23, 0, 1); eye[k + OPEN] = clamp((open[c] - open[here]) * 3, -1, 1); eye[k + HEAD] = Math.max(0, Math.cos(p.a) * COS[d] + Math.sin(p.a) * SIN[d]);
        { const n = cell(p.x + COS[d] * Math.min(far * 0.9, CELL), p.y + SIN[d] * Math.min(far * 0.9, CELL)); eye[k + LURE] = far < CELL * 0.6 ? 0 : clamp((lure[n] - lure[here]) * 9, -1, 1); }
        if (p.role === HIDER) { if (known.length) { let safe = 1; for (const m of known) if (clear(m.x, m.y, x, y)) { safe = 0; break; } eye[k + WAY] = safe; } }
        else { const n = cell(p.x + COS[d] * Math.min(far * 0.9, CELL), p.y + SIN[d] * Math.min(far * 0.9, CELL)); eye[k + WAY] = far < CELL * 0.6 ? -0.5 : clamp((field[n] - field[here]) * 7, -1, 1); }
      }
      let hidden = 0; if (p.role === HIDER && known.length) { hidden = 1; for (const m of known) if (clear(m.x, m.y, p.x, p.y)) { hidden = 0; break; } }
      own[0] = alarm; own[1] = p.role === HIDER ? p.held : open[here]; own[2] = p.role === HIDER ? hidden : 0; own[3] = 1; own[4] = p.role === HIDER ? (p.wait <= 0 && rules.smoke > 0.5 ? 1 : 0) : 0;
    }
    // Куда идти искать: значение давно не осмотренных мест растекается по проходам и огибает стены
    function spread() {
      const back = W.tick & 2;
      for (let i = 0; i < N; i++) {
        const c = back ? N - 1 - i : i; if (wall[c]) { field[c] = 0; continue; }
        const x = c % cols; let v = 0;
        if (x > 0) v = field[c - 1]; if (x < cols - 1 && field[c + 1] > v) v = field[c + 1]; if (c >= cols && field[c - cols] > v) v = field[c - cols]; if (c < N - cols && field[c + cols] > v) v = field[c + cols];
        field[c] = Math.max(Math.min(1, (W.tick - seen[c]) * DT / 12), v * 0.92);
      }
    }
    // Дорога к ближайшему огоньку в обход стен, тем же способом
    function beckon() {
      const back = W.tick & 2; bait.fill(0); for (const f of W.sparks) if (f.on) bait[cell(f.x, f.y)] = 1;
      for (let i = 0; i < N; i++) {
        const c = back ? N - 1 - i : i; if (wall[c]) { lure[c] = 0; continue; }
        const x = c % cols; let v = 0;
        if (x > 0) v = lure[c - 1]; if (x < cols - 1 && lure[c + 1] > v) v = lure[c + 1]; if (c >= cols && lure[c - cols] > v) v = lure[c - cols]; if (c < N - cols && lure[c + cols] > v) v = lure[c + cols];
        lure[c] = bait[c] ? 1 : v * 0.9;
      }
    }
    // Новый огонёк загорается подальше от прячущихся: иначе его брали бы, не сходя с места
    function kindle(f) {
      let far = -1; for (let k = 0; k < 8; k++) {
        const c = Math.floor(rand() * N); if (wall[c]) continue;
        let d = 1; for (const p of W.players) if (!p.role) d = Math.min(d, Math.hypot(p.x - midX(c), p.y - midY(c))); for (const o of W.sparks) if (o !== f && o.on) d = Math.min(d, Math.hypot(o.x - midX(c), o.y - midY(c)));
        if (d > far) { far = d; f.x = midX(c); f.y = midY(c); }
      }
      f.on = far > 0; f.wait = SPARK.wait; f.born = W.tick;
    }
    function gather() {
      while (W.taken.length && W.tick - W.taken[0].tick > 14) W.taken.shift();
      for (const f of W.sparks) {
        if (f.on && wall[cell(f.x, f.y)]) f.on = false; // зритель поставил сюда стену
        if (!f.on) { if ((f.wait -= DT) <= 0) kindle(f); continue; }
        for (const p of W.players) if (!p.role && Math.hypot(p.x - f.x, p.y - f.y) < SPARK.reach) { f.on = false; f.wait = SPARK.wait; p.gain += SPARK.worth; p.wait = 0; W.loot++; W.taken.push({ x: f.x, y: f.y, id: p.id, tick: W.tick }); break; }
      }
      if ((W.tick & 1) === 0) beckon();
    }
    const watch = (c) => { seen[c] = W.tick; };
    const free = (x, y) => Math.abs(x) < asp / 2 - BODY && Math.abs(y) < 0.5 - BODY && !wall[cell(x - BODY, y - BODY)] && !wall[cell(x + BODY, y - BODY)] && !wall[cell(x - BODY, y + BODY)] && !wall[cell(x + BODY, y + BODY)] && !W.gears.some((g) => Math.hypot(g.x - x, g.y - y) < GEAR + BODY);

    W.step = () => {
      W.tick++; W.clock += DT; if (W.stale) { W.stale = false; survey(); }
      const hunt = W.clock > rules.fore, P = W.players; W.hunt = hunt; roll(); gather();
      for (let i = W.fog.length - 1; i >= 0; i--) { const f = W.fog[i], t = (W.tick - f.tick) * DT; if (t > FOG.time) W.fog.splice(i, 1); else f.r = FOG.size * Math.min(1, t / 0.35) * Math.min(1, (FOG.time - t) / 0.5); }
      if ((W.tick & 1) === 0 && hunt) { for (const s of P) if (s.role && s.stun <= 0) for (let i = -4; i <= 4; i++) { const a = s.a + i / 4 * rules.angle; ray(s.x, s.y, Math.cos(a), Math.sin(a), rules.range, watch, 2); } spread(); }
      for (const p of P) {
        p.px = p.x; p.py = p.y; p.pa = p.a; p.wait -= DT; if (p.stun > 0) { p.stun -= DT; continue; }
        if (p.role && !hunt) continue;
        if ((W.tick + p.id) % 2 === 0) { look(p); if (!(W.pilot && W.pilot(p, eye, own))) think(brain(p), p);
          if (!p.role && p.puff && hunt && p.wait <= 0 && rules.smoke > 0.5) { p.wait = FOG.wait; W.puffs++; W.fog.push({ x: p.x, y: p.y, r: 0, tick: W.tick }); } p.puff = false; }
        const turn = Math.atan2(Math.sin(p.want - p.a), Math.cos(p.want - p.a)); p.a += clamp(turn, -TURN[p.role] * DT, TURN[p.role] * DT);
        const v = SPEED[p.role] * p.go * DT * Math.max(0.15, Math.cos(p.want - p.a)), x = p.x + Math.cos(p.a) * v, y = p.y + Math.sin(p.a) * v;
        if (free(x, p.y)) p.x = x; if (free(p.x, y)) p.y = y;
      }
      // Свои слегка расталкиваются, чтобы не сливались в одно пятно
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        const a = P[i], b = P[j]; if (a.role !== b.role || (a.role && !hunt)) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); if (d >= BODY * 2) continue;
        const k = (BODY * 2 - d) * 0.3, ux = d > 1e-6 ? dx / d : 1, uy = d > 1e-6 ? dy / d : 0;
        for (const [p, m] of [[a, -k], [b, k]]) { if (free(p.x + ux * m, p.y)) p.x += ux * m; if (free(p.x, p.y + uy * m)) p.y += uy * m; }
      }
      if (hunt) for (const h of P) {
        if (h.role) continue;
        let n = 0; for (const s of P) { s.on = s.role && s.stun <= 0 && inBeam(s, h.x, h.y); if (s.on) n++; }
        h.lit = n; h.held = clamp(h.held + (n ? DT / rules.hold : -DT / 2), 0, 1); h.gain += n ? 0 : 0.5; // просто сидеть в тени выгодно, но огоньки дороже
        if (!n) continue;
        const m = team[h.id]; m.x = h.x; m.y = h.y; m.t = W.tick; const got = h.held >= 1;
        for (const s of P) if (s.on) s.gain += (1 + (got ? 60 : 0)) / n;
        if (got) { h.role = SEEKER; h.stun = STUN; h.lit = 0; h.at = W.tick; W.caught++; }
      }
      if (W.clock >= rules.fore + rules.search || W.caught === W.total) {
        W.left = (W.left || 0) + DT; // короткая пауза, чтобы увидеть, чем кончилось
        if (W.left > (after ? 0 : 1.5)) { W.left = 0; W.last = { caught: W.caught, total: W.total }; if (after) after(W); for (const m of team) m.t = -1e6; begin(); }
      }
    };
    begin();
    return W;
  }

  // ---------- Обучение: эволюционная стратегия, как в агарио ----------
  const NOISE = 0.12;
  const noises = (rand, pairs) => Array.from({ length: pairs }, () => Float64Array.from({ length: SIZE }, () => gauss(rand)));
  function improve(L, eps, gain, rate) { // gain[2k] и gain[2k + 1] — успех k-й пары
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

  // Школа — невидимая комната, где обе команды учатся друг против друга: у каждого игрока своя слегка изменённая сеть.
  // work() считает один такт; true — обе общие сети только что стали новыми
  function school({ minds, rand, rates, rules, pairs = [8, 4] }) {
    const L = minds.map(student); let eps, copies, fresh = false;
    const vary = () => { eps = pairs.map((n) => noises(rand, n)); copies = eps.map((list, r) => list.flatMap((e) => [mutant(L[r].w, e, 1), mutant(L[r].w, e, -1)])); };
    vary();
    const W = room({ asp: 1.78, rand, crew: pairs.map((n) => n * 2), rules,
      brain: (p) => (p.role !== p.was ? L[1].w : copies[p.role][p.role ? p.id - pairs[0] * 2 : p.id]), // пойманный ищет общей сетью: его оценка уже закрыта
      after(W) { for (const r of [0, 1]) improve(L[r], eps[r], W.players.filter((p) => p.was === r).map((p) => p.gain), rates[r]); vary(); fresh = true; } });
    return { get w() { return L.map((l) => l.w); }, get age() { return L[0].age; }, work() { fresh = false; W.step(); return fresh; } };
  }

  window.HIDE = { RULES, FOG, GEAR, SPARK, DT, ROWS, BODY, SIZE, DIRS, SEES, HIDER, SEEKER, STUN, random, newborn, room, noises, mutant, student, improve, school };
})();
