// «Полковник Блотто»: две сети расставляют войска по холмам и учатся друг против друга прямо во время показа.
// Правила, сеть и обучение — в blotto-net.js. Холмы разыгрываются по очереди, слева направо: так
// видно, где солдат больше и откуда берётся счёт. Ниже — привычки полковников и ход учёбы.
(function () {
  'use strict';
  const { FRAG, NOISE, sprites, strokes, figures, letter, writer, push } = KIT, { TROOPS, BINS } = BLOTTO;
  // Цвет стороны: 0 — верхний полковник, 1 — нижний. Цвета раздвигаются, иначе в блёклых палитрах армии не различить.
  // Сине-жёлтая пара читается как флаг Украины, поэтому рядом с синей армией жёлтая становится малиновой.
  // Если цвета всё равно почти одинаковы, армии бирюзовая и малиновая
  const COLORS = `vec3 pure(vec3 c){ c = max(c, .05); return c/max(c.r, max(c.g, c.b)); }
float gold(vec3 c){ return smoothstep(0., .15, min(c.r, c.g) - c.b); } float blue(vec3 c){ return smoothstep(0., .12, c.b - max(c.r, c.g)); }
vec3 side(float k){ vec3 a = bright(uPhase + .1), b = bright(uPhase + .58), d = b - a; d *= .9/max(length(d), .1); a = pure(a - d); b = pure(b + d);
  float same = smoothstep(.7, .3, length(a - b)); a = mix(a, vec3(.08, 1., .6), same); b = mix(b, vec3(1., .07, .2), same);
  vec3 c = k < .5 ? a : b, o = k < .5 ? b : a; return mix(c, vec3(1., .07, .2), gold(c)*blue(o)); }
`;
  const LONG = 500, MARCH = 0.27, FIGHT = 0.36, OVER = 0.84; // шагов на бой; доли боя: все дошли, разыгрывается первый холм, разыгран последний
  const EVERY = 30;
  const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

  push({ id: 'blotto', name: 'Полковник Блотто', group: 'learn', duration: 75, glow: 0.35 }, {
    // Карта с горизонталями, вокруг каждого холма они сходятся кольцами
    back: [FRAG + NOISE + `uniform float uN, uGap, uTop; void main(){ vec2 u = UV; float h = fbm(u*1.7 + uSeed, 0., 4)*1.5; for (float i = 0.; i < uN; i++) { vec2 d = u - vec2((i - (uN - 1.)*.5)*uGap, uTop); h += .75*exp(-dot(d, d)*160.); }
      float q = h*9., w = fwidth(q) + 1e-4, line = smoothstep(1.4*w, .3*w, abs(fract(q) - .5)); vec3 c = palette(uPhase + .05 + .12*h)*(.03 + .035*h);
      outColor = vec4((c + bright(uPhase + .3)*line*.05)*(1.1 - .5*dot(u, u)), 1.); }`],
    // Холм. vB: чей (−1 — нижний, 0 — ничей, 1 — верхний), вспышка
    hill: sprites(`float r = length(u), a = atan(u.y, u.x), edge = .8 + .035*sin(a*5. + vA.x*40.) + .025*sin(a*3. - vA.x*70.), m = smoothstep(edge + pix, edge - pix, r), own = abs(vB.x);
      vec3 c = mix(bright(uPhase + .3)*.45, side(vB.x > 0. ? 0. : 1.), own); float rim = smoothstep(edge - .13 - pix, edge - .13, r); vec3 col = c*(.14 + .02*own + rim*(.4 + .5*own) + .8*vB.y);
      outColor = vec4(col*m + c*vB.y*.5*smoothstep(1., .75, r), m);`, '', COLORS),
    // Солдат: круглый шлем и щит. vB: сторона, яркость
    man: sprites('float r = length(u), m = smoothstep(.85 + pix, .85 - pix, r); vec3 c = side(vB.x)*(.45 + .55*smoothstep(.9, .1, length(u - vec2(-.25, .3)))); outColor = vec4(c*m*vB.y, m*min(1., vB.y));', '', COLORS),
    // Линии. Второй конец несёт цвет: 0 — обычный, 1 и 2 — стороны; яркость — в первом
    ink: strokes(`vec3 c = vB.w > .5 ? side(vB.w - 1.) : bright(uPhase + .3); outColor = vec4(c*vA.w*cover, cover*min(1., vA.w*1.4));`).map((x, i) => (i ? x : x.replace('void main', COLORS + 'void main'))),
    letter: letter('vB.y > .5 ? mix(side(vB.y - 1.), vec3(1.), .15) : vec3(.86)', COLORS),
  }, (ctx, s) => {
    const own = () => Math.floor(s.rand() * 2 ** 32), seedMap = own(), seedWar = own(), forShow = BLOTTO.random(own()), n = Math.round(s.knob('hills', 4 + Math.floor(s.rand() * 4)));
    const values = BLOTTO.map(BLOTTO.random(seedMap), n), past = () => s.knob('past', BLOTTO.SET.past), rate = () => s.knob('rate', 1), swift = () => s.knob('swift', 1);
    past(); rate(); swift(); // «Параметрам» нужны обычные значения до первого шага
    const W = BLOTTO.war(seedWar, { n, values, past, rate }), all = values.reduce((a, b) => a + b, 0);
    const TOP = 0.125, BELL = -0.205, TALL = 0.017;
    let asp, wide, gap, cell, row, X, R, half, G;
    function fit(a) { // окно изменилось — раскладываем заново
      asp = a; wide = Math.min(asp, 1.95) * 0.95; gap = Math.min(wide / n, 0.36); cell = Math.min(0.0165, gap * 0.8 / 4); row = Math.min(9, Math.max(4, Math.floor(gap * 0.72 / cell)));
      X = values.map((v, f) => (f - (n - 1) / 2) * gap); R = values.map((v) => Math.min(0.026 + v * 0.0035, gap * 0.42)); half = gap * 0.42; G = { x: -Math.min(wide, 1.5) / 2, y: -0.395, w: Math.min(wide, 1.5), h: 0.07 };
    }
    fit(ctx.w / ctx.h);
    const men = figures(ctx, TROOPS * 2), hills = figures(ctx, n), ink = figures(ctx, 2048), words = writer(ctx, wide), say = (text, x, y, h, tint, light, side, most = wide) => words.say(text, x, y, h, tint, light, side, most), owner = new Float32Array(n), log = [];
    const late = Array.from({ length: TROOPS * 2 }, () => forShow()); // кто насколько отстаёт на марше
    let tick = 0, at = 0, plan = null, took = [0, 0], wins = [0, 0, 0], done = 0; // done — сколько холмов уже разыграно
    const step = (OVER - FIGHT) / n, when = (f) => FIGHT + f * step, begin = () => { plan = W.battle(forShow); at = 0; took = [0, 0]; done = 0; };
    const num = (v) => v.toLocaleString('ru'), points = all % 10 === 1 && all % 100 !== 11 ? 'очка' : 'очков';
    function settle(f) { // холм разыгран: очки тому, у кого больше солдат, при равенстве пополам
      const d = plan[0][f] - plan[1][f], v = values[f]; if (d) took[d > 0 ? 0 : 1] += v; else { took[0] += v / 2; took[1] += v / 2; }
      if (++done === n) wins[took[0] > took[1] ? 0 : took[0] < took[1] ? 1 : 2]++;
    }
    function caption() {
      if (at < MARCH) return ['Втайне друг от друга расставляют по 100 солдат', 0];
      if (at < FIGHT) return ['Где солдат больше, тот и заберёт холм', 0];
      if (at < OVER) { const f = Math.min(n - 1, Math.floor((at - FIGHT) / step)), v = values[f], d = f < done ? plan[0][f] - plan[1][f] : 0; return [`Холм за ${v} ${v === 1 ? 'очко' : v < 5 ? 'очка' : 'очков'}: ${plan[0][f]} против ${plan[1][f]}`, d > 0 ? 1 : d < 0 ? 2 : 0]; }
      return took[0] === took[1] ? ['Ничья', 0] : [`${took[0] > took[1] ? 'Верхний' : 'Нижний'} победил: ${num(Math.max(...took))} из ${all} ${points}`, took[0] > took[1] ? 1 : 2];
    }
    begin();
    return {
      fit,
      step() {
        if (tick % EVERY === 0) log.push([W.judge(0), W.judge(1)]);
        W.lesson(); tick++; at += swift() / LONG;
        while (done < n && at >= when(done) + step * 0.6) settle(done);
        if (at >= 1) begin();
        for (let f = 0; f < n; f++) owner[f] += ((f < done ? Math.sign(plan[0][f] - plan[1][f]) : 0) - owner[f]) * 0.12;
      },
      draw(out) {
        ctx.run('back', out.color, { uSeed: s.seed, uN: n, uGap: gap, uTop: TOP });
        let k = 0; const seg = (x, y, u, v, r, light, hue) => { if (k < ink.max) ink.put(k++, x, y, r, light, u, v, r, hue); };

        const L = G.w / 2, big = Math.min(0.062, wide * 0.1), small = Math.min(0.019, wide * 0.04), last = log[log.length - 1] || [0, 0];
        [['Верхний', -1], ['Нижний', 1]].forEach(([name, way], i) => { say(name, way * L, 0.452, big * 0.55, i + 1, 1, way, wide * 0.3); say(`побед: ${num(wins[i])}`, way * L, 0.452 - big * 0.55, small, 0, 0.6, way, wide * 0.3); });
        say(num(took[0]), -big * 0.35, 0.445, big, 1, 1, 1); say(':', 0, 0.45, big, 0, 0.7); say(num(took[1]), big * 0.35, 0.445, big, 2, 1, -1);
        const [line, tint] = caption(); say(line, 0, 0.375, 0.03, tint, 0.95);
        say('Привычки: как часто сюда ставят столько солдат', -L, -0.133, small, 0, 0.65, -1, G.w);
        if (asp > 1.2) say('рамка — идеал по теории', L, -0.133, small, 0, 0.65, 1);
        say('Учёба: чем ниже линия, тем труднее обыграть', -L, G.y + G.h + small, small, 0, 0.65, -1, G.w);

        // Под холмом: высота — как часто туда ставят столько солдат, вправо — больше солдат. Рамка — ответ теории
        for (let f = 0; f < n; f++) {
          const w = half * 2, x0 = X[f] - w / 3, edge = x0 + w / 1.5; seg(x0, BELL, x0 + w, BELL, 0.0007, 0.35, 0);
          W.sides.forEach((sd, i) => {
            const up = i ? -1 : 1, y = (h) => BELL + up * (0.003 + Math.min(2.8, h) * TALL), b = w / BINS; // верхние столбики — верхний полковник
            for (let j = 0; j < BINS; j++) { const h = sd.hist[f][j] * BINS / 1.5; if (h > 0.03) seg(x0 + (j + 0.5) * b, y(0), x0 + (j + 0.5) * b, y(h), b * 0.36, 0.5, i + 1); }
            seg(x0, y(1), edge, y(1), 0.0011, 1.3, 0); seg(edge, y(0), edge, y(1), 0.0011, 1.3, 0);
            if (i && gap > 0.11) { say('0', x0, BELL - 0.063, 0.014, 0, 0.5); say(String(Math.round(W.ceiling[f] * TROOPS)), edge, BELL - 0.063, 0.014, 0, 0.5); }
            const now = x0 + Math.min(1, plan[i][f] / TROOPS / W.ceiling[f] / 1.5) * w; if (at > MARCH * 0.8) seg(now, y(0), now, y(2.8), 0.0011, 1, i + 1); // сколько пришло сейчас
          });
        }

        // Ход учёбы: насколько каждого можно обыграть. Ноль внизу — обыграть нельзя
        const whole = Math.max(150, log.length), every = Math.max(1, Math.ceil(log.length / 260)), gx = (i) => G.x + G.w * i / whole, gy = (v) => G.y + G.h * Math.min(1, Math.max(0, v) / 0.25), over = last[0] > last[1] ? 0 : 1; // чья линия сейчас выше, того число и сверху
        for (const v of [0, 0.125, 0.25]) seg(G.x, gy(v), G.x + G.w, gy(v), 0.0006, v ? 0.12 : 0.4, 0);
        for (const i of [0, 1]) { for (let j = every; j < log.length; j += every) seg(gx(j - every), gy(log[j - every][i]), gx(j), gy(log[j][i]), 0.0017, 0.75, i + 1); if (log.length) seg(gx(log.length - 1), gy(log[log.length - 1][i]), gx(log.length - 1), gy(log[log.length - 1][i]), 0.0045, 1, i + 1); say(`+${Math.round(Math.max(0, last[i]) * 100)}`, gx(log.length - 1) + 0.012, (gy(last[0]) + gy(last[1])) / 2 + (i === over ? 1 : -1) * Math.max(0.011, Math.abs(gy(last[0]) - gy(last[1])) / 2), 0.02, i + 1, 1, -1); }
        ctx.run('ink', out.color, {}, { uState: ink.send() }, { blend: 'over', tris: k * 6 });

        const part = (f) => (at - when(f)) / step; // ход розыгрыша холма: 0 — начали, 1 — перешли к следующему
        for (let f = 0; f < n; f++) { const t = part(f), hot = t > 0 && t < 1 ? Math.sin(t * Math.PI) : 0; hills.put(f, X[f], TOP, 0, R[f] / 0.8 * (1 + 0.12 * hot), owner[f], hot * 0.35, 0, 0); say(String(values[f]), X[f], TOP, R[f] * 1.25, 0, 1.1); }
        ctx.run('hill', out.color, {}, { uState: hills.send() }, { blend: 'over', tris: n * 6 });

        // Солдаты: идут от своего края и встают рядами. На разыгранном холме равные силы гибнут попарно, уцелевшие подступают
        let m = 0;
        for (const i of [0, 1]) {
          const up = i ? -1 : 1, from = i ? 1 : -1, fade = 1 - ease((at - 0.95) / 0.05); let id = i * TROOPS;
          for (let f = 0; f < n; f++) {
            const mine = plan[i][f], foe = plan[1 - i][f], lost = Math.min(mine, foe), tight = Math.min(1, Math.sqrt(row * 8 / Math.max(1, mine))), c = cell * tight, line = Math.floor(row / tight), t = part(f); // большой отряд встаёт плотнее, чтобы не залезть на подписи
            const spot = (q) => [X[f] + (q % line - (line - 1) / 2) * c, TOP + up * (R[f] + 0.018 + Math.floor(q / line) * c)];
            for (let q = 0; q < mine; q++, id++) {
              const [x1, y1] = spot(q), go = ease((at / MARCH - late[id] * 0.35) / 0.65), x0 = from * (asp / 2 + 0.03 + late[id] * 0.25), y0 = TOP + up * (0.06 + 0.15 * (late[id] * 7 % 1));
              let x = x0 + (x1 - x0) * go, y = y0 + (y1 - y0) * go + Math.abs(Math.sin(go * 25 + late[id] * 9)) * 0.004 * (go < 1 ? 1 : 0), size = c * 0.5, light = 1;
              if (t > 0.2) {
                const die = ease((t - 0.2 - (q % line) * 0.015) / 0.4);
                if (q < lost) { y += (TOP - y) * die * 0.55; light = 1 + 4.8 * die * (1 - die); size *= 1 - die; } else { const [x2, y2] = spot(q - lost), j = ease((t - 0.5) / 0.4); x += (x2 - x) * j; y += (y2 - y) * j; }
              }
              men.put(m++, x, y, 0, size * fade, i, light, 0, 0);
            }
            const seen = ease((at - MARCH * 0.9) / 0.04) * fade, won = f < done ? (mine > foe ? 1.2 : mine < foe ? 0.3 : 0.7) : 0.9, tall = R[f] + 0.018 + Math.max(0, Math.ceil(mine / line) - 0.5) * c + 0.022;
            if (seen > 0.01) say(String(mine), X[f], TOP + up * tall, Math.min(0.032, gap * 0.4) * (won > 1 ? 1.2 : 1), i + 1, won * seen); // сколько солдат пришло
          }
        }
        ctx.run('man', out.color, {}, { uState: men.send() }, { blend: 'over', tris: m * 6 });
        words.draw('letter', out.color);
      },
      facts: () => {
        const pts = (v) => (Math.max(0, v) * 100).toFixed(1).replace('.', ','), [a, b] = log.length ? log[log.length - 1] : [0, 0];
        const army = (i, label, v) => `${label} полковник: побед ${num(wins[i])}, лучший ответ обыграл бы его на ${pts(v)} очка из 100`;
        return [army(0, 'Верхний', a), army(1, 'Нижний', b), `Очки холмов: ${values.join(', ')}; счёт этого боя ${num(took[0])}\u00a0:\u00a0${num(took[1])}`, `${rate() < 0.05 ? 'Обучение остановлено' : 'Сети учатся'}, уроков ${num(W.age)}`];
      },
    };
  });
})();
