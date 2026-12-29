// Server Surfers: правила бега, сеть бегуна и её обучение. Без рисования и без браузера:
// этот же файл запускает tools/surf/train.mjs, поэтому сеть учится ровно на той дороге, которую видит зритель.
(function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // Дорожек три, их номера −1, 0 и 1. Ось z — вперёд, y — вверх, бегун ростом 1,6
  const DT = 1 / 30, WIDE = 2.2, SHIFT = 11; // такт; ширина дорожки; скорость перехода на соседнюю
  const JUMP = 11.1, PULL = 30.9, ROLL = 0.6, DIVE = 24; // толчок и тяжесть (прыжок выше ОЗУ, но ниже стойки), секунд в кувырке, скорость падения, если кувырок начат в воздухе
  const TOP = 2.4, LOW = 0.9, HANG = 1.05, SLOPE = 5; // высота стойки; высота планки ОЗУ; просвет под кабелями; длина шлейфа-подъёма
  const SPOT = 40, RUSH = 0.4, LEAD = SPOT * RUSH / (1 + RUSH); // с какого расстояния стойка трогается навстречу, её скорость в долях от скорости бегуна, сколько она проедет до встречи
  const SAFE = 0.7, VIEW = 130, BACK = 14; // секунд неуязвимости на тренировке; насколько вперёд строится дорога и сколько её остаётся позади

  function random(a) {
    return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(TAU * rand());
  const speed = (t) => 15 + 20 * (1 - Math.exp(-t / 60)); // чем дольше бежим, тем быстрее

  // ---------- Сеть ----------
  // О каждой из трёх дорожек, соседних и своей, сеть знает 14 чисел, о себе — 7. Время, а не расстояние: на любой скорости прыгать надо за одну и ту же долю секунды
  const LANE = 14, SELF = 7, IN = LANE * 3 + SELF, HID = 12, OUT = 3, SIZE = HID * IN + OUT * (HID + IN + 1);
  const AHEAD = 1.6, SOON = 0.4; // насколько секунд вперёд видно; «вот-вот»
  const eye = [new Float64Array(LANE), new Float64Array(LANE), new Float64Array(LANE)], self = new Float64Array(SELF), hid = new Float64Array(HID), out = new Float64Array(OUT);
  function look(W) {
    const { me } = W;
    for (let d = -1; d <= 1; d++) {
      const e = eye[d + 1], lane = me.lane + d; e.fill(0); if (Math.abs(lane) > 1) { e[0] = 1; continue; }
      let seen = 0;
      for (const b of W.items) { // дорога построена по порядку, но встречные стойки его нарушают, поэтому ближайшие два выбираем сами
        b.eta = -1; if (b.lane !== lane || b.z1 < me.z - 0.3) continue;
        const v = W.v * (b.rush && b.on ? 1 + RUSH : 1), t = (b.z0 - me.z - 0.3) / v; if (t > AHEAD) continue;
        b.eta = Math.max(0, t); b.gone = (b.z1 - me.z + 0.3) / v;
      }
      for (let n = 0; n < 4 && seen < 2; n++) {
        let b = null; for (const q of W.items) if (q.eta >= 0 && (!b || q.eta < b.eta)) b = q; if (!b) break;
        const near = 1 - b.eta / AHEAD, left = Math.min(1, b.gone / AHEAD), soon = Math.max(0, 1 - b.eta / SOON); b.eta = -1;
        if (b.kind === 'ramp') { if (me.y > height(b, me.z) - 0.6) e[10] = Math.max(e[10], near); else { e[3 + 3 * seen] = near; if (!seen) e[13] = soon; seen++; } continue; }
        if (b.kind === 'rack' && (me.y > TOP - 0.35 || b.ramp && e[10])) { e[9] = Math.max(e[9], left); continue; } // по крыше можно бежать, это не помеха
        e[(b.kind === 'low' ? 1 : b.kind === 'bar' ? 2 : 3) + 3 * seen] = near;
        if (!seen) { e[7] = left; e[b.kind === 'low' ? 8 : b.kind === 'bar' ? 12 : 13] = soon; }
        seen++;
      }
      let bits = 0; for (const c of W.bits) if (c.lane === lane && c.z > me.z && c.z < me.z + W.v * AHEAD && Math.abs(c.y - 0.8 - me.y) < 1.6) bits++;
      e[11] = Math.min(1, bits / 6);
    }
    self[0] = me.y / TOP; self[1] = me.vy / JUMP; self[2] = me.ground ? 1 : 0; self[3] = Math.max(0, me.roll) / ROLL; self[4] = (me.x - me.lane * WIDE) / WIDE; self[5] = (W.v - 25) / 15; self[6] = 1;
  }
  function pass(w, flip) { // flip — та же дорога в зеркале
    let at = 0;
    for (let h = 0; h <= HID + OUT - 1; h++) {
      const o = h - HID; let v = 0; if (o >= 0) { for (let i = 0; i < HID; i++) v += w[at++] * hid[i]; v += w[at++]; }
      for (let d = 0; d < 3; d++) { const e = eye[flip ? 2 - d : d]; for (let i = 0; i < LANE; i++) v += w[at++] * e[i]; }
      for (let i = 0; i < SELF; i++) v += w[at++] * (flip && i === 4 ? -self[i] : self[i]);
      if (o < 0) hid[h] = Math.tanh(v); else out[o] = v;
    }
  }
  // want — желания: влево, вправо, прыгнуть, кувырок. Побеждает сильнейшее, а если все меньше нуля, бегун ничего не меняет.
  // Каждый взгляд считается дважды, прямо и в зеркале: научилась уходить влево — умеет и вправо
  function think(w, W) {
    const { want } = W; look(W);
    pass(w, false); want[1] = out[0]; want[2] = out[1] / 2; want[3] = out[2] / 2; pass(w, true); want[0] = out[0]; want[2] += out[1] / 2; want[3] += out[2] / 2;
    if (W.me.lane < 0) want[0] = -9; if (W.me.lane > 0) want[1] = -9;
    let best = -1, top = 0; for (let i = 0; i < 4; i++) if (want[i] > top) { top = want[i]; best = i; }
    return best;
  }
  // Новорождённая сеть случайна, но с одним слабым инстинктом: впереди стена — шагни туда, где её нет.
  // Без него она успевает выучить «прыгай всегда» раньше, чем попробует уйти в сторону, и часто так и застревает
  function newborn(rand) {
    const w = Float64Array.from({ length: SIZE }, () => gauss(rand) * 0.3), at = HID * IN + HID + 1; // прямые связи входов с желанием «в сторону»
    w[at + LANE + 3] += 1; w[at + LANE + 13] += 1; w[at + 2 * LANE + 3] -= 1; w[at + 2 * LANE + 13] -= 1; return w;
  }

  // ---------- Дорога ----------
  const height = (b, z) => (b.kind === 'ramp' ? b.h * clamp((z - b.z0) / (b.z1 - b.z0), 0, 1) : b.h);
  // rules.dense и rules.swift — густота помех и скорость, их меняют на ходу. from — сколько секунд уже будто бы пробежали
  function road({ rand, rules, from = 0 }) {
    const R = (a, b) => a + rand() * (b - a), me = { lane: 0, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vy: 0, roll: 0, ground: true, safe: 0 };
    const W = { me, items: [], bits: [], want: new Float64Array(4), act: -1, v: 0, t: from, tick: 0, hits: 0, got: 0, fuss: 0, took: null, pilot: null };
    let end = 30, path = 0;
    const put = (kind, lane, z0, z1, o) => { const b = { kind, lane, z0, z1, pz0: z0, h: kind === 'low' ? LOW : TOP, look: rand(), on: false, rush: false, ramp: false, ...o }; W.items.push(b); return b; };
    const small = (kind, lane, z) => put(kind, lane, z, z + (kind === 'wall' ? 0.9 : 0.5));
    const bit = (lane, y, z) => W.bits.push({ lane, y, z, look: rand() });
    // Кусок в шесть рядов. Сначала прокладываем проход: на нём бывает только то, что можно перепрыгнуть или проскользнуть.
    // Остальное ставим вокруг и перед каждой сменой дорожки оставляем просвет — поэтому пройти можно всегда
    function build() {
      const v = speed(W.t) * rules.swift, row = (1.1 - 0.4 * clamp((v - 15) / 20, 0, 1.4)) / Math.sqrt(rules.dense), free = v * row * 0.42, edge = [end], way = [];
      for (let k = 0; k < 6; k++) { edge.push(edge[k] + v * row * R(0.9, 1.25)); if (rand() < 0.6) path = path ? 0 : rand() < 0.5 ? -1 : 1; way.push(path); }
      for (let k = 0; k < 6; k++) {
        const a = edge[k], b = edge[k + 1] - free, z = a + (b - a) * R(0.4, 0.8), kind = rand() < 0.62 * Math.min(1.3, rules.dense) ? (rand() < 0.5 ? 'low' : 'bar') : null; if (kind) small(kind, way[k], z);
        if (rand() < 0.75) for (let i = 0; i < 5; i++) { const q = z + (i - 2) * v * 0.09, u = (q - z) / (v * 0.36); bit(way[k], kind === 'low' ? 0.8 + 1.7 * Math.max(0, 1 - u * u) : kind === 'bar' ? 0.5 : 0.8, q); }
      }
      for (let lane = -1; lane <= 1; lane++) for (let i = 0; i < 6; i++) {
        if (way[i] === lane) continue; let j = i; while (j < 5 && way[j + 1] !== lane && rand() < 0.75) j++;
        const a = edge[i], b = edge[j + 1] - free, long = b - a, luck = rand();
        if (luck < 0.62 * Math.min(1.25, rules.dense)) {
          if (long > LEAD + 7 && rand() < 0.45) put('rack', lane, a + LEAD, b, { rush: true });
          else if (long > SLOPE + 9 && rand() < 0.55) { put('ramp', lane, a, a + SLOPE); put('rack', lane, a + SLOPE, b, { ramp: true }); for (let q = a + SLOPE + 2; q < b - 1; q += v * 0.1) bit(lane, TOP + 0.8, q); }
          else put('rack', lane, a, b);
        } else for (let k = i; k <= j; k++) { const r = rand(), z = edge[k] + (edge[k + 1] - free - edge[k] - 1) * R(0, 1); if (r < 0.75) small(r < 0.25 ? 'low' : r < 0.45 ? 'bar' : 'wall', lane, z); }
        i = j;
      }
      end = edge[6];
    }
    // Помеха от зрителя: только такая, какую можно пройти, и только на свободное место. Номер — от сцены, чтобы нажатие не меняло остальную дорогу
    W.place = (lane, kind) => {
      const free = (z) => !W.items.some((b) => b.lane === lane && b.z1 > z - W.v * 0.3 && b.z0 - (b.rush ? LEAD : 0) < z + W.v * 0.3);
      let z = 0; for (let t = 1.1; t < 2.6 && !z; t += 0.1) if (free(me.z + W.v * t)) z = me.z + W.v * t; if (!z) return null; // ближайшее свободное место, но не ближе секунды бега
      const b = { kind, lane, z0: z, z1: z + 0.5, pz0: z, h: kind === 'low' ? LOW : TOP, look: 0.5, on: false, rush: false, ramp: false, gift: true }; W.items.push(b); return b;
    };
    // w — веса. Ответ: во что врезались или null. На тренировке помеха после удара исчезает и бег продолжается
    W.step = (w) => {
      W.tick++; W.t += DT; W.v = speed(W.t) * rules.swift; W.took = null; while (end < me.z + VIEW) build();
      if (W.tick % 2) { // решение — 15 раз в секунду
        const a = W.act = W.pilot ? W.pilot(W) : think(w, W);
        if (a < 2 && a >= 0) { const to = me.lane + (a ? 1 : -1); if (Math.abs(to) <= 1 && Math.abs(me.x - me.lane * WIDE) < 0.7) { me.lane = to; W.fuss += 0.1; } }
        else if (a === 2 && me.ground) { W.fuss++; me.vy = JUMP; me.ground = false; me.roll = 0; } else if (a === 3 && me.roll <= 0) { W.fuss++; me.roll = ROLL; if (!me.ground) me.vy = -DIVE; }
      }
      me.px = me.x; me.py = me.y; me.pz = me.z; me.z += W.v * DT; me.x += clamp(me.lane * WIDE - me.x, -SHIFT * DT, SHIFT * DT); if (me.ground || me.vy > -DIVE) me.roll -= DT; me.safe -= DT;
      me.vy -= PULL * DT; me.y += me.vy * DT; let floor = 0, hit = null, live = 0;
      for (const b of W.items) {
        b.pz0 = b.z0; if (b.rush) { if (!b.on && b.z0 - me.z < SPOT) b.on = true; if (b.on) { b.z0 -= W.v * RUSH * DT; b.z1 -= W.v * RUSH * DT; } }
        if (b.z1 < me.z - BACK) continue; W.items[live++] = b;
        if (Math.abs(me.x - b.lane * WIDE) > 1.15 || b.z0 > me.z + 0.3 || b.z1 < me.pz - 0.3) continue;
        if (b.kind === 'rack' && me.y > TOP - 0.45 || b.kind === 'ramp' && me.y > height(b, me.z) - 0.6 - W.v * DT * TOP / SLOPE) { floor = Math.max(floor, height(b, me.z)); continue; }
        if (b.kind === 'low' && Math.max(me.y, me.py) > LOW - 0.12 || b.kind === 'bar' && me.roll > 0 && me.y < 0.35) continue;
        if (me.safe <= 0) hit = b;
      }
      W.items.length = live;
      if (me.y <= floor) { me.y = floor; me.vy = 0; me.ground = true; } else me.ground = me.vy <= 0 && me.y - floor < 0.05;
      live = 0;
      for (const c of W.bits) { if (c.z < me.z + 0.3 && c.z > me.pz - 0.5 && Math.abs(me.x - c.lane * WIDE) < 0.9 && Math.abs(c.y - me.y - (me.roll > 0 ? 0.4 : 0.8)) < 1.1) { W.got++; (W.took = W.took || []).push(c); } else if (c.z > me.z - BACK) W.bits[live++] = c; }
      W.bits.length = live;
      if (hit) { W.hits++; me.safe = SAFE; W.items.splice(W.items.indexOf(hit), 1); }
      return hit;
    };
    W.v = speed(from) * rules.swift; build();
    return W;
  }

  // ---------- Обучение: эволюционная стратегия ----------
  // Копии сети бегут со слегка изменёнными весами, вторая половина — с изменениями наоборот. Общая сеть сдвигается туда, где ударов меньше
  const NOISE = 0.1, LONG = 450, PAIRS = 20, RATES = [0.07, 0.03, 0.015, 0.004]; // чем лучше уровень, тем осторожнее его меняем
  const mutant = (w, e, sign) => { const m = new Float64Array(SIZE); for (let i = 0; i < SIZE; i++) m[i] = w[i] + sign * NOISE * e[i]; return m; };
  const noises = (rand, pairs) => Array.from({ length: pairs }, () => Float64Array.from({ length: SIZE }, () => gauss(rand)));
  // Успех: не врезаться, собирать биты и не прыгать без нужды. calm — насколько строго спрашиваем за лишнее
  const gain = (W, calm = 1) => -W.hits + W.got * 0.012 - W.fuss * 0.02 * calm;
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
  // Та же учёба понемногу, прямо во время показа. work() считает один такт одной копии; true — общая сеть только что стала новой
  function school({ w, rand, rules, rate }) {
    const L = student(w), gains = new Float64Array(PAIRS * 2); L.marks = []; let eps, seed, id, tick, W, mind, hits;
    const enter = () => { mind = mutant(L.w, eps[id >> 1], id % 2 ? -1 : 1); W = road({ rand: random(seed + (id >> 1)), rules, from: (id >> 1) * 5 }); tick = 0; }; // у обеих копий пары дорога одинаковая: иначе удача заслоняла бы умение
    const begin = () => { eps = noises(rand, PAIRS); seed = Math.floor(rand() * 2 ** 32); id = hits = 0; enter(); };
    begin();
    L.work = () => {
      W.step(mind); if (++tick < LONG) return false;
      gains[id] = gain(W); hits += W.hits;
      if (++id < PAIRS * 2) { enter(); return false; }
      improve(L, eps, gains, rate); L.marks.push(hits / (PAIRS * 2) / (LONG * DT) * 60); begin();
      return true;
    };
    return L;
  }

  window.SURF = { DT, WIDE, TOP, LOW, HANG, SLOPE, ROLL, SIZE, LONG, PAIRS, RATES, random, newborn, speed, height, road, mutant, noises, gain, student, improve, school };
})();
