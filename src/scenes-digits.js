// «Сеть учит цифры»: видно, как примеры бегут по связям, как ошибка возвращается назад и как веса складываются в штрихи.
// Сама сеть, примеры и ход урока — в digits-net.js. Человек может нарисовать свою цифру и подсказать верный ответ.
(function () {
  'use strict';
  const { FRAG, HEAD, NOISE, sprites, strokes, figures, push } = KIT, { SIDE, IN, HIDDEN, OUT, NOT, TIMES } = DIGITS;
  const NAMES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 'не цифра'], STAGES = { before: 'кое-что умеет', shake: 'настройку сбивают', learn: 'учится', exam: 'экзамен' };
  const LINKS = 3, MINIS = 6, SEGMENTS = 14, PAUSE = 150; // самых сильных связей с картинкой у нейрона; прошлых примеров; отрезков в нити; через сколько шагов новый штрих начинает новый рисунок
  const COLORS = 'uniform sampler2D uPix; vec3 plus(){ return bright(uPhase + .1); } vec3 minus(){ return bright(uPhase + .58); } vec3 wrong(){ return bright(uPhase + .35); } vec3 signed(float v){ return v > 0. ? plus() : minus(); }\n';
  const BOX = 'float box = max(abs(u.x), abs(u.y)); ';

  // Где что стоит. Широкое окно — слева направо, узкое — сверху вниз
  function layout(asp) {
    const neurons = [], answers = [], minis = [];
    if (asp >= 1.15) {
      const half = Math.min(asp, 1.9) / 2, x = half * 0.94 - 0.2, pad = { x: -x - 0.03, y: 0.17, r: 0.2 }, right = x + 0.02;
      const step = Math.min(0.135, (right - pad.x - 0.36) / 4), mid = (pad.x + 0.2 + right) / 2 - 0.02;
      for (let j = 0; j < HIDDEN; j++) neurons.push([mid + (j % 4 - 1.5) * step, 0.37 - Math.floor(j / 4) * 0.135]);
      for (let o = 0; o < OUT; o++) answers.push([right, 0.4 - o * 0.077]);
      for (let i = 0; i < MINIS; i++) minis.push([pad.x - 0.17 + i * 0.068, -0.075]);
      return { wide: true, pad, neurons, answers, minis, tile: step * 0.41, glyph: 0.026, bar: 0.14, mini: 0.028, graph: { x: pad.x - 0.2, y: -0.32, w: 0.4, h: 0.17 } };
    }
    const k = Math.min(asp, 0.8), pad = { x: 0, y: 0.29, r: Math.min(0.14, k * 0.36) }, step = Math.min(0.078, k * 0.155), gap = Math.min(k * 0.095, 0.07);
    for (let j = 0; j < HIDDEN; j++) neurons.push([(j % 6 - 2.5) * step * Math.min(1.4, k / 0.46), 0.045 - Math.floor(j / 6) * 0.074]);
    for (let o = 0; o < OUT; o++) answers.push([(o - 4.5) * gap, -0.315]);
    for (let i = 0; i < MINIS; i++) minis.push([(i - 2.5) * 0.048, pad.y - pad.r - 0.03]);
    return { wide: false, pad, neurons, answers, minis, tile: Math.min(step, 0.074) * 0.42, glyph: gap * 0.3, bar: 0.05, mini: 0.02, graph: { x: -k * 0.44, y: -0.415, w: k * 0.88, h: 0.05 } };
  }

  push({ id: 'digits', name: 'Сеть учит цифры', group: 'learn', duration: 50, pen: 'нарисуйте цифру в квадрате' }, {
    back: [FRAG + NOISE + 'void main(){ float n = fbm(UV*1.6 + uSeed, uTime*.03, 4); outColor = vec4(palette(uPhase + .05 + .1*n)*(.03 + .03*n)*(1.1 - .6*dot(UV, UV)), 1.); }'],
    // Нить: вес — толщина и цвет, по ней вперёд бежит сигнал, назад — ошибка
    link: [FRAG + COLORS + `flat in vec4 vB; in float vWay, vSide, vR; uniform float uGo, uBack; void main(){
        float pix = 1./uRes.y, edge = smoothstep(vR + pix, vR - pix, abs(vSide)), slim = min(1., abs(vB.x));
        float f = vWay - (uGo - vB.w), b = vWay - (2. - uBack - vB.w), on = exp(-f*f*70.)*vB.y, bad = exp(-b*b*70.)*vB.z;
        vec3 c = signed(vB.x)*(.05 + .4*slim*slim + 1.5*on) + wrong()*bad*1.6; float a = edge*min(1., .12 + .7*slim + on + bad); outColor = vec4(c*edge, a*.6); }`,
      HEAD + `uniform sampler2D uState; uniform float uWide; flat out vec4 vB; out float vWay, vSide, vR;
      void main(){ const int N = ${SEGMENTS}; int id = gl_VertexID/(N*6), v = gl_VertexID % (N*6), k = v % 6; ivec2 at = ivec2(id % 256*2, id/256); vec4 A = texelFetch(uState, at, 0); vB = texelFetch(uState, at + ivec2(1,0), 0);
        float t = float(v/6 + (k == 1 || k == 2 || k == 4 ? 1 : 0))/float(N), side = k == 2 || k == 4 || k == 5 ? 1. : -1.; vec2 a = A.xy, d = A.zw, h = uWide > .5 ? vec2((d.x - a.x)*.5, 0.) : vec2(0., (d.y - a.y)*.5), b = a + h, c = d - h; float q = 1. - t;
        vec2 p = q*q*q*a + 3.*q*q*t*b + 3.*q*t*t*c + t*t*t*d, way = normalize(3.*q*q*(b - a) + 6.*q*t*(c - b) + 3.*t*t*(d - c) + 1e-6);
        vR = .0006 + .0032*min(1.3, abs(vB.x)) + .0012*max(vB.y, vB.z); float r = vR + 1.5/uRes.y; vSide = side*r; vWay = t; gl_Position = vec4((p + vec2(-way.y, way.x)*vSide)*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); }`],
    // Картинка 14 × 14. vB: место в текстуре, видимость клеток, рамка (0 — обычная, 1 — верно, −1 — ошибка), яркость
    pixels: sprites(BOX + `vec2 q = vec2(u.x, -u.y)*.5 + .5, c = q*${SIDE}., f = abs(fract(c) - .5); ivec2 i = ivec2(clamp(c, 0., ${SIDE - 1}.)); float v = texelFetch(uPix, ivec2(int(vB.x)*${SIDE} + i.x, i.y), 0).r*vB.y, wide = pix*${SIDE / 2}.;
      float cell = smoothstep(.46 + wide, .46 - wide, max(f.x, f.y)); vec3 k = bright(uPhase + .15);
      vec3 col = palette(uPhase + .05)*.05 + k*cell*(.018 + .85*v); float rim = smoothstep(1. - max(.025, 2.*pix) - pix, 1. - max(.025, 2.*pix), box); vec3 e = vB.z > 0. ? plus() : vB.z < 0. ? wrong() : k*.35;
      outColor = vec4(mix(col, e, rim)*vB.w, .94*vB.w); if (box > 1.) outColor = vec4(0);`, '', COLORS),
    // Нейрон: картинка его весов. vB: номер, отклик, ошибка
    neuron: sprites(BOX + `vec2 c = (vec2(u.x, -u.y)*.5 + .5)*${SIDE}. - .5, i = floor(c), f = smoothstep(0., 1., c - i); float s[4];
      for (int k = 0; k < 4; k++) { ivec2 o = ivec2(clamp(i + vec2(k & 1, k >> 1), 0., ${SIDE - 1}.)); s[k] = texelFetch(uPix, ivec2(int(vB.x)*${SIDE} + o.x, o.y), 0).r; }
      float v = mix(mix(s[0], s[1], f.x), mix(s[2], s[3], f.x), f.y), rim = smoothstep(.9 - pix, .9, box), on = abs(vB.y);
      vec3 col = palette(uPhase + .05)*.04 + signed(v)*min(1., pow(abs(v), 1.3))*(.45 + .4*on); col = mix(col, signed(vB.y)*(.08 + 1.1*on*on) + wrong()*vB.z, rim); outColor = vec4(col, 1.);`, '', COLORS),
    // Знаки, столбики, график и след руки. Второй конец несёт цвет: 0 — обычный, 1 — главный, 2 — ошибка; яркость — в первом
    ink: strokes('vec3 c = vB.w > 1.5 ? bright(uPhase + .35) : vB.w > .5 ? bright(uPhase + .1) : bright(uPhase + .15); outColor = vec4(c*vA.w*cover, cover*min(1., vA.w*1.5));'),
  }, (ctx, s) => {
    const own = () => DIGITS.random(Math.floor(s.rand() * 2 ** 32)), forCourse = own(), forShow = own(), forMine = own(), asp = ctx.w / ctx.h, L = layout(asp);
    const C = DIGITS.course(forCourse, { shake: s.knob('shake', 1), rate: () => s.knob('rate', 1) }), { net } = C;
    s.knob('rate', 1); // «Параметрам» нужно обычное значение до первого шага
    const links = Array.from({ length: HIDDEN * LINKS }, () => [L.pad.x, L.pad.y, 0, 0]), web = figures(ctx, HIDDEN * (LINKS + OUT)), squares = figures(ctx, MINIS + 1), tiles = figures(ctx, HIDDEN), ink = figures(ctx, 2560);
    const pix = new Float32Array(SIDE * (MINIS + 1) * SIDE * 4), pixels = ctx.data(SIDE * (MINIS + 1), SIDE, pix), pic = new Float32Array(SIDE * HIDDEN * SIDE * 4), weights = ctx.data(SIDE * HIDDEN, SIDE, pic);
    const seen = new Float32Array(OUT), loud = new Float32Array(HIDDEN), blame = new Float32Array(HIDDEN);
    let tick = 0, from = 0, long = 120, now = null, past = [], wish = -1, judged = false, answer = NOT;
    let mine = null, line = null, lifted = -1e9, touched = -1e9; // рисунок человека { strokes, pix, label }, штрих под рукой, когда отпустили и когда трогали

    const put = (slot, from) => { for (let i = 0; i < IN; i++) pix[(Math.floor(i / SIDE) * SIDE * (MINIS + 1) + slot * SIDE + i % SIDE) * 4] = from[i]; };
    function begin() {
      if (now && !now.mine && judged) past = [{ pix: now.pix, ok: answer === now.label }, ...past].slice(0, MINIS);
      if (mine) now = { ...mine, mine: true };
      else if (wish >= 0) { now = DIGITS.example(forMine, wish); wish = -1; }
      else now = C.stage === 'learn' && C.last ? C.last : DIGITS.example(forShow); // во время учёбы показываем пример, на котором сеть учится прямо сейчас
      from = tick; judged = false; long = C.stage === 'learn' ? Math.round(110 - 60 * Math.min(1, C.part * 3)) : 120;
      seen.fill(0);
    }
    function trace() { // самые сильные связи каждого нейрона с картинкой
      const { w } = net;
      for (let j = 0; j < HIDDEN; j++) {
        const at = j * (IN + 1), best = [];
        for (let i = 0; i < IN; i++) { const v = Math.abs(w[at + i]); if (best.length < LINKS || v > Math.abs(w[at + best[LINKS - 1]])) { best.push(i); best.sort((a, b) => Math.abs(w[at + b]) - Math.abs(w[at + a])); best.length = Math.min(best.length, LINKS); } }
        best.sort((a, b) => a - b).forEach((i, k) => {
          const l = links[j * LINKS + k], r = L.pad.r, x = L.pad.x + ((i % SIDE + 0.5) / SIDE * 2 - 1) * r, y = L.pad.y - ((Math.floor(i / SIDE) + 0.5) / SIDE * 2 - 1) * r;
          l[0] += (x - l[0]) * 0.15; l[1] += (y - l[1]) * 0.15; l[2] += (w[at + i] / 0.6 - l[2]) * 0.15; l[3] = now ? now.pix[i] : 0;
        });
      }
    }
    const inside = (x, y, p, r) => Math.abs(x - p[0]) < r && Math.abs(y - p[1]) < r;
    const cross = [L.pad.x + L.pad.r, L.pad.y + L.pad.r];
    function redraw() { mine = { strokes: mine.strokes, pix: DIGITS.raster(mine.strokes, new Float32Array(IN)) }; now = { ...mine, mine: true }; }

    return {
      warm: [C.WARM, (i) => C.warm(i)],
      step() {
        C.step(forMine); tick++;
        if (!now || tick - from >= long) { if (!line) begin(); }
        if (tick % 3 === 0) trace();
      },
      draw(out) {
        if (!now) begin();
        const { w, n1, h, p } = net, f = (tick - from) / long, go = f / 0.45 * 2.4 - 0.1, back = now.label === undefined ? -1 : (f - 0.52) / 0.45 * 2.4 - 0.1;
        answer = net.ask(now.pix);
        if (go > 1.8 || line) judged = true;
        for (let o = 0; o < OUT; o++) seen[o] += ((judged ? p[o] : 0) - seen[o]) * 0.2;
        blame.fill(0);
        if (now.label !== undefined) for (let j = 0; j < HIDDEN; j++) { for (let o = 0; o < OUT; o++) blame[j] += (p[o] - (o === now.label ? 1 : 0)) * w[n1 + o * (HIDDEN + 1) + j]; blame[j] = Math.min(1, Math.abs(blame[j] * (1 - h[j] * h[j]))); }
        for (let j = 0; j < HIDDEN; j++) loud[j] += ((go > 0.8 || line ? h[j] : 0) - loud[j]) * 0.25;

        ctx.run('back', out.color, { uSeed: s.seed });
        let n = 0;
        links.forEach((l, i) => { const j = Math.floor(i / LINKS), [x, y] = L.neurons[j]; web.put(n++, l[0], l[1], x, y, l[2], l[3] * Math.min(1, Math.abs(l[2]) * 1.5), blame[j], 0); });
        for (let o = 0; o < OUT; o++) for (let j = 0; j < HIDDEN; j++) {
          const v = w[n1 + o * (HIDDEN + 1) + j], [x, y] = L.neurons[j], [ax, ay] = L.answers[o], miss = now.label === undefined ? 0 : Math.abs(p[o] - (o === now.label ? 1 : 0));
          web.put(n++, x, y, ax - (L.wide ? L.glyph * 1.5 : 0), ay + (L.wide ? 0 : L.glyph * 1.5), v / 2.6, Math.min(1, Math.abs(v * h[j]) / 2.5), Math.min(1, miss * Math.abs(h[j])), 1);
        }
        ctx.run('link', out.color, { uGo: go, uBack: back, uWide: L.wide ? 1 : 0 }, { uState: web.send() }, { blend: 'over', tris: n * SEGMENTS * 6 });

        for (let j = 0; j < HIDDEN; j++) {
          let top = 0.25; for (let i = 0; i < IN; i++) top = Math.max(top, Math.abs(w[j * (IN + 1) + i]));
          for (let i = 0; i < IN; i++) pic[(Math.floor(i / SIDE) * SIDE * HIDDEN + j * SIDE + i % SIDE) * 4] = w[j * (IN + 1) + i] / top;
          tiles.put(j, ...L.neurons[j], 0, L.tile, j, loud[j], blame[j] * Math.exp(-((back - 1) ** 2) * 8), 0);
        }
        ctx.run('neuron', out.color, {}, { uState: tiles.send(), uPix: ctx.write(weights, pic) }, { blend: 'over', tris: HIDDEN * 6 });

        // Пока ведут линию, виден её след; потом он сменяется тем, что видит сеть, — выровненной картинкой 14 × 14
        const trail = line ? 1 : mine ? Math.max(0, 1 - (tick - lifted) / 45) : 0;
        put(0, now.pix); squares.put(0, L.pad.x, L.pad.y, 0, L.pad.r, 0, 1 - 0.75 * trail, judged && now.label !== undefined ? (answer === now.label ? 1 : -1) : 0, 1);
        for (let i = 0; i < MINIS; i++) { const e = past[i]; if (e) put(i + 1, e.pix); squares.put(i + 1, ...L.minis[i], 0, e ? L.mini : 0, i + 1, 1, e && e.ok ? 1 : -1, 0.9 - i * 0.1); }
        ctx.run('pixels', out.color, {}, { uState: squares.send(), uPix: ctx.write(pixels, pix) }, { blend: 'over', tris: (MINIS + 1) * 6 });

        n = 0;
        const seg = (x, y, u, v, r, light, hue) => { if (n < ink.max) ink.put(n++, x, y, r, light, u, v, r, hue); };
        const path = (list, x, y, k, r, light, hue) => { for (const q of list) for (let i = 0; i < Math.max(1, q.length - 1); i++) { const a = q[i], b = q[i + 1] || a; seg(x + a[0] * k, y + a[1] * k, x + b[0] * k, y + b[1] * k, r, light, hue); } };
        L.answers.forEach(([x, y], o) => {
          const v = seen[o], first = judged && o === answer, g = L.glyph, hue = first ? (now.label !== undefined && now.label !== answer ? 2 : 1) : 0;
          path(DIGITS.glyphs[o], x - g * 0.9, y - g, g * 2, g * 0.13, 0.22 + 0.8 * v, hue);
          const a = g * 1.7, b = L.bar;
          if (L.wide) { seg(x + a, y, x + a + b, y, g * 0.28, 0.05, 0); seg(x + a, y, x + a + b * v, y, g * 0.28, 0.25 + 0.6 * v, hue); } else { seg(x, y + a, x, y + a + b, g * 0.35, 0.05, 0); seg(x, y + a, x, y + a + b * v, g * 0.35, 0.25 + 0.6 * v, hue); }
          if (now.label === o) seg(x - g * 0.8, y - g * 1.38, x + g * 0.8, y - g * 1.38, g * 0.1, 0.9, 1); // верный ответ отмечен чертой
        });
        // Точность за весь урок: провал — расстройка, подъём — учёба
        const G = L.graph, log = C.log, every = Math.max(1, Math.ceil(log.length / 220)), whole = Math.max(TIMES.exam * 5, log.length), gx = (i) => G.x + G.w * i / whole, gy = (v) => G.y + G.h * v;
        for (const v of [0, 0.5, 1]) seg(G.x, gy(v), G.x + G.w, gy(v), 0.0007, 0.13, 0);
        for (let i = every; i < log.length; i += every) seg(gx(i - every), gy(log[i - every]), gx(i), gy(log[i]), 0.0022, 0.75, 1);
        if (log.length) seg(gx(log.length - 1), gy(C.score), gx(log.length - 1), gy(C.score), 0.006, 1, 1);
        if (mine) {
          if (trail > 0) path(mine.strokes, L.pad.x, L.pad.y, L.pad.r, L.pad.r * 0.05, trail, 1);
          const [x, y] = cross, r = L.glyph * 0.45; seg(x, y, x, y, r * 2.2, 0.12, 0); seg(x - r, y - r, x + r, y + r, r * 0.22, 0.9, 0); seg(x - r, y + r, x + r, y - r, r * 0.22, 0.9, 0);
        }
        ctx.run('ink', out.color, {}, { uState: ink.send() }, { blend: 'over', tris: n * 6 });
      },
      pen(kind, x, y) {
        const { pad } = L, u = (x - pad.x) / pad.r, v = (y - pad.y) / pad.r, spot = [Math.min(0.97, Math.max(-0.97, u)), Math.min(0.97, Math.max(-0.97, v))];
        if (kind === 'down') {
          if (mine && inside(x, y, cross, Math.max(L.glyph, 0.026))) { mine = line = null; begin(); return true; }
          if (Math.abs(u) <= 1 && Math.abs(v) <= 1) {
            if (!mine || tick - lifted > PAUSE) mine = { strokes: [] };
            mine.strokes.push(line = [spot]); touched = tick; from = tick; redraw(); return true;
          }
          const o = L.answers.findIndex(([ax, ay]) => (L.wide ? Math.abs(y - ay) < 0.038 && x > ax - L.glyph * 2 && x < ax + L.bar + L.glyph * 3 : Math.abs(x - ax) < L.glyph * 1.6 && y > ay - L.glyph * 2 && y < ay + L.bar + L.glyph * 3));
          if (o < 0) return false;
          touched = tick;
          if (mine) { C.teach(mine.strokes, o); mine.label = o; } else wish = o; // рисунок есть — это подсказка, нет — просьба показать такую цифру
          begin(); return true;
        }
        if (!line) return false;
        if (kind === 'move') { const last = line[line.length - 1]; if (Math.hypot(spot[0] - last[0], spot[1] - last[1]) > 0.025 && line.length < 400) { line.push(spot); redraw(); } } else { line = null; lifted = tick; from = tick; }
        touched = tick;
        return true;
      },
      busy: () => !!line || tick - touched < 60 * 15,
      facts: () => {
        const sure = net.p[answer], pc = (v) => `${Math.round(v * 100)} %`, name = NAMES[answer];
        return [`Сеть: ${STAGES[C.stage]}, верных ответов ${pc(C.score)}`, `Показано примеров: ${C.seen.toLocaleString('ru')}`,
          ...(!now || !judged ? [] : [`${now.mine ? 'Ваш рисунок' : 'Ответ'}: ${sure < 0.6 ? `не уверена, скорее ${name}` : name} (${pc(sure)})`]),
          ...(mine && mine.label === undefined ? ['Нажмите на верный ответ справа — сеть его запомнит'.replace('справа', L.wide ? 'справа' : 'внизу')] : C.lessons.length ? [`Ваших подсказок: ${C.lessons.length}`] : [])];
      },
    };
  });
})();
