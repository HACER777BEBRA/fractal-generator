// «Коммивояжёр»: города, маршрут и имитация отжига. Без браузера: tools/route/check.mjs запускает это в Node.
(function () {
  'use strict';
  const NEAR = 10; // среди скольких ближайших соседей ищем, с кем соединить город
  function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // Города: часть кучками, часть россыпью, но не вплотную. Возвращает [[x, y], …] в прямоугольнике ±w, ±h
  function cities(rand, n, w, h) {
    const hubs = Array.from({ length: 3 + Math.floor(rand() * 5) }, () => [(rand() * 2 - 1) * w * 0.8, (rand() * 2 - 1) * h * 0.8, (0.1 + rand() * 0.16) * Math.sqrt(w * h) * 2]), list = [];
    for (let gap = 0.62 * Math.sqrt(4 * w * h / n); list.length < n; gap *= 0.995) {
      let x, y; if (rand() < 0.55) { const c = hubs[Math.floor(rand() * hubs.length)], a = rand() * 6.283185307, r = c[2] * Math.sqrt(-Math.log(1 - rand())); x = c[0] + Math.cos(a) * r; y = c[1] + Math.sin(a) * r; } else { x = (rand() * 2 - 1) * w; y = (rand() * 2 - 1) * h; }
      if (Math.abs(x) <= w && Math.abs(y) <= h && list.every((p) => Math.hypot(p[0] - x, p[1] - y) > gap)) list.push([x, y]);
    }
    return list;
  }
  const between = (P, a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]);

  // Жадный путь: каждый раз в ближайший непосещённый город
  function greedy(P, from = 0) {
    const left = new Set(P.keys()), tour = [from]; left.delete(from);
    while (left.size) { const last = tour[tour.length - 1]; let best = -1, d = 1e9; for (const c of left) { const q = between(P, last, c); if (q < d) { d = q; best = c; } } tour.push(best); left.delete(best); }
    return tour;
  }
  const measure = (P, tour) => tour.reduce((sum, c, i) => sum + between(P, c, tour[(i + 1) % tour.length]), 0);

  // Все расстояния и ближайшие соседи. Одна таблица на всех, кто решает эту карту
  function table(P) {
    const n = P.length, D = new Float32Array(n * n), near = [];
    for (let a = 0; a < n; a++) {
      const list = [];
      for (let b = 0; b < n; b++) {
        const q = D[a * n + b] = between(P, a, b); if (b === a || (list.length === NEAR && q >= D[a * n + list[NEAR - 1]])) continue;
        let i = Math.min(list.length, NEAR - 1); for (; i > 0 && D[a * n + list[i - 1]] > q; i--) list[i] = list[i - 1]; list[i] = b;
      }
      near.push(list);
    }
    return { D, near };
  }

  // Маршрут, который перестраивают. heat — «температура»: удлинение на d принимается с вероятностью exp(−d / heat)
  function solver(P, tour, rand, { D, near } = table(P)) {
    const n = P.length, order = Int32Array.from(tour), place = new Int32Array(n);
    order.forEach((c, i) => { place[c] = i; });
    let length = measure(P, tour);
    const d = (a, b) => D[a * n + b], wrap = (i) => (i < 0 ? i + n : i >= n ? i - n : i);
    function flip(i, j) { // развернуть кусок от места i до места j, можно через край
      let count = j - i; if (count < 0) count += n; count = (count + 1) >> 1;
      for (; count > 0; count--) { const a = order[i], b = order[j]; order[i] = b; place[b] = i; order[j] = a; place[a] = j; i = wrap(i + 1); j = wrap(j - 1); }
    }
    // Распутать: два отрезка заменить двумя другими. Разворачиваем ту сторону, что короче
    function uncross(a, b, heat) {
      const i = place[a], j = place[b], a2 = order[wrap(i + 1)], b2 = order[wrap(j + 1)]; if (a2 === b || b2 === a) return;
      const gain = d(a, b) + d(a2, b2) - d(a, a2) - d(b, b2); if (gain > 0 && (heat <= 0 || rand() >= Math.exp(-gain / heat))) return;
      let count = j - i; if (count < 0) count += n;
      if (count * 2 <= n) flip(wrap(i + 1), j); else flip(wrap(j + 1), i);
      length += gain;
    }
    // Перенести город a к соседу b, после него
    function move(a, b, heat) {
      const i = place[a], prev = order[wrap(i - 1)], next = order[wrap(i + 1)]; if (prev === b) return;
      const b2 = order[wrap(place[b] + 1)], gain = d(prev, next) + d(b, a) + d(a, b2) - d(prev, a) - d(a, next) - d(b, b2); if (b2 === a || (gain > 0 && (heat <= 0 || rand() >= Math.exp(-gain / heat)))) return;
      let count = place[b] - i; if (count < 0) count += n;
      if (count * 2 <= n) for (let q = i; count > 0; count--) { const r = wrap(q + 1), c = order[r]; order[q] = c; place[c] = q; order[r] = a; place[a] = r; q = r; }
      else for (let q = i, k = n - count - 1; k > 0; k--) { const r = wrap(q - 1), c = order[r]; order[q] = c; place[c] = q; order[r] = a; place[a] = r; q = r; }
      length += gain;
    }
    return { order, get length() { return length; }, fix() { length = measure(P, Array.from(order)); return length; },
      work(heat, tries) { for (let k = 0; k < tries; k++) { const a = Math.floor(rand() * n), b = near[a][Math.floor(rand() * NEAR)]; if (rand() < 0.5) uncross(a, b, heat); else move(a, b, heat); } } };
  }

  window.ROUTE = { random, cities, greedy, measure, between, table, solver };
})();
