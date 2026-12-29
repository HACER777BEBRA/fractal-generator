// «Танец трёх тел»: орбиты, по которым три одинаковые звезды летают вечно, и облако миров, где их чуть толкнули.
// Без браузера: tools/bodies/check.mjs запускает это в Node.
(function () {
  'use strict';
  // Все танцы начинаются на одной прямой: звёзды в (−1, 0), (1, 0) и (0, 0), скорости (x, y), (x, y) и (−2x, −2y). Числа: x, y, период.
  // «Восьмёрку» нашли Мур (1993), Шансине и Монтгомери (2000), остальные — Шуваков и Дмитрашинович (2013). Последние знаки уточнены здесь
  const DANCES = [
    { name: 'Восьмёрка', at: [0.3471168881131358, 0.5327249454469533, 6.325913982627814] },
    { name: 'Мотылёк', at: [0.4644451727627782, 0.3960600148873656, 14.894305186593918] },
    { name: 'Бабочка', at: [0.3068934375701978, 0.12550656353080408, 6.234674990775181] },
    { name: 'Очки', at: [0.08330007039714832, 0.1278892563820747, 10.464849568944702] },
    { name: 'Инь и ян', at: [0.5139385384485243, 0.30473592001808514, 17.328834170831385] },
    { name: 'Стрекоза', at: [0.080584226670034, 0.5888360894871771, 21.272337676139998] },
    { name: 'Большой мотылёк', at: [0.4391659176813244, 0.45296764338070483, 28.669270952221563] },
  ];
  const WORLDS = 90, SOFT = 1e-10; // миров в облаке; смягчение, чтобы при столкновении не делить на ноль

  function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // Мир — 12 чисел подряд: x, y трёх звёзд, потом их скорости. Массы и постоянная тяготения равны единице
  const start = ([x, y]) => [-1, 0, 1, 0, 0, 0, x, y, x, y, -2 * x, -2 * y], K = [0, 1, 2, 3].map(() => new Float64Array(12)), T = new Float64Array(12);
  let close = 0; // наименьшее расстояние между звёздами при последнем подсчёте сил
  function pull(s, o, d) {
    for (let i = 0; i < 6; i++) { d[i] = s[o + i + 6]; d[i + 6] = 0; }
    let least = 1e9;
    for (let a = 0; a < 4; a += 2) for (let b = a + 2; b < 6; b += 2) {
      const x = s[o + b] - s[o + a], y = s[o + b + 1] - s[o + a + 1], r = x * x + y * y + SOFT, k = 1 / (r * Math.sqrt(r)); if (r < least) least = r;
      d[6 + a] += x * k; d[7 + a] += y * k; d[6 + b] -= x * k; d[7 + b] -= y * k;
    }
    close = Math.sqrt(least);
  }
  // Рунге — Кутта 4-го порядка. Чем ближе звёзды, тем мельче шаг: fine — его доля, most — не больше стольких шагов за вызов
  function fly(s, o, time, fine, most) {
    let left = time;
    for (let n = 1; left > 1e-12; n++) {
      pull(s, o, K[0]); const h = Math.min(left, n >= most ? left : Math.max(fine * close * Math.sqrt(close), left / (most - n + 1))); // не успеваем — делим остаток поровну
      for (let i = 0; i < 12; i++) T[i] = s[o + i] + h / 2 * K[0][i]; pull(T, 0, K[1]);
      for (let i = 0; i < 12; i++) T[i] = s[o + i] + h / 2 * K[1][i]; pull(T, 0, K[2]);
      for (let i = 0; i < 12; i++) T[i] = s[o + i] + h * K[2][i]; pull(T, 0, K[3]);
      for (let i = 0; i < 12; i++) s[o + i] += h / 6 * (K[0][i] + 2 * K[1][i] + 2 * K[2][i] + K[3][i]);
      left -= h;
    }
  }

  // Один полный круг танца, count положений. Дальше его просто повторяют: так главный мир не копит ошибок
  function lap(at, count) {
    const s = Float64Array.from(start(at)), out = new Float64Array(count * 12);
    for (let i = 0; i < count; i++) { out.set(s, i * 12); fly(s, 0, at[2] / count, 0.02, 4000); }
    return out;
  }
  function pose(path, count, turn, out) { // положение на круге, turn — доля периода
    const q = (turn - Math.floor(turn)) * count, i = Math.floor(q) % count, j = (i + 1) % count, f = q - Math.floor(q);
    for (let k = 0; k < 12; k++) out[k] = path[i * 12 + k] * (1 - f) + path[j * 12 + k] * f;
    return out;
  }

  // Облако миров: из одного и того же мгновения, но каждой звезде — свой крошечный толчок
  function cloud(from, push, rand) {
    const s = new Float64Array(WORLDS * 12);
    for (let w = 0; w < WORLDS; w++) for (let i = 0; i < 12; i++) s[w * 12 + i] = from[i];
    for (let w = 0; w < WORLDS; w++) for (let b = 0; b < 3; b++) { const a = rand() * 6.283185307, v = push * Math.sqrt(rand()); s[w * 12 + 6 + b * 2] += Math.cos(a) * v; s[w * 12 + 7 + b * 2] += Math.sin(a) * v; }
    return { s, fly(time) { for (let w = 0; w < WORLDS; w++) fly(s, w * 12, time, 0.02, 400); }, // шаг крупнее нельзя: погрешность сама разгоняет миры, и это похоже на хаос
      // Доля миров, где хоть одна звезда ушла далеко от своего места в главном мире
      astray(main) { let n = 0; for (let w = 0; w < WORLDS; w++) for (let b = 0; b < 6; b += 2) if (Math.hypot(s[w * 12 + b] - main[b], s[w * 12 + b + 1] - main[b + 1]) > 0.5) { n++; break; } return n / WORLDS; } };
  }

  window.BODIES = { DANCES, WORLDS, random, start, fly, lap, pose, cloud };
})();
