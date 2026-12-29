// «Нейронки против растений»: правила, две сети и их обучение. Без рисования и без браузера:
// этот же файл запускает tools/garden/train.mjs, поэтому сети учатся ровно в той игре, которую видит зритель.
(function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const DT = 0.1, ROWS = 5, COLS = 9, TIME = 150, SURGE = 30, THINK = 5; // игра считается 10 раз в секунду, решение — раз в полсекунды; партия, прилив валюты каждые 30 секунд
  const PLANTS = 0, ROBOTS = 1, LIVES = 3;
  // Расстояния в клетках, время в секундах. rest — перезарядка: без неё обе сети ставили бы одного и того же выгодного бойца. armor — сколько урона семени гасит броня
  const KINDS = [
    [{ id: 'dew', cost: 50, hp: 70, gives: 3.1, rest: 6 }, { id: 'spit', cost: 100, hp: 100, hit: 35, every: 1, rest: 5 }, { id: 'shelf', cost: 50, hp: 620, heal: 10, tall: true, rest: 7 }, { id: 'web', cost: 100, hp: 120, slow: 0.5, sting: 12, rest: 9 }],
    [{ id: 'dynamo', cost: 50, hp: 160, gives: 2.4, rest: 6 }, { id: 'tin', cost: 50, hp: 130, speed: 0.47, bite: 41, rest: 2 }, { id: 'roller', cost: 175, hp: 684, speed: 0.23, bite: 156, armor: 20, rest: 9 }, { id: 'hopper', cost: 100, hp: 228, speed: 0.41, bite: 46, jump: true, rest: 5 }],
  ];
  const RULES = { dearer: 0.2, range: 5 }; // на сколько дорожает боец за каждого живого такого же; дальность семян в клетках
  const BASE = 5, LAND = 5, SEED = 5.5, SURGE_GIVES = 75, LEAP = 0.7; // доход без бойцов, доход за всё поле, скорость семян, прилив, длительность прыжка

  // Свой генератор: у партии, обучения и сетей отдельные ряды чисел, и пауза в обучении не меняет игру
  function random(a) {
    return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(Math.PI * 2 * rand());

  // ---------- Сеть ----------
  // Каждую дорожку сеть смотрит отдельно, веса для всех дорожек общие: чему научилась на одной, умеет на любой.
  // Выходы: насколько нужен каждый из четырёх бойцов, как близко к границе его ставить и стоит ли подождать
  const LANE = 13, ALL = 7, IN = LANE + ALL, HID = 10, OUT = 8, SIZE = HID * IN + OUT * (HID + 1) + HID + 1;
  const eye = new Float64Array(ROWS * LANE), all = new Float64Array(ALL), hid = new Float64Array(HID), mean = new Float64Array(HID);
  const newborn = (rand) => Float64Array.from({ length: SIZE }, () => gauss(rand) * 0.3);

  // Возвращает { kind, row, fore } или null — подождать. can(kind, row) — есть ли там место
  function think(w, can) {
    let top = -1e9, best = null; mean.fill(0); const heads = HID * IN;
    for (let r = 0; r < ROWS; r++) {
      for (let h = 0, k = 0; h < HID; h++) { let v = 0; for (let i = 0; i < LANE; i++) v += w[k++] * eye[r * LANE + i]; for (let i = 0; i < ALL; i++) v += w[k++] * all[i]; hid[h] = Math.tanh(v); mean[h] += hid[h] / ROWS; }
      for (let o = 0; o < 4; o++) {
        if (!can(o, r)) continue;
        let k = heads + o * (HID + 1), v = w[k + HID]; for (let h = 0; h < HID; h++) v += w[k + h] * hid[h];
        if (v > top) { top = v; k = heads + (o + 4) * (HID + 1); let f = w[k + HID]; for (let h = 0; h < HID; h++) f += w[k + h] * hid[h]; best = { kind: o, row: r, fore: 1 / (1 + Math.exp(-2 * f)) }; }
      }
    }
    const k = heads + OUT * (HID + 1); let wait = w[k + HID]; for (let h = 0; h < HID; h++) wait += w[k + h] * mean[h];
    return wait > top ? null : best;
  }

  // ---------- Партия ----------
  // brains — веса [растения, роботы] или функция (игра, сторона, can) → решение; after(G) — партия окончена
  function match({ rand, brains, after, rules = { income: 1 } }) {
    const G = { tick: 0, clock: 0, round: 0, units: [], seeds: [], front: new Float64Array(ROWS), money: [0, 0], lives: LIVES, plan: [null, null], ready: [[0, 0, 0, 0], [0, 0, 0, 0]], wins: [0, 0], over: null, events: [], land: 0 };
    let id = 0;
    const add = (side, kind, row, x) => { const k = KINDS[side][kind], u = { id: id++, side, kind, k, row, x, px: x, hp: k.hp, born: G.tick, wait: rand() * 0.5, hurt: -99, leap: 0, from: 0, eats: false, jumped: false, shot: -99 }; G.units.push(u); return u; };
    const busy = new Uint8Array(ROWS * COLS), at = (row, col) => busy[row * COLS + col], lanes = Array.from({ length: ROWS }, () => []); // занятые клетки и бойцы по дорожкам: перебирать каждый раз всех слишком долго
    function begin() {
      G.clock = 0; G.round++; G.lives = LIVES; G.units.length = 0; G.seeds.length = 0; G.over = null; G.land = 0; G.plan = [null, null]; G.ready = [[0, 0, 0, 0], [0, 0, 0, 0]]; G.end = 0;
      for (let r = 0; r < ROWS; r++) G.front[r] = 4 + rand() * 1.5;
      G.money = [120 + rand() * 40, 120 + rand() * 40]; add(PLANTS, 0, Math.floor(rand() * ROWS), 0.5); add(ROBOTS, 0, Math.floor(rand() * ROWS), 8.5);
    }
    const edge = (r) => Math.min(COLS, Math.floor(G.front[r] + 0.15)); // сколько клеток дорожки занято корнями целиком
    // Свободная клетка: растения — на своей земле, динамо — в двух последних клетках. −1 — места нет
    function place(side, kind, r, fore = 0) {
      if (side === ROBOTS) { if (KINDS[1][kind].speed) return COLS; for (const c of [8, 7]) if (c >= G.front[r] && !at(r, c)) return c; return -1; }
      const n = Math.min(7, edge(r)), want = fore * (n - 1); let best = -1, near = 99;
      for (let c = 0; c < n; c++) { const d = Math.abs(c - want); if (d < near && !at(r, c)) { near = d; best = c; } } return best;
    }
    G.place = place;
    const price = (side, kind) => { let n = 0; for (const u of G.units) if (u.side === side && u.kind === kind) n++; return Math.round(KINDS[side][kind].cost * (1 + RULES.dearer * n)); };
    function look(side) {
      eye.fill(0); busy.fill(0); for (const u of G.units) if (!u.k.speed) busy[u.row * COLS + Math.floor(u.x)] = 1; let dews = 0, dynamos = 0;
      for (let r = 0; r < ROWS; r++) { eye[r * LANE + 10] = G.front[r] / COLS; eye[r * LANE + 11] = place(PLANTS, 0, r) < 0 ? 1 : 0; eye[r * LANE + 12] = 1; }
      for (const u of G.units) {
        const k = u.row * LANE, full = u.hp / u.k.hp;
        if (u.side === PLANTS) { eye[k + 5 + u.kind] += u.kind === 2 ? full * 0.7 : u.kind === 1 ? 0.4 : 0.6; if (!u.kind) dews++; }
        else { eye[k + 1 + u.kind] += full * (u.kind === 2 ? 0.7 : 0.4); if (!u.kind) dynamos++; else eye[k] = Math.max(eye[k], 1 - u.x / COLS); }
      }
      for (let r = 0; r < ROWS; r++) eye[r * LANE + 9] = Math.min(2, eye[r * LANE + 2] + eye[r * LANE + 3] * 2 + eye[r * LANE + 4]) - eye[r * LANE + 6]; // перевес на дорожке
      all[0] = G.money[side] / 200; all[1] = G.money[1 - side] / 200; all[2] = G.clock / TIME; all[3] = G.lives / LIVES; all[4] = dews / 5; all[5] = dynamos / 5; all[6] = 1;
    }
    G.eye = eye; G.all = all;
    function act(side) {
      look(side); const can = (kind, row) => G.ready[side][kind] <= G.clock && place(side, kind, row) >= 0, b = brains[side], p = typeof b === 'function' ? b(G, side, can) : think(b, can);
      if (p) { p.col = place(side, p.kind, p.row, p.fore); p.cost = price(side, p.kind); p.enough = G.money[side] >= p.cost; } G.plan[side] = p; // план видит зритель: не хватает валюты — сеть копит на него
      if (!p || !p.enough || p.col < 0) return;
      G.money[side] -= p.cost; G.ready[side][p.kind] = G.clock + KINDS[side][p.kind].rest; add(side, p.kind, p.row, p.col === COLS ? COLS + 0.4 : p.col + 0.5);
    }
    const tell = (what, u, x = u.x) => { if (!after) G.events.push({ what, row: u.row, x, at: G.tick, side: u.side, kind: u.kind }); };

    G.step = () => {
      G.tick++;
      if (G.over) { if ((G.end += DT) > (after ? 0 : 3)) begin(); return; } // пауза, чтобы увидеть, чем кончилось
      G.clock += DT; const U = G.units; let own = 0; const make = [0, 0];
      for (let r = 0; r < ROWS; r++) own += G.front[r] / COLS / ROWS; G.land += own * DT / TIME;
      for (const u of U) if (u.k.gives) make[u.side] += u.k.gives;
      const grow = 1 + G.clock / TIME, tide = Math.floor(G.clock / SURGE) > Math.floor((G.clock - DT) / SURGE); // доход к концу партии удваивается
      for (const s of [0, 1]) G.money[s] = Math.min(400, G.money[s] + ((BASE + LAND * (s ? 1 - own : own)) * grow + make[s]) * rules.income * DT + (tide ? SURGE_GIVES * rules.income : 0)); if (tide) G.tide = G.tick;
      if (G.tick % THINK === 0) act(PLANTS); if (G.tick % THINK === 2) act(ROBOTS);

      for (const l of lanes) l.length = 0; for (const u of U) lanes[u.row].push(u);
      for (let r = 0; r < ROWS; r++) {
        const V = lanes[r]; let lead = null, slow = 1; for (const u of V) { if (u.k.speed && (!lead || u.x < lead.x)) lead = u; if (u.k.slow) slow = u.k.slow; }
        // Граница: робот тянет её за собой, а на свободной дорожке корни понемногу ползут обратно
        if (lead && lead.x < G.front[r]) G.front[r] = Math.max(0, lead.x, G.front[r] - 1.2 * DT); else G.front[r] = Math.min(7.5, lead ? Math.max(G.front[r], lead.x - 0.4) : 9, G.front[r] + 0.09 * DT);
        for (const u of V) {
          if (u.hp <= 0) continue; u.px = u.x;
          if (u.side === PLANTS) {
            if (u.k.heal) u.hp = Math.min(u.k.hp, u.hp + u.k.heal * DT);
            if (u.k.sting) for (const v of V) if (v.k.speed && Math.abs(v.x - u.x) < 2.5) v.hp -= u.k.sting * DT;
            if (u.k.hit && (u.wait -= DT) <= 0) { let foe = false; for (const v of V) if (v.side && v.x > u.x && v.x < Math.min(COLS + 0.2, u.x + RULES.range)) { foe = true; break; } if (foe) { u.wait = u.k.every; u.shot = G.tick; G.seeds.push({ row: r, end: u.x + RULES.range + 0.5, x: u.x + 0.4, px: u.x + 0.4, hit: u.k.hit }); } }
          } else if (u.k.speed) {
            u.slow = slow < 1; u.eats = false;
            if (u.leap > 0) { u.leap -= DT; u.x -= 1.5 / LEAP * DT; continue; }
            let prey = null; for (const v of V) if (!v.side && v.hp > 0 && v.x < u.x && u.x - v.x < 0.75 && (!prey || v.x > prey.x)) prey = v;
            if (prey && u.k.jump && !u.jumped && !prey.k.tall) { u.jumped = true; u.leap = LEAP; u.from = u.x; tell('leap', u); continue; }
            if (prey) { u.eats = true; prey.hp -= u.k.bite * (slow < 1 ? 0.75 : 1) * DT; prey.hurt = G.tick; } else u.x -= u.k.speed * slow * DT;
            if (u.x < 0) { u.hp = 0; u.home = true; G.lives--; tell('home', u, 0); }
          }
        }
      }
      for (const s of G.seeds) { s.px = s.x; s.x += SEED * DT; let hit = null; for (const u of lanes[s.row]) if (u.side && u.hp > 0 && u.leap <= 0 && u.x > s.px - 0.35 && u.x <= s.x + 0.1 && (!hit || u.x < hit.x)) hit = u; if (hit) { hit.hp -= s.hit - (hit.k.armor || 0); hit.hurt = G.tick; s.done = true; tell('hit', hit, s.x); } }
      for (let i = G.seeds.length - 1; i >= 0; i--) if (G.seeds[i].done || G.seeds[i].x > G.seeds[i].end) G.seeds.splice(i, 1);
      for (let i = U.length - 1; i >= 0; i--) if (U[i].hp <= 0) { if (!U[i].home) tell('dead', U[i]); U.splice(i, 1); }
      while (G.events.length && G.tick - G.events[0].at > 12) G.events.shift();
      if (G.lives <= 0 || G.clock >= TIME) { G.over = { win: G.lives <= 0 ? ROBOTS : PLANTS, clock: G.clock, lives: Math.max(0, G.lives) }; G.wins[G.over.win]++; if (after) after(G); }
    };
    begin();
    return G;
  }
  // Успех растений, у роботов он с обратным знаком. Кроме победы считаем, насколько всё было близко, иначе новичкам не на чем учиться
  const worth = (G) => (G.over.win === PLANTS ? 1 : -1) + 0.6 * G.over.lives / LIVES + 0.8 * G.over.clock / TIME + 0.8 * G.land;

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

  // Школа — невидимые партии: стороны учатся по очереди, изменённая сеть играет против нынешней сети соперника.
  // У пары с противоположными изменениями сид партии один. work() считает один такт; true — одна из сетей только что стала новой
  function school({ minds, rand, rates, rules, pairs = 8 }) {
    const L = minds.map(student); let side = 0, eps, copies, gain, n, G, seed;
    const next = () => { if (n % 2 === 0) seed = Math.floor(rand() * 2 ** 32); const brains = [L[0].w, L[1].w]; brains[side] = copies[n]; G = match({ rand: random(seed), brains, rules, after(G) { gain[n] = worth(G) * (side ? -1 : 1); } }); };
    const vary = () => { eps = noises(rand, pairs); copies = eps.flatMap((e) => [mutant(L[side].w, e, 1), mutant(L[side].w, e, -1)]); gain = new Array(pairs * 2).fill(0); n = 0; next(); };
    vary();
    return { get w() { return L.map((l) => l.w); }, get age() { return L[0].age + L[1].age; }, work() { G.step(); if (!G.over) return false; if (++n < pairs * 2) { next(); return false; } improve(L[side], eps, gain, rates[side]); side = 1 - side; vary(); return true; } };
  }

  window.GARDEN = { DT, ROWS, COLS, TIME, SURGE, LIVES, LEAP, PLANTS, ROBOTS, KINDS, RULES, SIZE, LANE, random, newborn, match, worth, noises, improve, student, mutant, school };
})();
