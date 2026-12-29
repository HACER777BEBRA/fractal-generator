// «Коммивояжёр»: как обойти все города кратчайшим путём. Клубок распутывает имитация отжига.
// Города, маршрут и сам отжиг — в route-solver.js. Щелчок добавляет город.
(function () {
  'use strict';
  const { FRAG, sprites, strokes, figures, push } = KIT, HOT = 2, COLD = 0.02, TRIES = 6, REST = 420, MAX = 520; // жар в начале и в конце, в средних расстояниях между городами; попыток на город за шаг; шагов отдыха

  push({ id: 'salesman', name: 'Коммивояжёр', group: 'geometry', duration: 45, glow: 0.5 }, {
    // Жар виден только по фону: он чуть теплее, пока маршрут перестраивается
    back: [FRAG + `uniform float uHeat; void main(){ outColor = vec4(mix(palette(uPhase + .05), vec3(.9, .25, .06), .6*uHeat)*(.02 + .03*uHeat)*exp(-dot(UV, UV)), 1.); }`],
    // Дороги одного цвета, бегущий огонёк белый: его отмечает второй конец
    road: strokes('vec3 c = vB.w > .5 ? vec3(1.) : bright(uPhase + .3); outColor = vec4(c*vA.w*cover, cover*min(1., vA.w));'),
    town: sprites('float r = length(u), m = smoothstep(.62 + pix, .62 - pix, r); outColor = vec4(vec3(.9)*m, m);'),
  }, (ctx, s) => {
    const own = () => ROUTE.random(Math.floor(s.rand() * 2 ** 32)), forMap = own(), forHeat = own(), forCalm = own(), asp = ctx.w / ctx.h, tall = asp < 1, W = Math.min(asp * 0.44, 0.95), H = 0.42;
    const count = Math.round(s.knob('towns', Math.round((180 + s.rand() * 140) * (tall ? 0.6 : 1)))), long = () => s.knob('long', 28);
    long();
    let P, unit, table, hot, calm, greedy, part, rest, mess;
    const roads = new Map(), web = figures(ctx, 3600), dots = figures(ctx, MAX), glow = new Float32Array(MAX);
    const plan = () => { unit = Math.sqrt(4 * W * H / P.length); table = ROUTE.table(P); greedy = ROUTE.measure(P, ROUTE.greedy(P)); };
    function begin() {
      P = ROUTE.cities(forMap, count, W, H); plan(); const any = P.map((_, i) => i); mess = ROUTE.measure(P, any);
      hot = ROUTE.solver(P, any, forHeat, table); calm = ROUTE.solver(P, any, forCalm, table); part = 0; rest = 0; roads.clear();
    }
    // Новый город встаёт туда, где крюк короче всего
    function insert(tour, c) { let best = 0, least = 1e9; for (let i = 0; i < tour.length; i++) { const a = tour[i], b = tour[(i + 1) % tour.length], q = ROUTE.between(P, a, c) + ROUTE.between(P, c, b) - ROUTE.between(P, a, b); if (q < least) { least = q; best = i + 1; } } tour.splice(best, 0, c); return tour; }
    const heat = () => unit * HOT * Math.pow(COLD / HOT, part);
    begin();
    return {
      tap(x, y) {
        if (Math.abs(x) > W || Math.abs(y) > H || P.length >= MAX || P.some((p) => Math.hypot(p[0] - x, p[1] - y) < 0.008)) return;
        const c = P.length, a = Array.from(hot.order), b = Array.from(calm.order); P.push([x, y]); plan(); glow[c] = 1;
        hot = ROUTE.solver(P, insert(a, c), forHeat, table); calm = ROUTE.solver(P, insert(b, c), forCalm, table); part = Math.min(part, 0.55); rest = 0; // чуть подогреваем, чтобы маршрут мог перестроиться
      },
      step() {
        if (part < 1) { hot.work(heat(), P.length * TRIES); calm.work(0, P.length * TRIES); part = Math.min(1, part + 1 / (long() * 60)); } else { if (!rest) { hot.work(0, P.length * 200); hot.fix(); } if (++rest > REST) begin(); }
        for (let i = 0; i < P.length; i++) glow[i] *= 0.97;
        // Дороги проступают и тают плавно, иначе в жару всё мигает
        const n = P.length, o = hot.order, now = tickRoads(o, n); for (const [k, v] of roads) { const to = now.has(k) ? 1 : 0, q = v + (to - v) * (part < 0.5 ? 0.12 : 0.2); if (!to && q < 0.03) roads.delete(k); else roads.set(k, q); }
      },
      draw(out) {
        const n = P.length, warm = part < 1 ? 1 - part : 0;
        ctx.run('back', out.color, { uHeat: warm * warm });
        let k = 0; for (const [key, v] of roads) { if (k >= web.max) break; const a = P[Math.floor(key / 1000)], b = P[key % 1000]; if (!a || !b) continue; web.put(k++, a[0], a[1], 0.0016, 0.75 * v * v, b[0], b[1], 0.0016, 0); }
        // Готово: маршрут один раз обводит белая линия
        if (rest) {
          const full = hot.length, run = (rest / REST) * 1.12 * full; let at = 0;
          for (let i = 0; i < n; i++) { const a = P[hot.order[i]], b = P[hot.order[(i + 1) % n]], d = ROUTE.between(P, hot.order[i], hot.order[(i + 1) % n]), f = Math.min(1, (run - at) / d); if (f <= 0) break; if (k < web.max) web.put(k++, a[0], a[1], 0.0022, 1, a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 0.0022, 1); at += d; }
        }
        ctx.run('road', out.color, {}, { uState: web.send() }, { blend: 'over', tris: k * 6 });
        for (let i = 0; i < n; i++) dots.put(i, P[i][0], P[i][1], 0, (0.0055 + 0.008 * glow[i]) * Math.min(1.2, Math.sqrt(250 / n)), 0, 0, 0, 0);
        ctx.run('town', out.color, {}, { uState: dots.send() }, { blend: 'over', tris: n * 6 });
      },
      facts: () => {
        const than = (v) => { const d = Math.round((v / greedy - 1) * 100); return d > 0 ? `на ${d} % длиннее жадного пути` : d < 0 ? `на ${-d} % короче жадного пути` : 'вровень с жадным путём'; };
        return [`Городов: ${P.length}, ${part < 1 ? `остыло на ${Math.round(part * 100)} %` : 'маршрут готов'}`, `Отжиг: ${than(hot.length)}`, `Только улучшения, без риска: ${than(calm.length)}`, `Сначала маршрут был длиннее нынешнего в ${(mess / hot.length).toFixed(1).replace('.', ',')} раза`];
      },
    };
    function tickRoads(o, n) { const now = new Set(); for (let i = 0; i < n; i++) { const a = o[i], b = o[i + 1 === n ? 0 : i + 1], k = a < b ? a * 1000 + b : b * 1000 + a; now.add(k); if (!roads.has(k)) roads.set(k, 0); } return now; }
  });
})();
