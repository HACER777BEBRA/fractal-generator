// «Блеф в покере»: правила покера Куна и обучение без сожалений. Без браузера: tools/poker/check.mjs запускает это в Node.
//
// Карты 1, 2, 3, каждому по одной. Оба кладут в банк по фишке. Первый ставит ещё фишку или пропускает ход.
// На ставку отвечают фишкой или сбрасывают карту. Если первый пропустил, поставить может второй.
// Без ответа банк уходит поставившему, иначе — старшей карте.
//
// Привычки пары — 12 вероятностей, номер = место × 3 + карта (карты здесь от 0 до 2):
//   0–2 первый ставит, 3–5 первый отвечает на ставку, 6–8 второй ставит после пропуска, 9–11 второй отвечает на ставку
(function () {
  'use strict';
  const HABITS = 12, VALUE = -1 / 18, SET = { rate: 0.2, look: 1.5, calm: 0.4 }; // look — на сколько вперёд продлеваются последние уроки, calm — как быстро забываются прежние: по одному уроку привычки дрожат
  const DEALS = [[0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1]];
  // Четыре привычки, в которых прячется блеф: плоскости 0 и 1, у каждой — кто блефует с единицей и кто проверяет двойкой
  const PLANES = [[0, 10], [6, 4]];
  function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // Сожаление: насколько фишка была бы выгоднее пропуска или сброса, для каждой из 12 привычек. p, at — где лежат вероятности
  function regret(p, at, d) {
    d.fill(0);
    for (const [i, j] of DEALS) {
      const s = i > j ? 1 : -1, a = p[at + i], k = p[at + 3 + i], b = p[at + 6 + j], m = p[at + 9 + j];
      d[i] += (m * 2 * s + 1 - m) - (b * (k * 2 * s - 1 + k) + (1 - b) * s);
      d[3 + i] += b * (2 * s + 1);
      d[6 + j] += (1 - a) * (1 - k - k * 2 * s + s);
      d[9 + j] += a * (1 - 2 * s);
    }
    for (let q = 0; q < HABITS; q++) d[q] /= 6;
  }
  // Средний выигрыш первого, в фишках за раздачу
  function value(p, at = 0) {
    let v = 0;
    for (const [i, j] of DEALS) { const s = i > j ? 1 : -1, a = p[at + i], k = p[at + 3 + i], b = p[at + 6 + j], m = p[at + 9 + j]; v += a * (m * 2 * s + 1 - m) + (1 - a) * (b * (k * 2 * s - 1 + k) + (1 - b) * s); }
    return v / 6;
  }
  // Сколько вместе выиграли бы оба, если бы каждый знал привычки другого и отвечал лучшим образом. Ноль — равновесие
  function exploit(p, at = 0) {
    let sum = 0;
    for (let c = 0; c < 3; c++) {
      let bet = 0, call = 0, fold = 0, rest = 0, bet2 = 0, rest2 = 0, call2 = 0, fold2 = 0;
      for (let o = 0; o < 3; o++) {
        if (o === c) continue; const s = c > o ? 1 : -1, b = p[at + 6 + o], m = p[at + 9 + o], a = p[at + o], k = p[at + 3 + o];
        bet += m * 2 * s + 1 - m; rest += (1 - b) * s; call += b * 2 * s; fold -= b;
        bet2 += (1 - a) * (k * 2 * s + 1 - k); rest2 += (1 - a) * s; call2 += a * 2 * s; fold2 -= a;
      }
      sum += Math.max(bet, rest + Math.max(call, fold)) + Math.max(bet2, rest2) + Math.max(call2, fold2);
    }
    return sum / 6;
  }

  // n независимых пар. Привычка — сигмоида накопленного сожаления плюс последние уроки, продлённые вперёд: без этой
  // добавки пары вечно кружили бы вокруг равновесия, а с ней сходятся к нему по спирали
  function school(n, rand) {
    const sum = new Float64Array(n * HABITS), p = new Float64Array(n * HABITS), last = new Float64Array(n * HABITS), from = new Float64Array(n * HABITS), goal = new Float64Array(n * HABITS), d = new Float64Array(HABITS);
    const fresh = () => { for (let i = 0; i < goal.length; i++) goal[i] = (rand() * 2 - 1) * 2.6; };
    const show = () => { for (let i = 0; i < p.length; i++) p[i] = 1 / (1 + Math.exp(-(sum[i] + SET.look * last[i]))); };
    fresh(); sum.set(goal); show();
    return { n, p,
      lesson(rate = SET.rate) {
        const calm = Math.min(1, rate * SET.calm);
        for (let k = 0; k < n; k++) { const at = k * HABITS; regret(p, at, d); for (let q = 0; q < HABITS; q++) { sum[at + q] = Math.max(-9, Math.min(9, sum[at + q] + rate * d[q])); last[at + q] += (d[q] - last[at + q]) * calm; } }
        show();
      },
      // Плавно сменить все привычки: сначала forget(), затем drift(t) с t от 0 до 1
      forget() { fresh(); for (let i = 0; i < sum.length; i++) { from[i] = sum[i] + SET.look * last[i]; last[i] = 0; } },
      drift(t) { t = t * t * (3 - 2 * t); for (let i = 0; i < sum.length; i++) sum[i] = from[i] + (goal[i] - from[i]) * t; show(); },
    };
  }

  // Одна раздача по привычкам пары at. Ходы: { who, kind, habit }, win — кто забрал банк, open — дошло ли до сравнения карт
  function hand(p, at, rand) {
    const cards = DEALS[Math.floor(rand() * 6)], [i, j] = cards, moves = [], better = i > j ? 0 : 1;
    const does = (who, habit, yes, no) => { const go = rand() < p[at + habit]; moves.push({ who, kind: go ? yes : no, habit }); return go; };
    if (does(0, i, 'bet', 'check')) { const go = does(1, 9 + j, 'call', 'fold'); return { cards, moves, win: go ? better : 0, open: go }; }
    if (!does(1, 6 + j, 'bet', 'check')) return { cards, moves, win: better, open: true };
    const go = does(0, 3 + i, 'call', 'fold'); return { cards, moves, win: go ? better : 1, open: go };
  }

  window.POKER = { SET, VALUE, HABITS, PLANES, random, regret, value, exploit, school, hand };
})();
