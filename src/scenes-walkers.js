// «Учатся ходить»: фигуры из точек и линий сперва падают, а через минуту бегут. Это нарочно чертёж, а не зверьки: похожие на живых выглядели жутко. Физика, сеть и обучение — в walkers-game.js,
// здесь забеги, рисование и рельеф, который проводит человек.
(function () {
  'use strict';
  const { FRAG, NOISE, strokes, sprites, figures, push } = KIT, { BODIES, HEAT, TALL } = WALKERS;
  const LESSONS = 200, MUTANTS = 5, PAST = 3, REST = 45, RINGS = 24, GONE = 30, TRAIL = 30, SEEN = 3; // тактов учёбы на шаг сцены; в забеге: изменённых копий и прежних чемпионов; шагов между забегами; кругов на земле; шагов, за которые упавший гаснет; длина следа в шагах; сколько отставших видно целиком, от остальных — точка
  const ru = (v, n = 1) => v.toLocaleString('ru', { minimumFractionDigits: n, maximumFractionDigits: n }), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // Буквы для табло: ломаные по сетке 5 × 7, первая цифра — x, вторая — y
  const FONT = Object.fromEntries(Object.entries({
    0: '10 01 05 16 36 45 41 30 10', 1: '14 26 20|10 30', 2: '05 16 36 45 44 00 40', 3: '05 16 36 45 44 33 13|33 42 41 30 10 01', 4: '30 36 02 42', 5: '46 06 03 33 42 41 30 10 01', 6: '45 36 16 05 01 10 30 41 42 33 03', 7: '06 46 10', 8: '13 04 05 16 36 45 44 33 13 02 01 10 30 41 42 33', 9: '01 10 30 41 45 36 16 05 04 13 43',
    П: '00 06 46 40', О: '10 01 05 16 36 45 41 30 10', К: '00 06|46 03 40', Л: '00 11 16 46 40', Е: '46 06 00 40|03 33', Н: '00 06|40 46|03 43', И: '06 00 46 40', Р: '00 06 36 45 44 33 03', Д: '00 01 41 40|11 16 36 31', М: '00 06 23 46 40', З: '05 16 36 45 44 33 13|33 42 41 30 10 01', А: '00 05 16 36 45 40|03 43', Б: '46 06 00 30 41 42 33 03', Г: '00 06 46', ',': '21 10', '−': '03 33',
  }).map(([k, v]) => [k, v.split('|').map((line) => line.split(' ').map((p) => [+p[0], +p[1]]))]));

  push({ id: 'walkers', name: 'Учатся ходить', group: 'learn', duration: 75, pen: 'нарисуйте горку или яму' }, {
    // Небо, дальние холмы и земля. uCam — центр кадра в метрах, uSpan — сколько метров в высоте кадра
    back: [FRAG + NOISE + `uniform sampler2D uLand; uniform vec2 uCam; uniform float uSpan; uniform vec3 uPen;
      float land(float x){ float p = clamp((x + 12.)*10., 0., 1498.), i = floor(p); return mix(texelFetch(uLand, ivec2(int(i), 0), 0).r, texelFetch(uLand, ivec2(int(i) + 1, 0), 0).r, p - i); }
      void main(){ vec2 u = UV, p = u*uSpan + uCam; float px = uSpan/uRes.y, h = land(p.x), slope = (land(p.x + .06) - land(p.x - .06))/.12, d = (h - p.y)/sqrt(1. + slope*slope);
        vec3 deep = palette(uPhase + .05), glow = bright(uPhase + .15), far = bright(uPhase + .42);
        float n = fbm(u*1.5 + uSeed + vec2(uCam.x*.01, 0.), uTime*.02, 4); vec2 sun = u - vec2(uRes.x/uRes.y*(.06 + .26*fract(uSeed.y*7.3)), .1 + .07*fract(uSeed.x*5.1));
        vec3 c = deep*(.07 + .06*n) + far*(.012 + .1*exp(-max(u.y + .16, 0.)*4.5)) + far*(.5*smoothstep(.081, .079, length(sun))*(.35 + .65*smoothstep(-.09, .07, sun.y)) + .035*exp(-length(sun)*6.));
        for (int i = 0; i < 3; i++) { float k = float(i), x = u.x*(1.1 - k*.2) + uCam.x*(.012 + .02*k) + uSeed.x*7. + k*31., y = .05 - .075*k + .17*noise(vec3(x*2.1, k, 1.)) + .05*noise(vec3(x*6.3, k, 5.));
          c = mix(c, deep*.05 + far*(.075 - .021*k)*(1. + .5*smoothstep(-.25, 0., u.y - y)), smoothstep(1.5/uRes.y, -1.5/uRes.y, u.y - y)); }
        // Трава, пласты и светящаяся кромка
        float blade = p.x*26., id = floor(blade), r = hash3(vec3(id, 3., 7.)).x, tall = .03 + .09*r*r, lean = (r - .5)*.9 + .35*sin(uTime*1.3 + id*.35), up = clamp((p.y - h)/tall, 0., 1.);
        float grass = smoothstep(.34*(1. - up) + px*26., .34*(1. - up), abs(fract(blade) - .5 - lean*up*up*.5))*step(p.y, h + tall)*step(h, p.y); c = mix(c, glow*(.1 + .3*up), grass*.8);
        float wave = d + .16*noise(vec3(p*vec2(.7, 1.5), 2.)) + .05*noise(vec3(p*3.1, 4.)), layer = floor(wave*2.6), seam = abs(fract(wave*2.6) - .5), tone = hash3(vec3(layer + 9., 1., 5.)).x;
        vec2 cell = p*9.; vec3 st = hash3(vec3(floor(cell), 1.)); float stone = step(.8, st.x)*smoothstep(.1, 0., length(fract(cell) - .3 - .4*st.yz) - .16*(st.x - .8)*5.);
        vec3 soil = mix(deep, palette(uPhase + .12 + .1*tone), .5)*(.05 + .09*tone)*exp(-d*.35) + glow*(.018*smoothstep(.44, .5, seam) + .03*stone);
        soil += glow*(.75*smoothstep(.028 + px, .02, d) + .2*exp(-d*9.)*(1. + uBass));
        float meter = abs(fract(p.x + .5) - .5), five = abs(fract(p.x*.2 + .5) - .5)*5.; soil += glow*.28*max(smoothstep(.011 + px, .011, meter)*step(d, .13), smoothstep(.016 + px, .016, five)*step(d, .24))*step(-.2, p.x);
        c = mix(c, soil, smoothstep(-px, px, d));
        if (uPen.z > 0.) { float q = length(p - uPen.xy)/uSpan; c += glow*uPen.z*(.5*smoothstep(.0035, .0015, abs(q - .022)) + .25*exp(-q*40.)); }
        outColor = vec4(c, 1.); }`],
    // Линии и точки фигуры. vA.w — цвет (меньше −1,5 — мягкая тень, чтобы линию было видно и на светлом), vB.w — яркость
    limb: strokes('vec3 k = mix(bright(uPhase + vA.w), vec3(1.), .22)*vB.w; float m = cover*min(1., vB.w); if (vA.w < -1.5) { k = vec3(0); m = vB.w*smoothstep(r, r*.2, dist); } outColor = vec4(k*m, m);'),
    // Корпус: ромб с еле заметной заливкой. vB: отношение высоты к длине, яркость, цвет
    plate: sprites('float e = 1. - abs(u.x) - abs(u.y)/vB.x; float m = smoothstep(0., pix*2., e)*vB.y; outColor = vec4(bright(uPhase + vB.z)*m*.6, m*.6);'),
    veil: [FRAG + 'uniform sampler2D uG; uniform float uShow; void main(){ outColor = texelFetch(uG, ivec2(gl_FragCoord.xy), 0)*uShow; }'],
    // Касание земли: плоский расходящийся круг. vB.x — сколько уже прошло, 0–1
    ring: sprites('float r = length(u*vec2(1., 3.2)), w = .07 + pix*3.; float m = (smoothstep(w, 0., abs(r - .25 - .65*vB.x)) + .5*smoothstep(.5, 0., r)*(1. - vB.x))*(1. - vB.x)*(1. - vB.x); outColor = vec4(bright(uPhase + .15)*m*.8, m*.5);'),
    ink: strokes('outColor = vec4(bright(uPhase + vA.w)*vB.w*cover, cover*min(1., vB.w*1.3));'),
  }, (ctx, s) => {
    const own = () => WALKERS.random(Math.floor(s.rand() * 2 ** 32)), forLand = own(), forNet = own(), forSchool = own(), forRace = own(), asp = ctx.w / ctx.h;
    const B = BODIES[s.knob('body', [0, 0, 1, 1, 2][Math.floor(s.rand() * 5)], BODIES.map((b) => b.name))], hue = 0.44 + s.rand() * 0.16;
    const G = WALKERS.ground(forLand, s.knob('hills', 0.15 + s.rand() * 0.3)), span = Math.max(4.4, 5.4 / asp), wide = span * asp;
    const pull = () => s.knob('pull', WALKERS.GRAVITY), learns = () => s.knob('learn', 1) > 0.5; pull(); learns(); // «Параметрам» нужны обычные значения до первого шага
    const first = WALKERS.newborn(B, forNet), S = WALKERS.school({ B, w: first, G, rand: forSchool, gravity: pull });
    const land = new Float32Array(G.CELLS * 4), uLand = ctx.data(G.CELLS, 1, land), pale = figures(ctx, 1536), solid = figures(ctx, 512), body = figures(ctx, 32), rings = figures(ctx, RINGS), ink = figures(ctx, 2560);
    const TIPS = B === BODIES[2] ? [0, 5] : B.feet;
    const cam = { x: 0, y: G.at(0) + span * 0.17, v: 0 }, hits = [], flags = [], champions = [];
    let race, tick = 0, record = 0, heat = 0, line = null, pen = { x: 0, y: 0, z: 0 }, touched = -1e9;

    const mutant = (w, k) => Float64Array.from(w, (v) => v + k * WALKERS.NOISE * WALKERS.gauss(forRace));
    function begin() {
      const top = S.top, list = [{ w: top.w, age: top.age }];
      for (let i = 0; i < MUTANTS; i++) list.push({ w: mutant(top.w, heat ? 1.6 : 4), age: top.age });
      for (let i = Math.min(PAST, champions.length) - 1; i >= 0; i--) list.push(champions[Math.floor(i * champions.length / PAST)] || champions[i]); // прежние чемпионы, от самого первого
      champions.push(list[0]); heat++;
      const runners = list.map(({ w, age }, i) => { const c = WALKERS.creature(B, w, G); return { c, age, way: 0, out: 0, seen: 0, trail: [], glow: new Float64Array(B.joints.length), down: new Uint8Array(B.points.length) }; });
      race = { runners, lead: runners[0], best: 0, tick: 0, long: Math.min(HEAT, 240 + heat * 90), age: top.age, over: 0 };
    }
    function run() {
      const { runners } = race, g = pull(); race.tick++;
      for (const q of runners) {
        const { c } = q; if (c.fell && ++q.out) continue; // упавший замирает и гаснет
        c.step(g); q.way = c.way;
        q.trail.unshift(TIPS.map((f) => [c.x[f], c.y[f]])); q.trail.length = Math.min(q.trail.length, TRAIL);
        for (let j = 0; j < q.glow.length; j++) q.glow[j] += (Math.abs(c.force[j]) - q.glow[j]) * 0.16; // глаз не успевает за рывками мышц: показываем сглаженно
        for (const f of TIPS) {
          if (c.touch[f] && !q.down[f] && q === race.lead && c.tick > 5) { hits.unshift({ x: c.x[f], at: tick }); hits.length = Math.min(hits.length, RINGS); }
          q.down[f] = c.touch[f];
        }
      }
      // Впереди тот, кто дальше всех, а когда он упал и погас — самый дальний из бегущих
      let lead = race.lead; const alive = runners.filter((q) => !q.c.fell); for (const q of runners) race.best = Math.max(race.best, q.way);
      if (lead.out > GONE && alive.length) lead = alive.reduce((a, b) => (b.way > a.way ? b : a)); else for (const q of alive) if (q.way > lead.way + (lead.out ? 0.05 : 0.35)) lead = q;
      race.lead = lead; let free = SEEN; // целиком видны самый старый чемпион и ближайшие по списку, кто ещё бежит; место упавшего занимает следующий
      for (const q of [runners[runners.length - 1], ...runners.slice(1, -1)]) { if (q.c.fell) continue; const on = q !== lead && free > 0; if (on) free--; q.seen += ((on ? 1 : 0) - q.seen) * 0.08; }
      record = Math.max(record, race.best);
      if (race.tick >= race.long || runners.every((q) => q.out > GONE + 10)) { race.over = 1; flags.push({ x: race.best, age: race.age }); }
    }

    // ---------- Рисование фигур: точки в узлах и линии между ними ----------
    const X = (x) => (x - cam.x) / span, Y = (y) => (y - cam.y) / span;
    const THIN = Math.max(0.012 / span, 0.0019), DOT = Math.max(0.034 / span, 0.0052); // в долях высоты экрана: на узком экране тоньше уже не видно
    // Корпус вместо узлов головы и спины: с шеей фигура походила бы на зверя. У двух опор ромб сидит вокруг оси, откуда выходят
    // ноги: стоял бы сверху — читался бы как голова. Ответ: середина, полуось, доля второй полуоси
    function frame({ x, y }) {
      if (B === BODIES[2]) return [x[2], y[2]];
      const dx = x[1] - x[0], dy = y[1] - y[0]; if (B === BODIES[0]) return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, dx / 2, dy / 2, 0.4];
      const l = 0.24 / (Math.hypot(dx, dy) || 1); return [x[0], y[0], dx * l, dy * l, 1];
    }
    function paint(fig, n, q, plain, fade) {
      const { c, glow, out } = q, { x, y } = c, chain = B === BODIES[2], gone = Math.min(1, out / GONE), on = (1 - gone) * fade;
      if (on <= 0) return n;
      const seg = (ax, ay, bx, by, r, tone, l) => { if (n < fig.max) fig.put(n++, X(ax), Y(ay), r, tone, X(bx), Y(by), r, l); };
      const [mx, my, ux, uy, wing] = frame(c);
      const nodes = [], lines = [];
      if (!chain) { const k = [[ux, uy], [-uy * wing, ux * wing], [-ux, -uy], [uy * wing, -ux * wing]].map(([a, b]) => [mx + a, my + b]); k.forEach((p, i) => { nodes.push([...p, 0.7]); lines.push([...p, ...k[(i + 1) % 4], 0, 0.75]); }); if (B === BODIES[1]) nodes.push([mx, my, 1]); }
      B.joints.forEach(([o, , b], j) => { const dim = B.far.includes(b) ? 0.55 : 1; lines.push([x[o], y[o], x[b], y[b], glow[j], dim]); nodes.push([x[b], y[b], dim]); });
      if (chain) { lines.push([x[0], y[0], x[1], y[1], glow[0], 1]); nodes.push([x[0], y[0], 1], [x[1], y[1], 1]); }
      const thin = plain ? THIN * 0.7 : THIN, dot = plain ? DOT * 0.7 : DOT, still = (1 - gone) ** 2 * fade;
      if (!plain) for (const [ax, ay, bx, by] of lines) seg(ax, ay, bx, by, thin * 4.5, -2, 0.4 * still ** 4);
      for (const [ax, ay, bx, by, g, dim] of lines) seg(ax, ay, bx, by, thin, plain ? hue : hue + 0.16 * g, plain ? still : dim * (0.62 + 1.1 * g) * still); // чем сильнее тянет мышца, тем светлее линия
      const cx = c.mid(), t = out / 60; // линии погасли — точки разлетаются
      for (const [px, py, dim] of nodes) { const a = Math.atan2(py - my, px - cx), v = 1.1 * t * (1 - 0.4 * t); seg(px + Math.cos(a) * v, py + Math.sin(a) * v + 0.4 * t, px + Math.cos(a) * v, py + Math.sin(a) * v + 0.4 * t, dot * (1 - 0.5 * gone), hue, plain ? on : on * (0.45 + 0.75 * dim)); }
      return n;
    }
    // За опорами лидера тает короткий след: шаг рисует дуги
    function trails(fig, n, q, fade) {
      const list = q.trail, l0 = 0.85 * fade * Math.max(0, 1 - q.out / GONE);
      if (l0 > 0) for (let i = 1; i < list.length; i++) TIPS.forEach((f, k) => { const a = list[i - 1][k], b = list[i][k], l = (1 - i / TRAIL) ** 1.5; if (n < fig.max) fig.put(n++, X(a[0]), Y(a[1]), THIN * (0.3 + 0.6 * l), hue + 0.08, X(b[0]), Y(b[1]), THIN * (0.3 + 0.6 * l), l0 * l * (B.far.includes(f) ? 0.5 : 1)); });
      return n;
    }
    function hull(q, fade) {
      const [mx, my, ux, uy, wing] = frame(q.c);
      body.put(0, X(mx), Y(my), Math.atan2(uy, ux), Math.hypot(ux, uy) / span, wing, 0.16 * fade * Math.max(0, 1 - q.out / GONE), hue, 0);
    }
    // ---------- Табло ----------
    let marks = 0;
    const stroke = (ax, ay, bx, by, r, h, l) => { if (marks < ink.max) ink.put(marks++, ax, ay, r, h, bx, by, r, l); };
    const long = (text, size) => text.length * size * 0.95 - size * 0.28;
    function write(text, x, y, size, h, l) { // x — левый край, y — низ, size — высота букв
      for (const ch of text) { for (const p of FONT[ch] || []) for (let i = 1; i < p.length; i++) stroke(x + p[i - 1][0] * size / 6, y + p[i - 1][1] * size / 6, x + p[i][0] * size / 6, y + p[i][1] * size / 6, size * 0.07, h, l); x += size * 0.95; }
    }
    function board() {
      const wideEnough = asp > 1, size = wideEnough ? 0.023 : Math.min(0.02, asp * 0.031), w = wideEnough ? 0.66 : asp * 0.86, left = -w / 2, top = 0.42;
      const a = `ПОКОЛЕНИЕ ${S.age}`, b = `РЕКОРД ${ru(record)} М`; write(a, left, top, size, 0.15, 0.75); write(b, w / 2 - long(b, size), top, size, hue, 0.95);
      // Экзамены всех поколений: точки — каждое, линия — лучшее
      const list = S.marks, n = list.length, high = Math.max(6, ...list) * 1.05, base = top - 0.085, tall = 0.065, gx = (i) => left + w * i / Math.max(40, n - 1), gy = (v) => base + tall * clamp(v / high, 0, 1);
      stroke(left, base, w / 2 + left + w / 2, base, 0.0007, 0.15, 0.2);
      const every = Math.max(1, Math.ceil(n / 260)); let best = 0, was = 0;
      for (let i = 0; i < n; i += every) { let v = 0; for (let j = i; j < Math.min(n, i + every); j++) v = Math.max(v, list[j]); best = Math.max(best, v); stroke(gx(i), gy(v), gx(i), gy(v), 0.0017, 0.15, 0.4); if (i) stroke(gx(i - every), gy(was), gx(i), gy(best), 0.0014, hue, 0.8); was = best; }
      // Метры на земле и флажки: докуда добежал лучший в прошлых забегах
      const from = cam.x - wide / 2, to = cam.x + wide / 2, small = Math.max(0.016, 0.075 / span);
      for (let m = Math.max(0, Math.ceil(from / 5) * 5); m <= to; m += 5) { const t = `${m}`; write(t, X(m) - long(t, small) / 2, Y(G.at(m) - 0.27) - small, small, 0.15, 0.4); }
      const far = Math.max(...flags.map((f) => f.x), 0);
      flags.forEach((f, i) => {
        if (f.x < from - 1 || f.x > to + 1 || flags.some((o, j) => j > i && Math.abs(o.x - f.x) < 0.35)) return; // рядом стоящие слились бы: остаётся поздний
        const x = X(f.x), y = Y(G.at(f.x)), t = 0.55 / span, on = f.x === far ? 1 : 0.45, sway = 0.004 * Math.sin(s.age * 3 + i); stroke(x, y, x, y + t, 0.0012, 0.15, 0.5 * on);
        for (let j = 0; j < 5; j++) stroke(x, y + t - j * 0.0045, x + 0.034 - Math.abs(j - 2) * 0.006, y + t - j * 0.0045 + sway, 0.0026, hue, 0.9 * on);
        write(`${f.age}`, x - long(`${f.age}`, 0.013) / 2, y + t + 0.012, 0.013, hue, 0.8 * on);
      });
    }

    begin();
    return {
      step() {
        tick++; G.step();
        if (learns()) S.work(LESSONS);
        if (race.over) { if (++race.over > REST) begin(); } else run();
        if (!line) { // пока человек рисует, камера стоит
          const goal = (race.over > 12 ? 0 : race.lead.c.mid()) + wide * 0.06, k = race.over > 12 ? 0.16 : 0.075; cam.v += (clamp((goal - cam.x) * k, -1.2, 1.2) - cam.v) * 0.25; cam.x += cam.v;
          let mean = 0; for (let i = -3; i <= 3; i++) mean += G.at(cam.x + i * 0.5) / 7; const high = race.over ? 0 : Math.max(0, race.lead.c.y[0] - mean - span * 0.36); cam.y += (mean + span * 0.17 + high - cam.y) * 0.06; // при слабой тяжести прыгают выше кадра
        }
        pen.z += ((line ? 1 : 0) - pen.z) * 0.15;
      },
      draw(out) {
        for (let i = 0; i < G.CELLS; i++) land[i * 4] = G.h[i];
        ctx.run('back', out.color, { uSeed: s.seed, uCam: [cam.x, cam.y], uSpan: span, uPen: [pen.x, pen.y, pen.z < 0.01 ? 0 : pen.z] }, { uLand: ctx.write(uLand, land) });
        const fade = race.over ? Math.max(0, 1 - race.over / 22) : Math.min(1, race.tick / 14), { runners, lead } = race; let n = 0;
        // Отставшие рисуются вместе на отдельном слое: иначе у пересекающихся линий складывалась бы яркость
        for (let i = runners.length - 1; i >= 0; i--) if (runners[i] !== lead) { const far = clamp((Math.abs(runners[i].c.mid() - lead.c.mid()) - 0.1) / 0.8, 0, 1); const q = runners[i], [px, py] = frame(q.c); n = paint(pale, n, q, true, (0.15 + 0.85 * far) * q.seen); if (!q.out && n < pale.max) pale.put(n++, X(px), Y(py), DOT * 0.7, hue, X(px), Y(py), DOT * 0.7, far); } // вплотную к лидеру отставший почти не виден: иначе на старте получался бы клубок
        if (n) { ctx.clear(out.g); ctx.run('limb', out.g, {}, { uState: pale.send() }, { blend: 'over', tris: n * 6 }); ctx.run('veil', out.color, { uShow: 0.13 * fade }, { uG: out.g }, { blend: 'over' }); }
        hits.forEach((p, i) => { const t = (tick - p.at) / 26; rings.put(i, X(p.x), Y(G.at(p.x)), 0, t < 1 ? 0.26 / span : 0, t, 0, 0, 0); });
        if (hits.length) ctx.run('ring', out.color, {}, { uState: rings.send() }, { blend: 'over', tris: hits.length * 6 });
        marks = 0; board(); ctx.run('ink', out.color, {}, { uState: ink.send() }, { blend: 'over', tris: marks * 6 });
        if (B !== BODIES[2]) { hull(lead, fade); ctx.run('plate', out.color, {}, { uState: body.send() }, { blend: 'over', tris: 6 }); }
        n = paint(solid, trails(solid, 0, lead, fade), lead, false, fade); if (n) ctx.run('limb', out.color, {}, { uState: solid.send() }, { blend: 'over', tris: n * 6 });
      },
      // Земля идёт за указателем. Берём только нажатия у поверхности: остальные щелчки закрывают меню и разворачивают экран, как везде
      pen(kind, x, y) {
        const px = x * span + cam.x, py = clamp(y * span + cam.y, -TALL, TALL);
        if (kind === 'down') { const d = y - Y(G.at(px)); if (d > 0.1 || d < -0.16) return false; line = [px, py]; G.draw(px, py, px, py); } else if (!line) return false;
        else if (kind === 'move') { G.draw(line[0], line[1], px, py); line = [px, py]; } else line = null;
        pen.x = px; pen.y = py; touched = tick;
        return true;
      },
      busy: () => !!line || tick - touched < 60 * 15,
      facts: () => [`Фигура: ${B.name}, забег ${heat}`, `Поколение ${S.age}, ${learns() ? 'учится' : 'обучение остановлено'}`, `Впереди сеть поколения ${race.lead.age}: ${ru(race.lead.way)} м`, `Рекорд: ${ru(record)} м`],
    };
  });
})();
