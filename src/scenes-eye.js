// «Импульсный глаз»: сетчатка видит только перемены, нейроны накапливают вспышки и стреляют, а связи крепнут у тех точек, что вспыхнули перед выстрелом.
// Сама сеть и ход показа — в eye-net.js. Человек может водить перед глазом указателем.
(function () {
  'use strict';
  const { FRAG, NOISE, sprites, strokes, figures, push } = KIT, { SIDE, CELLS, PATCH, HALF, AREA, SPOTS, NEURONS, WAYS, ROUND, PLACE, SET } = EYE;
  const TAPE = 2400, RAYS = 14, TURN = 2 * Math.PI; // шагов в ленте вспышек; лучей от выстрелившего нейрона
  // Противоположный цвет считаем сами: в однотонной палитре два соседних цвета не различить
  const OPPOSITE = 'vec3 opposite(vec3 c){ return mix(vec3(max(c.r, max(c.g, c.b)) + min(c.r, min(c.g, c.b))) - c, vec3(.8), .15); }\n', COLORS = OPPOSITE + 'uniform sampler2D uPix; vec3 plus(){ return bright(uPhase + .1); } vec3 minus(){ return opposite(plus()); }\n';

  // Где что стоит. Широкое окно — глаз слева, нейроны справа, лента внизу; узкое — сверху вниз
  function layout(asp) {
    const neurons = [];
    if (asp >= 1.15) {
      const half = Math.min(asp, 1.9) / 2 * 0.94, pad = { x: -half + 0.27, y: 0.13, r: 0.235 }, left = pad.x + 0.36, step = Math.min(0.155, (half - left) / 6);
      for (let j = 0; j < NEURONS; j++) neurons.push([(left + half) / 2 + (j % 6 - 2.5) * step, 0.13 + (1.5 - Math.floor(j / 6)) * Math.min(step, 0.145)]);
      return { pad, neurons, tile: Math.min(step, 0.145) * 0.42, tape: { x: -half, y: -0.43, w: half * 2, h: 0.2 } };
    }
    const k = Math.min(asp, 0.8), pad = { x: 0, y: 0.27, r: Math.min(0.17, k * 0.38) }, step = Math.min(k * 0.16, 0.085);
    for (let j = 0; j < NEURONS; j++) neurons.push([(j % 6 - 2.5) * step, 0.005 - Math.floor(j / 6) * step]);
    return { pad, neurons, tile: step * 0.42, tape: { x: -k * 0.46, y: -0.42, w: k * 0.92, h: 0.1 } };
  }

  push({ id: 'spike-eye', name: 'Импульсный глаз', group: 'learn', duration: 60, pen: 'водите перед глазом' }, {
    back: [FRAG + NOISE + 'void main(){ float n = fbm(UV*1.6 + uSeed, uTime*.03, 4); outColor = vec4(palette(uPhase + .05 + .1*n)*(.03 + .03*n)*(1.1 - .6*dot(UV, UV)), 1.); }'],
    // Сетчатка: в клетке свежесть вспышки «свет», свежесть вспышки «тень» и сама яркость
    retina: sprites(`vec2 c = (vec2(u.x, -u.y)*.5 + .5)*${SIDE}.; ivec2 i = ivec2(clamp(c, 0., ${SIDE - 1}.)); vec4 v = texelFetch(uPix, i, 0); float far = length(u), wide = pix*${SIDE / 2}.;
      float hot = max(v.r, v.g), size = .24 + .2*hot, dot1 = smoothstep(size + wide, size - wide, length(fract(c) - .5)); if (length((vec2(i) + .5)/${SIDE / 2}. - 1.) > 1.) dot1 = 0.;
      vec3 k = bright(uPhase + .35), col = palette(uPhase + .05)*.06*(1.2 - far) + k*v.b*.1 + dot1*(k*(.035 + .2*v.b) + plus()*v.r*v.r*1.2 + minus()*v.g*v.g*1.2);
      float a = smoothstep(1.03 + pix, 1.03 - pix, far); outColor = vec4(col*a, .95*a);`, '', COLORS),
    // Портрет нейрона: какие вспышки он ждёт. vB: номер, свечение выстрела, цвет направления, чёткость выбора
    neuron: sprites(`vec2 c = (vec2(u.x, -u.y)*.5/.84 + .5)*${PATCH}. - .5, i = floor(c), f = smoothstep(0., 1., c - i); vec2 s[4];
      for (int k = 0; k < 4; k++) { ivec2 o = ivec2(clamp(i + vec2(k & 1, k >> 1), 0., ${PATCH - 1}.)); s[k] = texelFetch(uPix, ivec2(int(vB.x)*${PATCH} + o.x, o.y), 0).rg; }
      vec2 v = mix(mix(s[0], s[1], f.x), mix(s[2], s[3], f.x), f.y); v = v*v*(3. - 2.*v); float far = length(u), rim = smoothstep(.88 - pix, .88 + pix, far), a = smoothstep(1., 1. - 2.*pix, far);
      vec3 mine = bright(uPhase + vB.z), col = palette(uPhase + .05)*.04 + (plus()*v.x + minus()*v.y)*(.5 + .7*vB.y); col = mix(col, mix(bright(uPhase + .35)*.12, mine*.75, vB.w) + mine*vB.y*1.6, rim); outColor = vec4(col*a, a);`, '', COLORS),
    // Лучи, стрелки и лента. Во втором конце — сдвиг цвета (больше 5 — цвет «тени»), в первом — яркость
    ink: strokes('vec3 c = (vB.w > 5. ? opposite(bright(uPhase + .1)) : bright(uPhase + vB.w))*vA.w; outColor = vec4(c*cover, cover*min(1., vA.w*1.5));', '1.').map((code, i) => (i ? code : code.replace('void main', OPPOSITE + 'void main'))),
  }, (ctx, s) => {
    const C = EYE.course(EYE.random(Math.floor(s.rand() * 2 ** 32))), { net, eye } = C, L = layout(ctx.w / ctx.h), { pad, tape } = L;
    const one = figures(ctx, 1), tiles = figures(ctx, NEURONS), ink = figures(ctx, 2048);
    const pix = new Float32Array(CELLS * 4), pixels = ctx.data(SIDE, SIDE, pix), pic = new Float32Array(AREA * NEURONS * 4), weights = ctx.data(PATCH * NEURONS, PATCH, pic);
    const glow = new Float32Array(NEURONS), rank = Float32Array.from({ length: NEURONS }, (_, j) => j), taste = Array.from({ length: NEURONS }, () => [0, 0]), wedge = new Float32Array(WAYS);
    let look = { x: 0, y: 0, on: 0, j: 0 }, rays = [], arrow = [0, 0], held = false;
    const knobs = () => { net.tire = SET.tire * s.knob('tire', 1); net.noise = SET.noise * s.knob('ripple', 1); return { rate: s.knob('rate', 1), swift: s.knob('swift', 1) }; };
    knobs(); // «Параметрам» нужны обычные значения до первого шага
    const hue = (a) => 0.1 + a / TURN; // направление -> цвет, один и тот же везде

    // Портрет: насколько связь крепче средней у этого нейрона
    function portrait(j, dark) {
      const from = (j * 2 + dark) * AREA; let mean = 0;
      for (const { at } of SPOTS) mean += net.w[from + at] / SPOTS.length;
      for (const { at } of SPOTS) pic[(Math.floor(at / PATCH) * PATCH * NEURONS + j * PATCH + at % PATCH) * 4 + dark] = Math.min(1, Math.max(0, (net.w[from + at] - mean) * 2.4));
    }
    function shot(j) {
      glow[j] = 1;
      const cx = eye.where % SIDE, cy = Math.floor(eye.where / SIDE), pick = []; // точки, которые привели к выстрелу: вспыхнули недавно и связаны крепко
      for (const { at, u, v } of SPOTS) for (const dark of [0, 1]) { const x = cx + u, y = cy + v, i = y * SIDE + x; if (x >= 0 && y >= 0 && x < SIDE && y < SIDE && eye.clock - eye.last[dark * CELLS + i] < SET.recent) pick.push([net.w[(j * 2 + dark) * AREA + at], dark * CELLS + i]); }
      look = { x: pad.x + PLACE[eye.where][0] * pad.r, y: pad.y + PLACE[eye.where][1] * pad.r, on: 1, j };
      pick.sort((a, b) => b[0] - a[0]);
      const every = Math.max(1, Math.floor(pick.length / 2 / RAYS)); // через одну из лучшей половины, чтобы лучи не слиплись
      for (let i = 0; i < RAYS && i * every < pick.length; i++) { const k = pick[i * every][1], [x, y] = PLACE[k % CELLS]; rays.push({ j, x: pad.x + x * pad.r, y: pad.y + y * pad.r, light: k < CELLS, age: 0 }); }
      if (rays.length > RAYS * 4) rays = rays.slice(-RAYS * 4);
      const [a, sure] = taste[j]; arrow[0] += Math.cos(a) * sure; arrow[1] += Math.sin(a) * sure;
    }

    return {
      step() {
        C.step(knobs());
        if (C.fired >= 0) shot(C.fired);
        for (let j = 0; j < NEURONS; j++) glow[j] *= 0.93;
        for (const r of rays) r.age++; rays = rays.filter((r) => r.age < 32);
        look.on *= 0.92;
        arrow = arrow.map((v) => v * 0.965);
        for (let k = 0; k < WAYS; k++) wedge[k] += ((C.flight && C.flight.way === k ? 1 : 0) - wedge[k]) * 0.15;
        if (C.tick % 15 === 0) { // в ленте соседями становятся нейроны с похожим выбором
          for (let j = 0; j < NEURONS; j++) taste[j] = C.taste(j);
          const key = (j) => (taste[j][1] > 0.25 ? (taste[j][0] + TURN + 0.4) % TURN : TURN + 1);
          [...taste.keys()].sort((a, b) => key(a) - key(b) || a - b).forEach((j, i) => { rank[j] += (i - rank[j]) * 0.25; });
        }
      },
      draw(out) {
        ctx.run('back', out.color, { uSeed: s.seed });
        for (const i of ROUND) { const fresh = (k) => Math.max(0, 1 - (eye.clock - eye.last[k]) / 16); pix[i * 4] = fresh(i); pix[i * 4 + 1] = fresh(CELLS + i); pix[i * 4 + 2] = eye.light[i]; }
        one.put(0, pad.x, pad.y, 0, pad.r, 0, 0, 0, 0);
        ctx.run('retina', out.color, {}, { uState: one.send(), uPix: ctx.write(pixels, pix) }, { blend: 'over', tris: 6 });

        for (let j = 0; j < NEURONS; j++) {
          portrait(j, 0); portrait(j, 1);
          tiles.put(j, ...L.neurons[j], 0, L.tile * (1 + 0.1 * glow[j]), j, glow[j], hue(taste[j][0]), taste[j][1]);
        }
        let n = 0;
        const seg = (x, y, u, v, r, light, color) => { if (n < ink.max) ink.put(n++, x, y, r, light, u, v, r, color); };
        const dart = (x, y, a, size, r, light, color) => { const c = Math.cos(a) * size, d = Math.sin(a) * size, u = x + c, v = y + d; seg(x - c, y - d, u, v, r, light, color); for (const t of [2.5, -2.5]) seg(u, v, u + Math.cos(a + t) * size * 0.8, v + Math.sin(a + t) * size * 0.8, r, light, color); };
        // Луч бежит от точки к нейрону: это она привела его к выстрелу
        for (const r of rays) { const [x, y] = L.neurons[r.j], t = Math.min(1, r.age / 10), k = Math.max(0, (r.age - 10) / 22), at = (q) => [r.x + (x - r.x) * q, r.y + (y - r.y) * q]; seg(...at(k), ...at(t), 0.0011, 0.5 * (1 - k), r.light ? 0.1 : 9); }
        ctx.run('ink', out.color, {}, { uState: ink.send() }, { blend: 'over', tris: n * 6 });
        ctx.run('neuron', out.color, {}, { uState: tiles.send(), uPix: ctx.write(weights, pic) }, { blend: 'over', tris: NEURONS * 6 });

        n = 0;
        // Ободок: восемь направлений. Ярче то, куда летит пятно на самом деле, стрелка — ответ глаза
        for (let k = 0; k < WAYS; k++) { const a = k * TURN / WAYS, r = pad.r * 1.09; for (let i = -4; i < 4; i++) { const b = a + i * 0.075, c = b + 0.075; seg(pad.x + Math.cos(b) * r, pad.y + Math.sin(b) * r, pad.x + Math.cos(c) * r, pad.y + Math.sin(c) * r, pad.r * 0.016, 0.16 + 0.95 * wedge[k], hue(a)); } }
        // Окошко: в этом месте глаза выстреливший нейрон узнал свою картинку
        if (look.on > 0.03) for (let i = 0; i < 24; i++) { const a = i * TURN / 24, b = a + TURN / 24, r = (HALF + 0.5) / SIDE * 2 * pad.r; seg(look.x + Math.cos(a) * r, look.y + Math.sin(a) * r, look.x + Math.cos(b) * r, look.y + Math.sin(b) * r, 0.0016, look.on, hue(taste[look.j][0])); }
        const sure = Math.min(1, Math.hypot(...arrow)), way = Math.atan2(arrow[1], arrow[0]);
        if (sure > 0.05) dart(pad.x + Math.cos(way) * pad.r * 1.24, pad.y + Math.sin(way) * pad.r * 1.24, way, pad.r * 0.075, pad.r * 0.02, sure * 1.1, hue(way));
        // У каждого нейрона — его направление
        for (let j = 0; j < NEURONS; j++) { const [a, k] = taste[j], [x, y] = L.neurons[j]; if (k > 0.25) dart(x + Math.cos(a) * L.tile, y + Math.sin(a) * L.tile, a, L.tile * 0.13, L.tile * 0.045, 0.3 + 0.8 * k, hue(a)); }
        // Лента: строка — нейрон, чёрточка — выстрел, цвет — куда летело пятно
        const px = (t) => tape.x + tape.w * (1 - (C.tick - t) / TAPE), py = (j) => tape.y + tape.h * (1 - (rank[j] + 0.5) / NEURONS), mark = tape.h / NEURONS * 0.5;
        for (let j = 0; j < NEURONS; j++) seg(tape.x, py(j), tape.x + tape.w, py(j), 0.0005, 0.05, 0.35);
        for (const e of C.spikes) { const age = C.tick - e.t; if (age < TAPE) seg(px(e.t), py(e.j) - mark * 0.6, px(e.t), py(e.j) + mark * 0.6, mark, (e.way < 0 ? 0.35 : 0.95) * Math.min(1, (TAPE - age) / 60), e.way < 0 ? 0.35 : hue(e.way * TURN / WAYS)); }
        ctx.run('ink', out.color, {}, { uState: ink.send() }, { blend: 'over', tris: n * 6 });
      },
      pen(kind, x, y) {
        const u = (x - pad.x) / pad.r, v = (y - pad.y) / pad.r;
        if (kind === 'down') { if (Math.hypot(u, v) > 1.35) return false; held = true; C.touch(u, v); return true; }
        if (!held) return false;
        if (kind === 'move') C.touch(Math.max(-1.5, Math.min(1.5, u)), Math.max(-1.5, Math.min(1.5, v))); else { held = false; C.leave(); }
        return true;
      },
      busy: () => held || !!C.hand,
      facts() {
        const { ok, all } = C.score(), busy = new Set(taste.filter((t) => t[1] > 0.5).map(([a]) => Math.round(a / TURN * WAYS + WAYS) % WAYS)).size;
        return [C.hand ? 'Глаз следит за вашей рукой' : all ? `Угадано направлений: ${ok} из последних ${all}` : 'Первый пролёт', `Направлений со своим нейроном: ${busy} из ${WAYS}`];
      },
    };
  });
})();
