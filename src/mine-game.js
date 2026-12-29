// «Штольня»: столкновение десяти бойцов. Карта, правила, сеть и обучение. Без рисования и без браузера:
// этот же файл запускает tools/mine/train.mjs, поэтому сети учатся ровно в той игре, которую видит зритель.
(function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const N = 60, DT = 1 / 20, BODY = 0.42; // сторона карты в клетках; игра считается 20 раз в секунду; радиус бойца. Все длины — в клетках, y растёт вниз
  const EMPTY = 0, WALL = 1, BUSH = 2, WATER = 3, BARREL = 4, CRATE = 5;

  // # стена, " куст, ~ вода, o бочка, X ящик с кубом силы
  const MAP = `
#######..##################..#######..######################
#######..##################..#######..######################
#######..########.......###..#######..#############.......##
#######..###............###..#######..#############.......##
#######..###.......XXX..###..#######..#############.......##
#######..###""###............##...##.................XX...##
#######""###""###............##...##..................X...##
#######""###..###.......###...........######..#####.......##
#######.................###...........######..###.........##
#####...................###...X"".X...######""###.........##
#####.........########........""".....######""###...##..####
#######...X...########..........................#...##..####
#######.......########..###.....................#...##..####
####..........""".......###..##""####..#####........##""####
####..........""".......###""##""####""#####.......###""####
####..####..#####.....#####""##..####""#####.......""...####
####........#####..X...................#####..X....""...####
####........#####......................#####......####..####
####..####.............###""#####.................####..####
####""####..............##""#####..X..............####..####
####""####..#####..##...##..#####......####..###..""....####
####..####""#####..##..###.............####..###..""....####
####..####""#####..##..###.......""..""####""###..####..####
####..####..#####..##""#XX""#####""##""####""###..####..####
...................##""#"""""oo"""""#""####..###..####..####
...................##""#""""""""""""#""#....................
########........#####""#""""""""""""#""#....................
########..........""""""""""""""""""""""..######..###..#####
########...X......""""""""""""""""""""""..######..###..#####
########........###""###o""""~~~""""###...........###""#####
########........###""###o""""~~~""""X##...........###""#####
#####...........###""""""""""~~~""""X##...X#####..###..#####
#####...........###"""""""""""""""o###....#####.......""""##
#####.....##..#####""###""""""""""o###....#####.......""""##
########..##..#####..###""""""""""""""""".######......""""##
########..##..#####..##X""""""oo"""""""""....""".......#####
########""##.........##X""""""##XX######.....""".......#####
########""##.........#######""##########..######.......#####
########""####..###..#######""##########..######.......#####
................###...........###...........................
................###...........###...........................
#####..##...X...#####..#####.........X....###..####..#######
#####..##.......#####..#####..............###..####""#######
#####..##.......####X..#####""###.........###""####""#######
##..#..##.......####"""#####""#####..########""####..#######
##..#..#######..####"""#####..#####..########..####......###
#......#######..#####...........###""##..................###
#......#######..#####...........###""##..............##..###
#..##""#######............X................X...########..###
#..##""#######.................................########..###
#..##..#######""#..##...........#..####...................##
#.............""#..##...........#..####..................X##
#.............""#..##..###..#####........####..###..###.XX##
#XXX####..#######......###..#####........####..###..###..###
########..#######......###..."""...####...""...###..###..###
########.....""....##.."""..."""...####...""...###..""...###
########.....""....##.."""..###########..####..###..""...###
########..################..###########..####.......########
########..################..###########..####.......########
########..################..###########..###################`.trim().split('\n').map((r) => r.trim());
  const SPAWNS = [[8.5, 2.5], [28.5, 2.5], [37.5, 2.5], [58.5, 26.5], [58.5, 40.5], [39.5, 57.5], [26.5, 57.5], [8.5, 57.5], [1.5, 39.5], [1.5, 24.5]]; // по кругу

  // Бойцы: здоровье, урон дробинки, дальность, перезарядка патрона, сколько попаданий копят супер
  const SHELLY = 0, BULL = 1, KINDS = [
    { name: 'Шелли', hp: 3700, pellets: 5, hurt: 300, range: 7.7, spread: 0.52, reload: 1.5, charge: 10, super: 7.7 },
    { name: 'Булл', hp: 5000, pellets: 5, hurt: 400, range: 5.3, spread: 0.52, reload: 1.6, charge: 12, super: 9 },
  ];
  const SPEED = 2.6, SHOT = 12, AMMO = 3, PAUSE = 0.5, CALM = 3, HEAL = 0.13; // скорость бойца и дробинки, патронов, пауза между выстрелами, через сколько секунд без боя лечится и какую долю в секунду
  const SUPER = { pellets: 9, hurt: 320, spread: 0.62, push: 9, slow: 2.5, dash: 12, ram: 800 }; // супер-залп Шелли (отбрасывает и на slow секунд вдвое замедляет) и таран Булла
  const POWER = 0.1, BOX = 6000, SIGHT = 11, NEAR = 2.2, SHOWN = 0.8, MEMORY = 3; // прибавка от куба, прочность ящика; как далеко видно, с какого расстояния видно в кусте, сколько секунд куст не прячет стрелявшего, сколько помнится враг
  const GAS = { start: 18, every: 1.8, hurt: 1000 }; // дым: когда пойдёт, секунд на клетку, урон в секунду

  // Свой генератор: у матча, обучения и сетей отдельные ряды чисел
  function random(a) {
    return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(TAU * rand());

  // ---------- Сеть ----------
  // «Ноги»: кольцо из 16 направлений, веса общие для всех, как в агарио и прятках. Выбирают, куда идти.
  // «Руки»: одна маленькая сеть смотрит на каждую цель по отдельности и решает, стрелять ли, тратить ли супер и насколько целиться на опережение.
  const DIRS = 16, SEES = 12, OWN = 12, HID = 12, IN = 4 * SEES + OWN, RING = DIRS + 2; // нейрон видит своё направление, двух соседей и противоположное
  const OUT = HID * IN, STOP = OUT + 3 * HID, SKIP = STOP + HID + 1, HANDS = SKIP + SEES, AIMS = 12, GRIP = 8, WISH = HANDS + GRIP * AIMS, SIZE = WISH + 3 * (GRIP + AIMS);
  const COS = Array.from({ length: DIRS }, (_, i) => Math.cos(i / DIRS * TAU)), SIN = Array.from({ length: DIRS }, (_, i) => Math.sin(i / DIRS * TAU));
  // Стена, враг, его выстрел достанет, я сильнее, дорога к врагу, куст, дым, дорога к кубам, дорога из дыма, прежний курс, сближаться ли до своей дальности, укрытие от врага
  const eWALL = 0, eSEE = 1, eTHREAT = 2, eEDGE = 3, eHUNT = 4, eBUSH = 5, eGAS = 6, eLOOT = 7, eSAFE = 8, eHEAD = 9, eGAP = 10, eCOVER = 11;
  const eye = new Float64Array(DIRS * SEES), own = new Float64Array(OWN), hid = new Float64Array(DIRS * HID), score = new Float64Array(DIRS), aim = new Float64Array(AIMS), grip = new Float64Array(GRIP), ring = new Float64Array(SEES * RING), line = new Float64Array(DIRS), alive = new Int32Array(SEES), wish = [0, 0, 0];

  function walk(w, p) {
    // Считаем по столбцам и пропускаем те, где сплошные нули: пока рядом нет врага, пуста половина входов. Это самое частое место всей игры
    let live = 0;
    for (let k = 0; k < SEES; k++) { let any = 0; for (let d = 0; d < DIRS; d++) any += Math.abs(ring[live * RING + d + 1] = eye[d * SEES + k]); if (!any) continue; const o = live * RING; ring[o] = ring[o + DIRS]; ring[o + DIRS + 1] = ring[o + 1]; alive[live++] = k; }
    for (let h = 0, at = 0; h < HID; h++, at += IN) {
      let base = 0; for (let k = 0; k < OWN; k++) base += w[at + 4 * SEES + k] * own[k];
      line.fill(base);
      for (let i = 0; i < live; i++) {
        const k = at + alive[i], o = i * RING + 1, a = w[k], b = w[k + SEES], c = w[k + 2 * SEES], e = w[k + 3 * SEES];
        for (let d = 0; d < DIRS; d++) line[d] += a * ring[o + d] + b * ring[o + d + 1] + c * ring[o + d - 1] + e * ring[o + (d + DIRS / 2 & DIRS - 1)];
      }
      for (let d = 0; d < DIRS; d++) hid[d * HID + h] = Math.tanh(line[d]);
    }
    let top = -1e9, best = 0;
    for (let d = 0; d < DIRS; d++) {
      const a = d * HID, b = (d + 1) % DIRS * HID, c = (d + DIRS - 1) % DIRS * HID; let v = 0;
      for (let h = 0; h < HID; h++) v += w[OUT + h] * hid[a + h] + w[OUT + HID + h] * hid[b + h] + w[OUT + 2 * HID + h] * hid[c + h];
      for (let k = 0; k < SEES; k++) v += w[SKIP + k] * eye[d * SEES + k];
      score[d] = v; if (v > top) { top = v; best = d; }
    }
    let x = 0, y = 0;
    for (let d = 0; d < DIRS; d++) { const e = Math.exp((score[d] - top) * 5); x += e * COS[d]; y += e * SIN[d]; }
    if (Math.hypot(x, y) > 1e-6) p.want = Math.atan2(y, x);
    let go = w[STOP + HID] + 1; for (let h = 0; h < HID; h++) go += w[STOP + h] * hid[best * HID + h];
    p.go = go > 0.5 ? 1 : 0; // ноль — замереть, например в кусте
    p.wishes = p.wishes || new Float32Array(DIRS); for (let d = 0; d < DIRS; d++) p.wishes[d] = Math.exp((score[d] - top) * 2);
  }
  function judge(w) {
    for (let h = 0, at = HANDS; h < GRIP; h++, at += AIMS) { let v = 0; for (let k = 0; k < AIMS; k++) v += w[at + k] * aim[k]; grip[h] = Math.tanh(v); }
    for (let o = 0, at = WISH; o < 3; o++, at += GRIP + AIMS) { let v = 0; for (let h = 0; h < GRIP; h++) v += w[at + h] * grip[h]; for (let k = 0; k < AIMS; k++) v += w[at + GRIP + k] * aim[k]; wish[o] = v; }
  }
  // Новорождённая сеть случайна, но со слабыми инстинктами: тянет к кубам и прочь из дыма, рука сама стреляет, когда цель близко.
  // Без них первые поколения стоят у стен и гибнут в дыму, и учиться не на чем. Дальше сеть вольна всё изменить
  function newborn(rand) {
    const w = Float64Array.from({ length: SIZE }, () => gauss(rand) * 0.25);
    w.fill(0, STOP, SKIP); w[SKIP + eLOOT] += 0.5; w[SKIP + eSAFE] += 0.7; w[WISH + GRIP + 1] += 0.6; w[WISH + GRIP + 2] += 0.3; w[WISH + GRIP + AIMS + GRIP + 1] += 0.3; return w;
  }

  // ---------- Матч ----------
  // brain(p) — веса бойца p; kinds — кто на каком месте; after(W) — матч окончен (для обучения); gas — во сколько раз быстрее идёт дым
  function match({ rand, brain, kinds, after, rules = {} }) {
    const C = N * N, cell = new Uint8Array(C), box = new Float64Array(C), loot = new Int16Array(C), safe = new Int16Array(C), queue = new Int32Array(C);
    const W = { cell, box, tick: 0, clock: 0, round: 0, players: [], shots: [], cubes: [], alive: 0, gas: 0, fx: [], version: 0, feed: [], over: 0, winner: null, last: null };
    const at = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? -1 : Math.floor(y) * N + Math.floor(x));
    const solid = (c) => c < 0 || cell[c] === WALL || cell[c] >= BARREL, shut = (c) => solid(c) || cell[c] === WATER; // пуля над водой пролетит, боец не пройдёт
    const depth = (x, y) => Math.min(x, y, N - x, N - y), gassed = (x, y, more = 0) => depth(x, y) < W.gas + more;
    W.gassed = gassed; W.solid = solid; W.at = at;
    const fx = (kind, x, y, a = 0, hue = 0) => { if (!after) W.fx.push({ kind, x, y, a, hue, tick: W.tick }); };

    // Луч по клеткам: сколько до преграды, но не больше max
    function ray(x, y, dx, dy, max, water) {
      let c = Math.floor(x), r = Math.floor(y), t = 0;
      const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, ax = Math.abs(dx) > 1e-9 ? 1 / Math.abs(dx) : 1e9, ay = Math.abs(dy) > 1e-9 ? 1 / Math.abs(dy) : 1e9;
      let tx = Math.abs(dx) > 1e-9 ? (c + (dx > 0 ? 1 : 0) - x) / dx : 1e9, ty = Math.abs(dy) > 1e-9 ? (r + (dy > 0 ? 1 : 0) - y) / dy : 1e9;
      while (t < max) {
        if (c < 0 || r < 0 || c >= N || r >= N) return t; const k = cell[r * N + c]; if (k === WALL || k >= BARREL || (water && k === WATER)) return t;
        if (tx < ty) { t = tx; tx += ax; c += sx; } else { t = ty; ty += ay; r += sy; }
      }
      return max;
    }
    const clear = (x, y, u, v) => { const d = Math.hypot(u - x, v - y); return d < 1e-6 || ray(x, y, (u - x) / d, (v - y) / d, d) >= d; };

    // Длина пути до ближайшей цели в обход стен. seeds — клетки цели, late — клетки, которые «дальше» на three шагов
    const FAR = 999;
    function flood(out, seeds, n, limit, late, wait) {
      out.fill(FAR); let head = 0, tail = 0, added = !late || !late.length; for (let i = 0; i < n; i++) if (out[seeds[i]] === FAR) { out[seeds[i]] = 0; queue[tail++] = seeds[i]; }
      if (!tail && !added) { added = true; for (const c of late) { out[c] = wait; queue[tail++] = c; } }
      while (head < tail) {
        const c = queue[head++], d = out[c] + 1, x = c % N;
        if (!added && d > wait) { added = true; for (const e of late) if (out[e] > wait) { out[e] = wait; queue[tail++] = e; } }
        if (d > limit) continue;
        if (x > 0 && out[c - 1] > d && !shut(c - 1)) { out[c - 1] = d; queue[tail++] = c - 1; } if (x < N - 1 && out[c + 1] > d && !shut(c + 1)) { out[c + 1] = d; queue[tail++] = c + 1; }
        if (c >= N && out[c - N] > d && !shut(c - N)) { out[c - N] = d; queue[tail++] = c - N; } if (c < C - N && out[c + N] > d && !shut(c + N)) { out[c + N] = d; queue[tail++] = c + N; }
        if (tail > C - 4) break;
      }
      if (!added) for (const e of late) if (out[e] > wait) out[e] = wait;
    }
    const seeds = [];
    function survey() {
      seeds.length = 0; for (const q of W.cubes) if (!gassed(q.x, q.y, 1)) seeds.push(at(q.x, q.y));
      const far = []; for (let c = 0; c < C; c++) if (cell[c] === CRATE && !gassed(c % N + 0.5, Math.floor(c / N) + 0.5, 1)) far.push(c);
      flood(loot, seeds, seeds.length, FAR - 1, far, 4);
      const mark = Math.floor(W.gas) + W.version * 100; if (mark === W.safeMark) return; W.safeMark = mark; // путь из дыма меняется, только когда сдвинулся дым или стены
      seeds.length = 0; const want = Math.min(Math.floor(W.gas) + 8, 26); for (let c = 0; c < C; c++) if (!shut(c) && depth(c % N + 0.5, Math.floor(c / N) + 0.5) >= want) seeds.push(c);
      flood(safe, seeds, seeds.length, FAR - 1);
    }

    function begin() {
      for (let c = 0; c < C; c++) { const k = MAP[Math.floor(c / N)][c % N]; cell[c] = k === '#' ? WALL : k === '"' ? BUSH : k === '~' ? WATER : k === 'o' ? BARREL : k === 'X' ? CRATE : EMPTY; box[c] = k === 'X' ? BOX : 0; }
      W.version++; W.clock = W.gas = W.over = 0; W.round++; W.winner = null; W.shots.length = W.cubes.length = W.feed.length = 0; W.fx.length = 0;
      const seats = SPAWNS.map((_, i) => i); for (let i = seats.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [seats[i], seats[j]] = [seats[j], seats[i]]; }
      W.players = kinds.map((kind, i) => { const [x, y] = SPAWNS[seats[i]], a = Math.atan2(N / 2 - y, N / 2 - x), K = KINDS[kind];
        return { id: i, kind, K, x, y, px: x, py: y, a, pa: a, want: a, go: 0, hp: K.hp, max: K.hp, ammo: AMMO, super: 0, cubes: 0, next: 0, calm: 9, shown: -9, kx: 0, ky: 0, slow: 0, dash: 0, da: 0, rammed: 0, dead: false, place: 0, kills: 0, dealt: 0, broke: 0, hurtAt: -99, focus: null, trail: new Int16Array(C), trailTick: -99, mem: kinds.map(() => ({ x: 0, y: 0, t: -1e6, on: false })) }; });
      W.alive = W.players.length; W.safeMark = -1; survey();
    }
    const power = (p) => 1 + POWER * p.cubes, inBush = (p) => { const c = at(p.x, p.y); return c >= 0 && cell[c] === BUSH; };
    W.inBush = inBush; W.power = power;

    function drop(x, y, n) { for (let i = 0; i < n; i++) { let X = x, Y = y; for (let k = 0; k < 6 && n > 1; k++) { const a = rand() * TAU, r = 0.4 + rand() * 0.8; if (!shut(at(x + r * Math.cos(a), y + r * Math.sin(a)))) { X = x + r * Math.cos(a); Y = y + r * Math.sin(a); break; } } W.cubes.push({ x: X, y: Y, fx: x, fy: y, tick: W.tick }); } }
    function harm(q, n, by) {
      if (q.dead) return; const real = Math.min(n, q.hp); q.hp -= n; q.calm = 0; q.hurtAt = W.tick; if (by) by.dealt += real;
      if (q.hp > 0) return;
      q.dead = true; q.place = W.alive--; if (by) by.kills++; W.feed.push({ who: q.kind, by: by ? by.kind : -1, tick: W.tick }); fx('death', q.x, q.y, 0, q.kind); drop(q.x, q.y, Math.max(1, Math.ceil(q.cubes / 2)));
    }
    function crack(c, n, by) { box[c] -= n; fx('chip', c % N + 0.5, Math.floor(c / N) + 0.5); if (box[c] <= 0) { cell[c] = EMPTY; W.version++; drop(c % N + 0.5, Math.floor(c / N) + 0.5, 1); fx('burst', c % N + 0.5, Math.floor(c / N) + 0.5, 0, 1); if (by) by.broke++; } }
    function smash(c) { if (c < 0 || cell[c] === EMPTY || cell[c] === WATER || cell[c] === CRATE) return; fx('burst', c % N + 0.5, Math.floor(c / N) + 0.5, 0, cell[c] === BUSH ? 2 : 0); cell[c] = EMPTY; W.version++; }

    function shoot(p, a, big) {
      const S = big ? SUPER : p.K; p.shown = W.clock; p.calm = 0; p.a = a; p.next = PAUSE; fx(big ? 'boom' : 'flash', p.x + 0.6 * Math.cos(a), p.y + 0.6 * Math.sin(a), a, p.kind);
      for (let i = 0; i < S.pellets; i++) { const b = a + (i / (S.pellets - 1) - 0.5) * S.spread; W.shots.push({ x: p.x, y: p.y, px: p.x, py: p.y, dx: Math.cos(b), dy: Math.sin(b), left: big ? p.K.super : p.K.range, hurt: S.hurt * power(p), by: p, big, hit: 0 }); }
    }
    function useSuper(p, a) {
      p.super = 0; if (p.kind === SHELLY) return shoot(p, a, true);
      p.dash = p.K.super; p.da = p.a = a; p.rammed = 0; p.calm = 0; p.shown = W.clock; fx('boom', p.x, p.y, a, p.kind);
    }

    // ---------- Что боец знает и как решает ----------
    const put = (dx, dy, what, v) => { // предмет между двумя направлениями делим между ними
      const a = (Math.atan2(dy, dx) / TAU + 1) % 1 * DIRS, i = Math.floor(a) % DIRS, f = a - Math.floor(a), k = i * SEES + what, n = (i + 1) % DIRS * SEES + what, u = v * Math.min(1, 2 - 2 * f), z = v * Math.min(1, 2 * f);
      if (Math.abs(u) > Math.abs(eye[k])) eye[k] = u; if (Math.abs(z) > Math.abs(eye[n])) eye[n] = z;
    };
    const might = (p) => p.hp * power(p) * (p.K.hurt / 300) * (0.6 + 0.4 * p.ammo / AMMO);
    const slope = (F, here, c, k) => (F[here] >= FAR || F[c] >= FAR ? 0 : clamp((F[here] - F[c]) * k, -1, 1));
    function think(p) {
      const w = brain(p), here = at(p.x, p.y), bushy = cell[here] === BUSH; eye.fill(0);
      let near = null, best = 1e9, threat = 0;
      for (const q of W.players) {
        if (q === p) continue; const m = p.mem[q.id]; if (q.dead) { m.t = -1e6; m.on = false; continue; }
        const d = Math.hypot(q.x - p.x, q.y - p.y); m.on = d < SIGHT && (d < NEAR || !inBush(q) || W.clock - q.shown < SHOWN || W.tick - q.hurtAt < 12);
        if (m.on) { m.x = q.x; m.y = q.y; m.t = W.clock; } if (W.clock - m.t > MEMORY) continue;
        const dx = m.x - p.x, dy = m.y - p.y, l = Math.hypot(dx, dy) + 1e-6, open = clear(p.x, p.y, m.x, m.y), v = 1 - Math.min(1, l / SIGHT), t = clamp((q.K.range + 1.5 - l) / 2, 0, 1) * (open ? 1 : 0.4), mine = might(p), his = might(q), edge = (mine - his) / (mine + his);
        put(dx, dy, eSEE, v); put(dx, dy, eTHREAT, t); put(dx, dy, eEDGE, clamp(edge * 2, -1, 1) * (0.3 + 0.7 * v)); threat = Math.max(threat, t);
        if (l < best) { best = l; near = q; m.edge = edge; m.open = open; }
      }
      p.focus = near; const m = near && p.mem[near.id];
      if (near && W.tick - p.trailTick > 6) { p.trailTick = W.tick; seeds[0] = at(m.x, m.y); flood(p.trail, seeds, 1, 18); }
      if (near) put(m.x - p.x, m.y - p.y, eGAP, clamp((best - p.K.range * 0.8) / 3, -1, 1));
      const lootNear = loot[here] >= FAR ? 0 : Math.max(0, 1 - loot[here] / 25);
      for (let d = 0; d < DIRS; d++) {
        const k = d * SEES, far = ray(p.x, p.y, COS[d], SIN[d], 3, true), s = Math.min(1.5, far * 0.95), c = at(p.x + COS[d] * s, p.y + SIN[d] * s), stuck = far < 0.7; // шаг, на который хватает места
        eye[k + eWALL] = 1 - clamp((far - BODY) / 2.5, 0, 1); eye[k + eBUSH] = !stuck && cell[c] === BUSH ? 1 : 0; eye[k + eGAS] = gassed(p.x + COS[d] * 2.5, p.y + SIN[d] * 2.5, 1) ? 1 : 0;
        eye[k + eHEAD] = Math.cos(p.want) * COS[d] + Math.sin(p.want) * SIN[d];
        eye[k + eLOOT] = slope(loot, here, c, 0.6) * (0.4 + 0.6 * lootNear); eye[k + eSAFE] = slope(safe, here, c, 0.6);
        if (near) { eye[k + eHUNT] = slope(p.trail, here, c, 0.6); eye[k + eCOVER] = !stuck && !clear(m.x, m.y, p.x + COS[d] * s, p.y + SIN[d] * s) ? 1 : 0; }
      }
      own[0] = p.hp / p.max; own[1] = p.ammo / AMMO; own[2] = p.super >= 1 ? 1 : 0; own[3] = gassed(p.x, p.y, 1.5) ? 1 : 0; own[4] = threat; own[5] = near ? m.edge * 2 : 0; own[6] = near ? 1 - best / SIGHT : 0;
      own[7] = bushy ? 1 : 0; own[8] = Math.min(1, p.cubes / 8); own[9] = lootNear; own[10] = W.alive / 10; own[11] = 1;
      walk(w, p);

      // Руки: каждая видимая цель, ящики рядом и «просто вперёд» — на случай, если супером удобнее прорваться или сбежать
      if (p.dash > 0) return;
      let fire = 0, fireA = 0, big = 0, bigA = 0, lead = 0;
      const weigh = (x, y, d, crate, ahead, open, hp, vx, vy, fresh) => {
        aim[0] = 1; aim[1] = ahead ? 0 : clamp((p.K.range - d) / 2, -1, 1); aim[2] = open ? 1 : -1; aim[3] = crate ? 1 : 0; aim[4] = ahead ? 1 : 0; aim[5] = hp; aim[6] = p.hp / p.max; aim[7] = p.ammo / AMMO; aim[8] = threat; aim[9] = clamp((p.K.super - d) / 3, -1, 1); aim[10] = fresh ? 0 : 1; aim[11] = clamp((vx * (x - p.x) + vy * (y - p.y)) / (d * SPEED + 1e-6), -1, 1);
        judge(w); const k = clamp(0.5 + wish[2], 0, 1.5) * d / SHOT, a = Math.atan2(y + vy * k - p.y, x + vx * k - p.x);
        if (!ahead && wish[0] > fire) { fire = wish[0]; fireA = a; lead = k; } if (!crate && wish[1] > big) { big = wish[1]; bigA = a; }
      };
      for (const q of W.players) { const e = p.mem[q.id]; if (q === p || q.dead || W.clock - e.t > 1.2) continue; const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < 10.5) weigh(e.x, e.y, d, false, false, clear(p.x, p.y, e.x, e.y), Math.min(2, q.hp / (p.K.hurt * power(p) * p.K.pellets) / 3), e.on ? (q.x - q.px) / DT : 0, e.on ? (q.y - q.py) / DT : 0, e.on); }
      const R = Math.ceil(p.K.range), cx = Math.floor(p.x), cy = Math.floor(p.y); let crate = -1, cd = p.K.range + 0.4;
      for (let y = Math.max(0, cy - R); y <= Math.min(N - 1, cy + R); y++) for (let x = Math.max(0, cx - R); x <= Math.min(N - 1, cx + R); x++) if (cell[y * N + x] === CRATE) { const d = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y); if (d < cd && ray(p.x, p.y, (x + 0.5 - p.x) / d, (y + 0.5 - p.y) / d, d) >= d - 0.75) { cd = d; crate = y * N + x; } }
      if (crate >= 0) weigh(crate % N + 0.5, Math.floor(crate / N) + 0.5, cd, true, false, true, box[crate] / BOX, 0, 0, true);
      if (p.super >= 1) weigh(p.x + 4 * Math.cos(p.want), p.y + 4 * Math.sin(p.want), 4, false, true, true, 0, 0, 0, true);
      if (p.super >= 1 && big > 0 && p.next <= 0) useSuper(p, bigA); else if (fire > 0 && p.ammo >= 1 && p.next <= 0) { p.ammo--; p.lead = lead; shoot(p, fireA, false); }
    }

    // Круг против клеток: выталкиваем из стен, и боец скользит вдоль них
    function settle(p) {
      for (let k = 0; k < 2; k++) for (let y = Math.floor(p.y - BODY); y <= Math.floor(p.y + BODY); y++) for (let x = Math.floor(p.x - BODY); x <= Math.floor(p.x + BODY); x++) {
        if (x >= 0 && y >= 0 && x < N && y < N && !shut(y * N + x)) continue;
        const nx = clamp(p.x, x, x + 1), ny = clamp(p.y, y, y + 1), dx = p.x - nx, dy = p.y - ny, d = Math.hypot(dx, dy); if (d >= BODY) continue;
        if (d > 1e-6) { p.x = nx + dx / d * BODY; p.y = ny + dy / d * BODY; } else { const l = p.x - x, r = x + 1 - p.x, u = p.y - y, b = y + 1 - p.y, s = Math.min(l, r, u, b); if (s === l) p.x = x - BODY; else if (s === r) p.x = x + 1 + BODY; else if (s === u) p.y = y - BODY; else p.y = y + 1 + BODY; }
      }
      p.x = clamp(p.x, BODY, N - BODY); p.y = clamp(p.y, BODY, N - BODY);
    }
    function dash(p) {
      for (let k = 0; k < 4 && p.dash > 0; k++) {
        const s = SUPER.dash * DT / 4, dx = Math.cos(p.da), dy = Math.sin(p.da); p.x += dx * s; p.y += dy * s; p.dash -= s;
        for (let y = Math.floor(p.y - 0.55); y <= Math.floor(p.y + 0.55); y++) for (let x = Math.floor(p.x - 0.55); x <= Math.floor(p.x + 0.55); x++) if (x >= 0 && y >= 0 && x < N && y < N) { const c = y * N + x; if (cell[c] === CRATE) crack(c, BOX, p); else if (solid(c)) smash(c); }
        const c = at(p.x + dx * 0.4, p.y + dy * 0.4); if (c < 0 || cell[c] === WATER) p.dash = 0; settle(p);
        for (const q of W.players) if (q !== p && !q.dead && !(p.rammed & 1 << q.id) && Math.hypot(q.x - p.x, q.y - p.y) < 1.1) { p.rammed |= 1 << q.id; harm(q, SUPER.ram * power(p), p); q.kx += dx * 6; q.ky += dy * 6; fx('hit', q.x, q.y); }
      }
      if (p.dash <= 0) p.dash = 0;
    }
    function fly() {
      const list = W.shots; let n = 0;
      for (const b of list) {
        b.px = b.x; b.py = b.y; let on = true;
        for (let k = 0; k < 3 && on; k++) {
          const s = Math.min(SHOT * DT / 3, b.left); b.x += b.dx * s; b.y += b.dy * s; b.left -= s; const c = at(b.x, b.y);
          if (c < 0) { on = false; break; }
          if (cell[c] === CRATE) { crack(c, b.hurt, b.by); on = false; break; }
          if (solid(c)) { if (b.big) smash(c); else { fx('spark', b.x, b.y); on = false; break; } } else if (b.big && cell[c] === BUSH) smash(c);
          for (const q of W.players) {
            if (q === b.by || q.dead || b.hit & 1 << q.id || (q.x - b.x) ** 2 + (q.y - b.y) ** 2 > 0.3) continue;
            harm(q, b.hurt, b.by); fx('hit', b.x, b.y); if (b.big) { b.hit |= 1 << q.id; q.slow = SUPER.slow; q.kx = b.dx * SUPER.push; q.ky = b.dy * SUPER.push; } else { b.by.super = Math.min(1, b.by.super + 1 / b.by.K.charge); on = false; break; }
          }
          if (b.left <= 1e-6) on = false;
        }
        if (on) list[n++] = b;
      }
      list.length = n;
    }

    W.step = () => {
      W.tick++; W.clock += DT; const P = W.players; while (W.fx.length && W.tick - W.fx[0].tick > 24) W.fx.shift();
      if (W.over > 0) { for (const p of P) { p.px = p.x; p.py = p.y; p.pa = p.a; } fly(); if ((W.over -= DT) <= 0) begin(); return; }
      W.gas = Math.max(0, (W.clock - GAS.start) * (rules.gas || 1) / GAS.every);
      if (W.tick % 8 === 0) survey();
      for (const p of P) {
        p.px = p.x; p.py = p.y; p.pa = p.a; if (p.dead) continue;
        if ((W.tick + p.id) % 3 === 0) think(p);
        p.next -= DT; p.calm += DT; p.ammo = Math.min(AMMO, p.ammo + DT / p.K.reload); if (p.calm > CALM) p.hp = Math.min(p.max, p.hp + p.max * HEAL * DT);
        if (p.dash > 0) dash(p); else {
          const v = p.go * SPEED * DT * (p.slow > 0 ? 0.5 : 1); p.slow -= DT; p.x += Math.cos(p.want) * v + p.kx * DT; p.y += Math.sin(p.want) * v + p.ky * DT; p.kx *= 0.78; p.ky *= 0.78; settle(p);
          if (W.clock - p.shown > 0.45 && p.go) { const t = Math.atan2(Math.sin(p.want - p.a), Math.cos(p.want - p.a)); p.a += clamp(t, -10 * DT, 10 * DT); }
        }
        if (gassed(p.x, p.y)) harm(p, GAS.hurt * DT * (1 + Math.max(0, W.gas - 24) * 0.3), null); // под конец дым бьёт сильнее, иначе двое лечились бы по очереди
        for (let i = W.cubes.length - 1; i >= 0; i--) { const q = W.cubes[i]; if (!p.dead && W.tick - q.tick > 6 && Math.hypot(q.x - p.x, q.y - p.y) < 0.85) { W.cubes.splice(i, 1); p.cubes++; p.max += p.K.hp * POWER; p.hp += p.K.hp * POWER; fx('gain', p.x, p.y); } }
      }
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j]; if (a.dead || b.dead) continue; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); if (d >= BODY * 2 || d < 1e-6) continue; const k = (BODY * 2 - d) * 0.25 / d; a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k; settle(a); settle(b); }
      fly();
      if (W.alive <= 1) { for (const p of P) if (!p.dead) { p.place = 1; W.winner = p; } if (!W.winner) W.winner = P.find((p) => p.place === 1) || P[0]; W.last = W.winner.kind; if (after) after(W); W.over = after ? DT : 4; }
    };
    W.gift = (x, y) => { if (shut(at(x, y))) return false; W.cubes.push({ x, y, fx: x, fy: y - 1, tick: W.tick }); return true; };
    begin();
    return W;
  }

  // ---------- Обучение: эволюционная стратегия, как в агарио ----------
  const NOISE = 0.1;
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
  // Успех: место, победы над соперниками, нанесённый урон и собранные кубы. Если платить в основном за место, сеть отсиживается в кустах и не трогает ящики
  const reward = (p) => 0.6 * (10 - p.place) / 9 + (p.place === 1 ? 0.6 : 0) + 0.3 * p.kills + 0.4 * p.dealt / 10000 + 0.12 * Math.min(10, p.cubes);

  window.MINE = { N, MAP, DT, BODY, KINDS, SHELLY, BULL, EMPTY, WALL, BUSH, WATER, BARREL, CRATE, AMMO, GAS, SPAWNS, SIZE, DIRS, SEES, random, newborn, match, noises, mutant, student, improve, reward };
})();
