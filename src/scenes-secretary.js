// «Разборчивая невеста»: скольких женихов пропустить, чтобы потом взять лучшего. Правило и теория — в secretary-solver.js.
// Вверху одна очередь подробно, внизу та же ось — сколько пропустить. Каждая очередь падает вниз отрезком
// порогов, при которых она выиграна, и отрезки складываются в холм. Щелчок ставит порог.
(function () {
  'use strict';
  const { FRAG, NOISE, sprites, strokes, figures, push } = KIT;
  const ROW = 0.085, LOW = 0.085, HIGH = 0.31, BASE = -0.43, PEAK = 0.33; // где стоят женихи, рост худшего и лучшего, дно и вершина холма
  const FALL = 75, DROPS = 200, SOFT = 40; // шагов падает отрезок; сколько их видно сразу; SOFT не даёт холму скакать, пока очередей мало
  const GOLD = 2, WHITE = 3; // вместо сдвига цвета
  const INK = 'vec3 ink(float k){ return k > 2.5 ? vec3(1.) : k > 1.5 ? vec3(1., .74, .22) : bright(uPhase + k); }\n';
  const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  const inked = ([f, v]) => [f.replace('void main', INK + 'void main'), v];

  push({ id: 'secretary', name: 'Разборчивая невеста', group: 'chance', duration: 50, glow: 0.45 }, {
    // Фон и холм. Слои холма повторяют его форму и медленно оседают
    back: [FRAG + NOISE + INK + `uniform sampler2D uHill; uniform float uW, uCell, uN, uSkip;
      float top(float x){ float t = clamp((x + uW)/uCell, 0., uN - 1.); int i = int(t), j = min(i + 1, int(uN) - 1); return mix(texelFetch(uHill, ivec2(i, 0), 0).r, texelFetch(uHill, ivec2(j, 0), 0).r, fract(t)); }
      void main(){ vec2 u = UV; float n = fbm(u*1.6 + uSeed, uTime*.03, 4);
        vec3 c = palette(uPhase + .05 + .1*n)*(.035 + .03*n)*(1.2 - dot(u, u));
        float in1 = smoothstep(-uW - uCell*.5, -uW, u.x)*smoothstep(uW - uCell*.5, uW - uCell, u.x), h = top(u.x)*in1, y = u.y - ${BASE}, pix = 1./uRes.y;
        c += bright(uPhase + .3)*.012*smoothstep(uSkip + pix, uSkip - pix, u.x)*step(-uW - uCell*.5, u.x)*step(0., u.y - ${BASE})*smoothstep(.47, .3, u.y); // пропущенные
        if (y > 0. && h > 1e-4) { float v = y/h, q = v*11. + .5*n + uTime*.12 + .25*noise(vec3(u.x*9., v*3., uTime*.1)), w = fwidth(q) + 1e-3, f = fract(q), in2 = smoothstep(h + pix, h - pix, y);
          float line = smoothstep(0., .5, f)*smoothstep(1., 1. - max(w, .12), f); vec3 k = mix(palette(uPhase + .55), bright(uPhase + .3 + .12*v), .35 + .5*v);
          c = mix(c, k*(.08 + .34*v*v + line*(.05 + .22*v))*(1. + .5*uBass), in2*.95); }
        c += bright(uPhase + .4)*(.35*exp(-abs(y - h)*130.) + .07*exp(-abs(y - h)*22.))*in1*step(0., y)*smoothstep(0., .02, h);
        outColor = vec4(c, 1.); }`],
    // Линии и отрезки: яркость в первом конце, цвет во втором
    ink: inked(strokes('outColor = vec4(ink(vB.w)*vA.w*cover, cover*min(1., vA.w));')),
    // Тело: сужается к плечам, снизу темнее
    body: inked(strokes('float round = 1. - .55*pow(dist/max(r, 1e-6), 2.); vec3 c = ink(vB.w)*vA.w*(.45 + .55*way)*round; float a = cover*min(1., vA.w*3. + .3); outColor = vec4(c*a, a);')),
    head: sprites('float r = length(u), m = smoothstep(.9 + pix, .9 - pix, r)*min(1., vB.y*3. + .3); vec3 c = ink(vB.x)*vB.y*(.55 + .6*smoothstep(1.1, 0., length(u - vec2(-.3, .35)))); outColor = vec4(c*m, m);', '', INK),
    // Корона (vB.x = 0), кольцо (1) или точка (2). vB.y — яркость, vB.z — цвет
    mark: sprites(`float m; if (vB.x < .5) { float t = abs(fract(u.x*1.5 + .5) - .5)*2., up = .75 - 1.0*t + .15*(1. - abs(u.x)); m = smoothstep(up + pix, up - pix, u.y)*smoothstep(-.6 - pix, -.6 + pix, u.y)*smoothstep(.95 + pix, .95 - pix, abs(u.x)); }
      else { float r = length(u), w = max(.06, 1.5*pix); m = vB.x < 1.5 ? smoothstep(w, 0., abs(r - .85)) : smoothstep(.8 + pix, .8 - pix, r); }
      outColor = vec4(ink(vB.z)*m*vB.y, m*min(1., vB.y));`, '', INK),
  }, (ctx, s) => {
    const own = () => SECRETARY.random(Math.floor(s.rand() * 2 ** 32)), forShow = own(), forRain = own();
    const n = Math.round(s.knob('count', Math.round((24 + s.rand() * 16) * (ctx.w < ctx.h ? 0.6 : 1)))), skip = () => s.knob('skip', 0.37), swift = () => s.knob('swift', 1);
    swift();
    let asp, W, cell, fat, lineX = null; const fit = (a) => { asp = a; W = Math.min(asp * 0.45, 0.8); cell = 2 * W / n; fat = Math.min(cell, 0.05); lineX = null; }; fit(ctx.w / ctx.h); // окно изменилось — раскладываем заново
    const theory = SECRETARY.theory(n), top = SECRETARY.best(theory), scale = PEAK / theory[top];
    const X = (i) => -W + (i + 0.5) * cell, edge = (r) => -W + r * cell, tall = (q) => LOW + (HIGH - LOW) * q / (n - 1); // жених стоит посередине клетки, порог — на её левом краю
    const count = new Float64Array(n), hill = new Float32Array(n * 4), uHill = ctx.data(n, 1, hill), spare = new Uint8Array(n);
    const ink = figures(ctx, 600), bodies = figures(ctx, n), heads = figures(ctx, n), marks = figures(ctx, 16);
    let asked = skip(), r = 0, seen = 0, tick = 0, debt = 0, at = 0, line, took, best, span, sent, drops = [], good = 0, shown = 0;
    const level = (i) => count[i] / (seen + SOFT) * scale, inside = (v) => Math.min(n - 1, Math.max(0, Math.round(v)));
    // Отрезок засчитывается, когда долетит. Если дождь слишком густой, лишние засчитываются сразу
    function land([a, b]) { for (let i = a; i <= b; i++) count[i]++; seen++; }
    function drop(w, bright, late) { if (drops.length < DROPS) drops.push({ w, bright, t: -late }); else land(w); }
    const pace = 250 / n, WALK = 40; // шагов между женихами и сколько идёт каждый
    let chose, open, over; // шаги: выбор сделан, открылись остальные, конец
    function begin() { line = SECRETARY.queue(forShow, n); restart(); }
    function restart() { took = SECRETARY.pick(line, r); best = line.indexOf(n - 1); span = SECRETARY.wins(line); at = 0; sent = false; chose = took * pace + WALK; open = chose + 45; over = open + 170; }
    const set = (v) => { v = inside(v); if (v !== r) { r = v; restart(); } };
    r = inside(asked * n); begin();
    return {
      fit,
      tap(x) { if (Math.abs(x) < W + cell) set((x + W) / cell); },
      step() {
        if (skip() !== asked) { asked = skip(); set(asked * n); }
        const fast = swift(); tick += fast; at += fast;
        if (!sent && at >= open + 45) { sent = true; drops.push({ w: span, bright: 1, t: 0 }); shown++; if (took === best) good++; }
        if (at >= over) begin();
        // Дождь: сначала отрезок в секунду, через полминуты — сотни
        for (debt += fast * Math.min(8, 0.016 * Math.exp(tick / 270)); debt >= 1; debt--) { const w = SECRETARY.wins(SECRETARY.queue(forRain, n, spare)); if (debt < 2) drop(w, 0.4, forRain() * 8); else land(w); }
        drops = drops.filter((d) => { d.t += fast; if (d.t < FALL) return true; land(d.w); return false; });
      },
      draw(out) {
        for (let i = 0; i < n; i++) hill[i * 4] = level(i); ctx.write(uHill, hill);
        lineX = lineX === null ? edge(r) : lineX + (edge(r) - lineX) * 0.2;
        ctx.run('back', out.color, { uSeed: s.seed, uW: W, uCell: cell, uN: n, uSkip: lineX }, { uHill });
        let k = 0, m = 0; const seg = (x, y, u, v, w, light, hue) => { if (k < ink.max && light > 0.003) ink.put(k++, x, y, w, light, u, v, w, hue); }, mark = (kind, x, y, size, light, hue) => { if (m < marks.max) marks.put(m++, x, y, 0, size, kind, light, hue, 0); };

        // Теория и её вершина
        for (let i = 1; i < n; i++) seg(edge(i - 1), BASE + theory[i - 1] * scale, edge(i), BASE + theory[i] * scale, 0.0009, 0.55, WHITE);
        mark(1, edge(top), BASE + PEAK, 0.013, 0.9, WHITE);
        seg(-W - cell / 2, BASE, W - cell / 2, BASE, 0.0008, 0.3, 0.3);
        // Порог связывает очередь с кривой
        const cross = lineX + W, i0 = Math.min(n - 1, Math.max(0, Math.floor(cross / cell))), f = Math.max(0, cross / cell - i0), yc = BASE + level(i0) * (1 - f) + level(Math.min(n - 1, i0 + 1)) * f;
        seg(lineX, BASE, lineX, ROW + HIGH + 0.04, 0.0012, 0.55, 0.1); mark(2, lineX, yc, 0.0085, 1.1, WHITE);

        // Отрезки падают с ускорением и ложатся на холм
        for (const d of drops) {
          if (d.t < 0) continue; const t = d.t / FALL, [a, b] = d.w, from = ROW - 0.02; let rest = 0; for (let i = a; i <= b; i++) rest = Math.max(rest, level(i));
          const y = from + (BASE + rest - from) * t * t, x0 = edge(a) - cell * 0.38, x1 = edge(b) + cell * 0.38, on = Math.min(1, t * 8);
          seg(x0, y, x1, y, d.bright === 1 ? 0.0032 : 0.0015, d.bright * on, d.bright === 1 ? GOLD : 0.3);
        }

        // Очередь
        const out1 = 1 - ease((at - over + 25) / 25), shut = ease((at - open) / 30); let holder = -1, c = 0;
        for (let i = 0; i < r && at >= i * pace + WALK; i++) if (holder < 0 || line[i] > line[holder]) holder = i; // самый высокий из пропущенных
        for (let i = 0; i < n; i++) {
          const late = i > took, start = late ? open + (i - took) * Math.min(1.2, 30 / n) : i * pace, go = ease((at - start) / (late ? 25 : WALK)), h = tall(line[i]);
          seg(X(i), ROW, X(i), ROW, 0.0013, 0.35, 0.3); // место в очереди
          if (go <= 0) continue;
          const here = go >= 1;
          const x = late ? X(i) : X(i) + (asp / 2 + 0.05 - X(i)) * (1 - go), hop = late || here ? 0 : Math.abs(Math.sin((1 - go) * 14)) * 0.008, grow = late ? go : 1;
          let light = late ? 0.16 : i < r ? 0.8 - 0.55 * ease((at - start - WALK) / 30) : 0.75 - 0.5 * ease((at - start - WALK) / 30), hue = 0.55;
          if (i === took && at > chose) { const e = ease((at - chose) / 15), miss = took === best ? 0 : shut; light = 0.75 + 0.6 * e - 1.0 * miss; hue = GOLD; }
          if (i === best && at > open) { light += (1.25 - light) * shut; if (shut > 0.4 && took !== best) hue = 0.1; }
          if (i === holder) light = Math.max(light, 0.6);
          const y = ROW + hop, hr = fat * 0.27, neck = Math.max(0.012, h * grow - hr * 2.1); light *= out1;
          bodies.put(c, x, y + fat * 0.3, fat * 0.36, light, x, y + neck, fat * 0.15, hue); heads.put(c++, x, y + neck + hr * 1.1, 0, hr / 0.9, hue, light * 1.1, 0, 0);
          if (i === best && shut > 0) { const w = Math.max(0.012, fat * 0.4); mark(0, x, ROW + h + w * (0.9 + 2 * (1 - shut)), w, shut * out1 * 1.2, GOLD); }
          if (i === took && at > open && took === best) for (const q of [0, 14, 28]) { const z = (at - open - 20 - q) / 60; if (z > 0 && z < 1) mark(1, x, ROW + h, 0.02 + 0.17 * z, (1 - z) * 0.8, GOLD); }
        }
        // Планка: рост лучшего из пропущенных. Тянется вправо за каждым, кого с ней сравнивают
        if (holder >= 0) { const now = Math.min(took, Math.max(holder, Math.floor((at - WALK) / pace))); const bar = ROW + tall(line[holder]); seg(X(holder), bar, Math.max(X(holder), X(now) + cell * 0.5), bar, 0.0013, 0.95 * out1, 0.1); }
        ctx.run('ink', out.color, {}, { uState: ink.send() }, { blend: 'over', tris: k * 6 });
        if (c) { ctx.run('body', out.color, {}, { uState: bodies.send() }, { blend: 'over', tris: c * 6 }); ctx.run('head', out.color, {}, { uState: heads.send() }, { blend: 'over', tris: c * 6 }); }
        ctx.run('mark', out.color, {}, { uState: marks.send() }, { blend: 'over', tris: m * 6 });
      },
      facts: () => {
        const pc = (v) => `${(v * 100).toFixed(1).replace('.', ',')} %`;
        return [`Женихов: ${n}, первых пропускаем: ${r}`, `Лучший достаётся в ${seen ? pc(count[r] / seen) : '—'} очередей, по теории — в ${pc(theory[r])}`, `Выгоднее всего пропустить ${top}: удача в ${pc(theory[top])}`, `Проверено очередей: ${seen.toLocaleString('ru')}${shown ? `, показано подробно: ${shown}, удачно: ${good}` : ''}`];
      },
    };
  });
})();
