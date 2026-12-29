// «Полковник Блотто»: правила, сеть-полковник и обучение. Без браузера: tools/blotto/check.mjs запускает это в Node.
// Армия — единица, расстановка — доли по холмам. Кто привёл на холм больше, забирает его очки.
// Постоянную расстановку легко обыграть, поэтому сеть получает шум и учит целое распределение расстановок.
(function () {
  'use strict';
  const IN = 7, H1 = 16, H2 = 16, WEIGHTS = (IN + 1) * H1 + (2 * H1 + 1) * H2 + H2 + 1; // вход: цена холма, три шума холма, три общих
  const TROOPS = 100, BATCH = 32, POOL = 6000, BINS = 24; // солдат в армии; расстановок за урок; сколько прошлых помним; столбиков в гистограмме
  const SET = { rate: 0.003, soft: 0.4, sharp: 0.1, cool: 800, past: 0.2, fresh: 1536 };

  function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(6.283185307 * rand());

  // ---------- Сеть. Веса одни на все холмы, договариваются холмы через среднее по первому слою ----------
  function colonel(rand, n) {
    const w = new Float64Array(WEIGHTS), g = new Float64Array(WEIGHTS), m = new Float64Array(WEIGHTS), v = new Float64Array(WEIGHTS), B = (IN + 1) * H1, C = B + (2 * H1 + 1) * H2;
    for (let i = 0; i < WEIGHTS; i++) w[i] = gauss(rand) * (i < B ? 0.45 : i < C ? 0.25 : 0.3);
    const x = new Float64Array(n * IN), a = new Float64Array(n * H1), mean = new Float64Array(H1), b = new Float64Array(n * H2), out = new Float64Array(n), up = new Float64Array(n * H1), all = new Float64Array(H1);
    let age = 0;
    // prices — цены холмов в долях от всех очков
    function place(prices, rand) {
      const g1 = gauss(rand), g2 = gauss(rand), g3 = gauss(rand); mean.fill(0);
      for (let f = 0; f < n; f++) {
        const p = f * IN; x[p] = prices[f] * n - 1; x[p + 1] = gauss(rand); x[p + 2] = gauss(rand); x[p + 3] = gauss(rand); x[p + 4] = g1; x[p + 5] = g2; x[p + 6] = g3;
        for (let j = 0; j < H1; j++) { const q = j * (IN + 1); let s = w[q + IN]; for (let i = 0; i < IN; i++) s += w[q + i] * x[p + i]; mean[j] += (a[f * H1 + j] = Math.tanh(s)) / n; }
      }
      let top = -1e9, sum = 0;
      for (let f = 0; f < n; f++) {
        let o = w[C + H2];
        for (let j = 0; j < H2; j++) { const q = B + j * (2 * H1 + 1); let s = w[q + 2 * H1]; for (let i = 0; i < H1; i++) s += w[q + i] * a[f * H1 + i] + w[q + H1 + i] * mean[i]; o += w[C + j] * (b[f * H2 + j] = Math.tanh(s)); }
        out[f] = o * 3; top = Math.max(top, out[f]); // ×3: чтобы сразу могли получаться и почти пустые холмы
      }
      for (let f = 0; f < n; f++) sum += out[f] = Math.exp(out[f] - top);
      for (let f = 0; f < n; f++) out[f] /= sum;
      return out;
    }
    // d[f] — насколько выгодно добавить войск на холм f. Копит поправки для последней расстановки
    function blame(d) {
      let avg = 0; for (let f = 0; f < n; f++) avg += d[f] * out[f];
      up.fill(0); all.fill(0);
      for (let f = 0; f < n; f++) {
        const e = out[f] * (d[f] - avg) * 3; g[C + H2] += e;
        for (let j = 0; j < H2; j++) {
          const h = b[f * H2 + j], k = e * w[C + j] * (1 - h * h), q = B + j * (2 * H1 + 1); g[C + j] += e * h; g[q + 2 * H1] += k;
          for (let i = 0; i < H1; i++) { g[q + i] += k * a[f * H1 + i]; g[q + H1 + i] += k * mean[i]; up[f * H1 + i] += k * w[q + i]; all[i] += k * w[q + H1 + i] / n; }
        }
      }
      for (let f = 0; f < n; f++) for (let j = 0; j < H1; j++) { const h = a[f * H1 + j], k = (up[f * H1 + j] + all[j]) * (1 - h * h), q = j * (IN + 1); g[q + IN] += k; for (let i = 0; i < IN; i++) g[q + i] += k * x[f * IN + i]; }
    }
    function learn(rate) { // Adam вверх по выигрышу
      age++; const c1 = 1 - Math.pow(0.9, age), c2 = 1 - Math.pow(0.99, age);
      for (let i = 0; i < WEIGHTS; i++) { m[i] += (g[i] - m[i]) * 0.1; v[i] += (g[i] * g[i] - v[i]) * 0.01; w[i] += rate * m[i] / c1 / (Math.sqrt(v[i] / c2) + 1e-8); g[i] = 0; }
    }
    return { w, g, place, blame, learn };
  }

  // Доли -> целые солдаты: сначала вниз, остаток — тем, кому не хватило больше всех
  function soldiers(share, total) {
    const raw = Array.from(share, (v) => v * total), men = raw.map(Math.floor); let left = total - men.reduce((a, b) => a + b, 0);
    raw.map((v, i) => [v - men[i], i]).sort((a, b) => b[0] - a[0]).slice(0, left).forEach(([, i]) => men[i]++);
    return men;
  }

  // Сколько очков (доля от всех) возьмёт самый хитрый соперник, если знает привычки игрока, но не саму расстановку.
  // list — расстановки игрока подряд по n чисел, size — солдат в армии. Ответ точный для этой выборки
  function best(list, n, prices, size) {
    const count = list.length / n; let now = new Float64Array(size + 1);
    for (let f = 0; f < n; f++) {
      const hist = new Float64Array(size + 1), win = new Float64Array(size + 1); let under = 0;
      for (let i = f; i < list.length; i += n) hist[Math.round(list[i] * size)] += 1 / count;
      for (let k = 0; k <= size; k++) { win[k] = prices[f] * (under + hist[k] / 2); under += hist[k]; }
      const next = new Float64Array(size + 1);
      for (let t = 0; t <= size; t++) for (let k = 0; k <= t; k++) next[t] = Math.max(next[t], now[t - k] + win[k]);
      now = next;
    }
    return now[size];
  }

  // Очки холмов, от 1 до 5. Холм почти в половину всех очков не годится: выгоднее всего бросить на него всю армию, и хитрить незачем
  function map(rand, n) { for (;;) { const v = Array.from({ length: n }, () => 1 + Math.floor(rand() * 5)); if (Math.max(...v) / v.reduce((a, b) => a + b) <= 0.36) return v; } }

  // ---------- Учёба двух полковников друг против друга ----------
  // o: n — холмов, values — их очки, past() — доля прошлых соперников, rate() — скорость
  function war(seed, o) {
    const { n, values } = o, rand = random(seed), total = values.reduce((a, b) => a + b, 0), prices = values.map((v) => v / total);
    const sides = [0, 1].map(() => ({ net: colonel(rand, n), pool: new Float32Array(POOL * n), kept: 0, seen: 0, batch: new Float32Array(BATCH * n), last: new Float32Array(SET.fresh * n), foes: new Float32Array(BATCH * n), hist: Array.from({ length: n }, () => new Float32Array(BINS)) }));
    const d = new Float64Array(n); let age = 0;
    // Потолок: по теории на холм незачем ставить больше двух справедливых долей, а всё, что ниже, должно встречаться одинаково часто
    const ceiling = prices.map((p) => 2 * p);
    function remember(s, at) { // в памяти поровну представлена вся история, а не только последние уроки
      const spot = s.seen++ < POOL ? s.kept++ : Math.floor(rand() * s.seen);
      if (spot < POOL) for (let f = 0; f < n; f++) s.pool[spot * n + f] = s.batch[at * n + f];
    }
    for (const s of sides) for (let i = 0; i < BATCH; i++) { const p = s.net.place(prices, rand); for (let f = 0; f < n; f++) s.batch[i * n + f] = p[f]; }
    function lesson() { // соперник показывает расстановки прошлого урока: так каждую считаем один раз
      const past = o.past ? o.past() : SET.past, soft = Math.max(SET.sharp, SET.soft * Math.pow(SET.sharp / SET.soft, age / SET.cool));
      sides.forEach((s, k) => { const e = sides[1 - k]; for (let i = 0; i < BATCH; i++) { const old = rand() < past && e.kept > 0, from = old ? e.pool : e.batch, at = old ? Math.floor(rand() * e.kept) : i; for (let f = 0; f < n; f++) s.foes[i * n + f] = from[at * n + f]; } });
      for (const s of sides) {
        for (let i = 0; i < BATCH; i++) {
          const p = s.net.place(prices, rand); for (let f = 0; f < n; f++) s.batch[i * n + f] = p[f];
          for (let f = 0; f < n; f++) { // производная сглаженной победы: «больше войск» вместо резкого «да» превращается в плавный склон
            const mine = p[f], t = soft * ceiling[f]; let sum = 0;
            for (let j = f; j < BATCH * n; j += n) { const z = (mine - s.foes[j]) / t, q = 1 - z * z; if (q > 0) sum += q; }
            d[f] = prices[f] * 0.75 * sum / BATCH / t;
          }
          s.net.blame(d);
        }
      }
      for (const s of sides) {
        s.net.learn((o.rate ? o.rate() : 1) * SET.rate / Math.sqrt(1 + age / SET.cool));
        for (let i = 0; i < BATCH; i += 4) remember(s, i);
        s.last.set(s.batch, age * BATCH % SET.fresh * n);
        for (let f = 0; f < n; f++) { const h = s.hist[f]; for (let b = 0; b < BINS; b++) h[b] *= 0.97; for (let i = 0; i < BATCH; i++) { const b = Math.floor(s.batch[i * n + f] / ceiling[f] / 1.5 * BINS); if (b < BINS) h[b] += 0.03 / BATCH; } }
      }
      age++;
    }
    function draws(s, count) { const list = new Float32Array(count * n); for (let i = 0; i < count; i++) { const p = s.net.place(prices, rand); for (let f = 0; f < n; f++) list[i * n + f] = p[f]; } return list; }
    // Насколько сторону можно обыграть: сколько очков сверх честной половины возьмёт лучший ответ. Без count — по последним
    // урокам, это почти даром; с count — по новым расстановкам, это долго и нужно только проверке
    function judge(k, count) { const s = sides[k], have = Math.min(SET.fresh, age * BATCH); return best(count ? draws(s, count) : s.last.subarray(0, Math.max(BATCH, have) * n), n, prices, TROOPS) - 0.5; }
    return { n, values, prices, sides, ceiling, lesson, judge, get age() { return age; },
      battle(rand) { return sides.map((s) => soldiers(s.net.place(prices, rand), TROOPS)); } };
  }

  window.BLOTTO = { IN, H1, H2, WEIGHTS, TROOPS, BINS, SET, random, colonel, soldiers, best, map, war };
})();
