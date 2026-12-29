// Импульсная сеть, которая смотрит на движение и сама делит между нейронами направления. Без браузера: tools/eye/check.mjs запускает это в Node.
// Сетчатка сообщает только о переменах: точка стала светлее — вспышка «свет», темнее — вспышка «тень».
// Нейрон смотрит через круглое окошко PATCH × PATCH, одинаковое для всех мест глаза: иначе он запоминает не направление, а край, у которого пятно появилось.
// Учителя нет. Выстрелил нейрон — связи с точками, вспыхнувшими только что, крепнут, остальные слабеют (правило STDP).
(function () {
  'use strict';
  const SIDE = 24, CELLS = SIDE * SIDE, PATCH = 11, HALF = (PATCH - 1) / 2, AREA = PATCH * PATCH, NEURONS = 24, WAYS = 8;
  const SET = {
    leak: 0.8,       // какая доля заряда остаётся через шаг
    recent: 5,       // сколько шагов вспышка считается недавней
    grow: 0.09, fade: 0.035, // насколько крепнет и слабеет связь за один выстрел
    hush: 8,         // на сколько шагов выстрел глушит всех
    tire: 0.03,      // насколько труднее стрелять после выстрела: без этого один нейрон забирает всё
    start: 40,       // порог вначале: сколько заряда нужно для выстрела
    floor: 10,       // ниже порог не опускается, иначе нейроны отвечали бы на рябь
    noise: 0.0012,   // доля точек, вспыхивающих без причины
  };

  // Глаз круглый: углы квадрата не видят
  const PLACE = Array.from({ length: CELLS }, (_, i) => [(i % SIDE + 0.5) / SIDE * 2 - 1, 1 - (Math.floor(i / SIDE) + 0.5) / SIDE * 2]);
  const ROUND = PLACE.map((_, i) => i).filter((i) => Math.hypot(...PLACE[i]) < 1);

  // Окошко тоже круглое: номера его точек и сдвиг каждой от середины
  const SPOTS = []; for (let v = -HALF; v <= HALF; v++) for (let u = -HALF; u <= HALF; u++) if (Math.hypot(u, v) <= HALF + 0.5) SPOTS.push({ at: (v + HALF) * PATCH + u + HALF, u, v });
  const CENTERS = ROUND.filter((i) => Math.hypot(...PLACE[i]) < 0.75); // куда встаёт середина окошка: у самого края оно было бы полупустым

  // Свой генератор: сеть должна повторяться по сиду и в браузере, и в Node
  function random(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // Пролёт пятна через всё поле. x вправо, y вверх, поле — от −1 до 1; way — номер направления, 0 — вправо, дальше против часовой
  function flight(rand, way = Math.floor(rand() * WAYS)) {
    const a = (way + (rand() - 0.5) * 0.3) * 2 * Math.PI / WAYS, off = (rand() - 0.5) * 0.5, speed = 0.05 + rand() * 0.025;
    return { way, a, off, speed, at: -1.45, long: 0.13 + rand() * 0.06, wide: 0.3 + rand() * 0.2, bend: (rand() - 0.5) * 0.4 };
  }
  // Яркость пятна в точке: вытянуто поперёк пути
  function spot(f, x, y) {
    const c = Math.cos(f.a), s = Math.sin(f.a), v = -x * s + y * c - f.off, u = x * c + y * s - f.at + Math.abs(v) * f.bend, d = (u / f.long) ** 2 + (v / f.wide) ** 2;
    return d > 6 ? 0 : Math.exp(-d);
  }

  function network(rand) {
    const w = new Float32Array(NEURONS * AREA * 2), bar = new Float32Array(NEURONS).fill(SET.start);
    for (let j = 0; j < NEURONS; j++) for (const k of [0, AREA]) for (const { at } of SPOTS) w[j * AREA * 2 + k + at] = 0.35 + rand() * 0.4;
    return { w, bar, tire: SET.tire, noise: SET.noise };
  }

  // Глаз: сетчатка и заряды. Заряд свой у каждого нейрона в каждом месте глаза, а связи у нейрона одни на все места
  function eye(net, rand) {
    const seen = new Float32Array(CELLS), now = new Float32Array(CELLS), last = new Int32Array(CELLS * 2).fill(-1e6), charge = new Float32Array(NEURONS * CELLS), fresh = [], center = new Uint8Array(CELLS);
    for (const i of CENTERS) center[i] = 1;
    let clock = 0, quiet = 0;
    const E = {
      seen, light: now, last, fresh, fired: -1, where: 0, get clock() { return clock; },
      reset() { seen.fill(0); last.fill(-1e6); charge.fill(0); quiet = 0; },
      // light(x, y) — яркость сейчас; learn — доля обычной скорости учёбы, 0 — только смотреть
      step(light, learn) {
        const { w, bar } = net; clock++; fresh.length = 0;
        for (const i of ROUND) {
          const l = light(PLACE[i][0], PLACE[i][1]), d = l - seen[i]; now[i] = l;
          if (d > 0.25) { fresh.push(i); seen[i] = l; } else if (d < -0.25) { fresh.push(CELLS + i); seen[i] = l; }
        }
        for (let n = net.noise * ROUND.length * 2; n > rand(); n--) fresh.push(ROUND[Math.floor(rand() * ROUND.length)] + (rand() < 0.5 ? CELLS : 0));
        for (const i of fresh) last[i] = clock;
        E.fired = -1; if (quiet > 0) { quiet--; return -1; }
        for (let i = 0; i < charge.length; i++) charge[i] *= SET.leak;
        for (const k of fresh) {
          const i = k % CELLS, x = i % SIDE, y = (i - x) / SIDE, dark = k < CELLS ? 0 : AREA;
          for (const { at, u, v } of SPOTS) {
            const cx = x - u, cy = y - v; if (cx < 0 || cy < 0 || cx >= SIDE || cy >= SIDE) continue;
            const c = cy * SIDE + cx; if (center[c]) for (let j = 0; j < NEURONS; j++) charge[j * CELLS + c] += w[j * AREA * 2 + dark + at];
          }
        }
        let best = 1;
        for (let j = 0; j < NEURONS; j++) for (const c of CENTERS) { const over = charge[j * CELLS + c] / bar[j]; if (over > best) { best = over; E.fired = j; E.where = c; } }
        if (E.fired >= 0) {
          charge.fill(0); quiet = SET.hush;
          if (learn > 0) {
            const j = E.fired, up = SET.grow * learn, down = SET.fade * learn, cx = E.where % SIDE, cy = (E.where - cx) / SIDE;
            for (const { at, u, v } of SPOTS) for (const dark of [0, 1]) {
              const x = cx + u, y = cy + v, k = j * AREA * 2 + dark * AREA + at, old = w[k], lit = x >= 0 && y >= 0 && x < SIDE && y < SIDE && clock - last[dark * CELLS + y * SIDE + x] < SET.recent;
              w[k] = lit ? old + up * (1 - old) : old - down * old;
            }
            // Усталость: выстрелившему труднее, остальным чуть легче. В сумме порог не ползёт, если стреляют поровну
            for (let k = 0; k < NEURONS; k++) bar[k] = Math.max(SET.floor, bar[k] * (k === j ? 1 + net.tire * learn : 1 - net.tire * learn / (NEURONS - 1)));
          }
        }
        return E.fired;
      },
    };
    return E;
  }

  // Ход показа: пролёт за пролётом, а если человек водит рукой — глаз смотрит на неё.
  // Направления сеть не знает. Их помнит только таблица tally, по ней видно, кто что выбрал и угадал ли глаз
  function course(rand) {
    const net = network(rand), E = eye(net, rand), tally = Array.from({ length: NEURONS }, () => new Float32Array(WAYS)), dark = () => 0;
    let f = null, rest = 20, shots = [], hand = null;
    const C = {
      net, eye: E, tally, tick: 0, spikes: [], flights: [], fired: -1,
      get flight() { return hand ? null : f; }, get hand() { return hand; },
      // Что предпочитает нейрон: угол и чёткость от 0 до 1
      taste(j) { let x = 0, y = 0, n = 0; tally[j].forEach((v, k) => { const a = k * 2 * Math.PI / WAYS; x += v * Math.cos(a); y += v * Math.sin(a); n += v; }); return n ? [Math.atan2(y, x), Math.hypot(x, y) / n] : [0, 0]; },
      score() { const last = C.flights.slice(-20); return { ok: last.filter((e) => e.ok).length, all: last.length }; },
      step({ rate = 1, swift = 1 } = {}) {
        C.tick++;
        let light = dark;
        if (hand) {
          const h = hand, dx = h.to[0] - h.x, dy = h.to[1] - h.y, d = Math.hypot(dx, dy), k = d ? Math.min(1, 0.09 / d, 0.35 + 0.01 / d) : 0; // рывок указателя растягиваем в пролёт: иначе глаз его не заметит
          h.x += dx * k; h.y += dy * k; h.vx += (dx * k - h.vx) * 0.3; h.vy += (dy * k - h.vy) * 0.3;
          if (Math.hypot(h.vx, h.vy) > 0.008) h.a = Math.atan2(h.vy, h.vx);
          const c = Math.cos(h.a), s = Math.sin(h.a), g = { a: h.a, at: h.x * c + h.y * s, off: h.y * c - h.x * s, long: 0.17, wide: 0.38, bend: 0 };
          light = (x, y) => spot(g, x, y);
          if (h.gone && (d < 0.02 || ++h.gone > 40)) { hand = null; f = null; rest = 25; }
        } else if (f) { light = (x, y) => spot(f, x, y); f.at += f.speed * swift; } else if (--rest <= 0) { f = flight(rand); f.from = C.tick; shots = []; }
        const j = C.fired = E.step(light, rate);
        if (j >= 0) { C.spikes.push({ t: C.tick, j, way: hand || !f ? -1 : f.way }); if (C.spikes.length > 400) C.spikes.shift(); if (f && !hand) shots.push(j); }
        if (f && !hand && f.at > 1.45) {
          const vote = new Float32Array(WAYS); // сначала угадываем по прежним пролётам и только потом записываем этот
          for (const k of shots) { const n = tally[k].reduce((a, b) => a + b, 0); if (n) tally[k].forEach((v, i) => { vote[i] += v / n; }); }
          const top = Math.max(...vote); C.flights.push({ way: f.way, guess: top ? vote.indexOf(top) : -1, ok: top > 0 && vote.indexOf(top) === f.way }); if (C.flights.length > 40) C.flights.shift();
          for (const k of shots) { tally[k].forEach((v, i) => { tally[k][i] = v * 0.85; }); tally[k][f.way]++; } // старое забывается: нейрон мог передумать
          f = null; rest = 8;
        }
      },
      touch(x, y) { if (!hand || hand.gone) hand = { x, y, to: [x, y], vx: 0, vy: 0, a: 0, gone: 0 }; else hand.to = [x, y]; },
      leave() { if (hand) hand.gone = 1; },
    };
    return C;
  }

  window.EYE = { SIDE, CELLS, PATCH, HALF, AREA, SPOTS, NEURONS, WAYS, SET, PLACE, ROUND, random, flight, spot, network, eye, course };
})();
